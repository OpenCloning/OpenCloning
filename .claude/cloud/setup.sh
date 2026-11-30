#!/bin/bash
# Setup script for the Claude Code cloud environment (claude.ai/code > environment > Setup script).
# Paste this file there; it is not run from the repo. Mirrors .devcontainer/Dockerfile, plus the
# db service of .devcontainer/docker-compose.yml, on the cloud VM (Ubuntu 24.04, runs as root).
# Cached as a filesystem snapshot if it finishes in ~5 minutes; running processes are not kept,
# so Postgres is started per session by .claude/hooks/cloud-session-start.sh.
# The environment's variables are not set yet when this runs, so the ones it needs are repeated here.
set -e

export UV_PYTHON_INSTALL_DIR=/opt/python UV_PYTHON=3.12
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
# Keep in sync with packageManager in js/package.json
YARN_VERSION=4.9.1

# Same apt list as the Dockerfile, minus just, the firewall tools, and what the VM already has
apt-get update
apt-get install -y --no-install-recommends \
  shellcheck build-essential postgresql-client mafft \
  xvfb libgtk2.0-0t64 libgtk-3-0t64 libgbm-dev libnotify-dev libnss3 libxss1 \
  libasound2t64 libxtst6 xauth

# Ubuntu 24.04's just is too old for the root justfile's working-directory attribute, so install
# the release binary, checked against its SHA-256 (from the release's SHA256SUMS; update both together)
JUST_VERSION=1.38.0
JUST_SHA256=c803e67fd7b0af01667bd537197bc3df319938eacf9e8d51a441c71d03035bb5
JUST_TGZ=/tmp/just.tar.gz
curl -fsSL -o "$JUST_TGZ" \
  "https://github.com/casey/just/releases/download/$JUST_VERSION/just-$JUST_VERSION-x86_64-unknown-linux-musl.tar.gz"
echo "$JUST_SHA256  $JUST_TGZ" | sha256sum -c -
tar -xzf "$JUST_TGZ" -C /usr/local/bin just
rm "$JUST_TGZ"

# uv-managed Python in /opt/python, as in the Dockerfile.
# If the download is blocked, uv falls back to Ubuntu's system Python 3.12.
uv python install "$UV_PYTHON" || echo "WARNING: uv python install failed, using system Python"

# Yarn via corepack, replacing the preinstalled global yarn
npm rm -g yarn >/dev/null 2>&1 || true
corepack enable yarn
corepack install --global "yarn@$YARN_VERSION"

# Postgres: same credentials, databases and max_connections as .devcontainer/docker-compose.yml
# and python/docker/postgres/init-multiple-databases.sql (the VM has PostgreSQL 16, not 18)
PGCONF=$(find /etc/postgresql -path '*/main/postgresql.conf' | head -n1)
sed -i -E "s/^#?max_connections\s*=.*/max_connections = 22/" "$PGCONF"
service postgresql start
# Skip the role and databases that already exist; any other error stops the script (set -e)
pg_has() { [ "$(su postgres -c "psql -v ON_ERROR_STOP=1 -tAc \"$1\"")" = 1 ]; }
pg_has "SELECT 1 FROM pg_roles WHERE rolname = 'dbuser'" ||
  su postgres -c "psql -v ON_ERROR_STOP=1 -c \"CREATE ROLE dbuser LOGIN SUPERUSER PASSWORD 'dbpassword'\""
for db in opencloning_dev opencloning_test opencloning_e2e opencloning_test_readonly; do
  pg_has "SELECT 1 FROM pg_database WHERE datname = '$db'" || su postgres -c "createdb -O dbuser $db"
done
# Stop cleanly so the cached snapshot has a consistent data directory
service postgresql stop
