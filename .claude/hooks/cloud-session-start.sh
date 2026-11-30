#!/bin/bash
# SessionStart hook: cloud-only stand-in for the devcontainer's postCreateCommand and the compose env_file.
# Does nothing outside Claude Code cloud sessions (the devcontainer already has all of this).
[ "$CLAUDE_CODE_REMOTE" = "true" ] || exit 0
set -e
cd "$CLAUDE_PROJECT_DIR"

service postgresql start >/dev/null

# Variables for the commands Claude runs: python/.env.dev (env_file in docker-compose.yml),
# with ALEMBIC_CFG made absolute as docker-compose.yml does, and the venv on PATH as in the Dockerfile
if [ -n "$CLAUDE_ENV_FILE" ]; then
  {
    grep '^export ' python/.env.dev
    echo "export ALEMBIC_CFG=$CLAUDE_PROJECT_DIR/python/packages/opencloning-db/alembic.ini"
    echo "export PATH=/opt/venv/bin:\$PATH"
  } >> "$CLAUDE_ENV_FILE"
fi

# Same as postCreateCommand in .devcontainer/devcontainer.json, then migrate the dev database
# (created empty by the setup script) so just dev-api-cloning / dev-api-combined work straight away.
# Tests reset their own databases. CLAUDE_ENV_FILE only applies to later commands, so the migration
# loads .env.dev itself; it runs after uv sync, which installs opencloning-cli.
# Output goes to a log to keep it out of Claude's context; the end of it is shown on failure.
log=/tmp/cloud-session-start.log
{
  (cd python && uv sync --frozen) &&
  (
    # shellcheck source=/dev/null
    cd python &&
    set -a &&
    source .env.dev &&
    set +a &&
    export ALEMBIC_CFG="$CLAUDE_PROJECT_DIR/python/packages/opencloning-db/alembic.ini" &&
    uv run opencloning-cli db migrate
  ) &&
  (cd js && yarn install --immutable && yarn cypress install)
} >"$log" 2>&1 || { tail -n 40 "$log"; exit 1; }
