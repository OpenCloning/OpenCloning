# Common commands for the monorepo. Run `just` to list them.
# Recipes with [working-directory] run inside python/ or js/ (needs just >= 1.38).

# List available recipes
default:
    @just --list

# uv for the docs site (docs/), in its own docs/.venv: the dev container points UV_PROJECT_ENVIRONMENT
# at the backend's /opt/venv, and syncing the docs into it would uninstall the backend's packages
docs_uv := "UV_PROJECT_ENVIRONMENT=.venv uv"

# Install Python, JS and docs dependencies
install:
    cd python && uv sync --frozen
    cd js && yarn install --immutable
    cd docs && {{docs_uv}} sync --frozen

# Cloning API only (8000)
[working-directory: 'python']
[group('backend')]
dev-api-cloning:
    uv run uvicorn opencloning.main:app --reload --reload-exclude='.venv'

# Cloning API (8000) + db API (8001)
[working-directory: 'python']
[group('backend')]
dev-api-combined:
    uv run uvicorn opencloning_db.combined:app --reload --reload-exclude='.venv'

# OpenCloning frontend (3000)
[working-directory: 'js']
[group('frontend')]
dev-frontend-cloning:
    yarn start

# OpenCloningDB frontend (3000), test OIDC provider
[working-directory: 'js']
[group('frontend')]
dev-frontend-db:
    yarn workspace opencloningdb dev:test

# Syntax builder frontend (3000)
[working-directory: 'js']
[group('frontend')]
dev-frontend-syntax:
    yarn workspace syntax-builder dev

# Cloning API + OpenCloning frontend in one terminal (Ctrl+C stops both)
[group('dev')]
dev-cloning:
    #!/usr/bin/env bash
    trap 'trap - INT TERM EXIT; kill 0' INT TERM EXIT
    just dev-api-cloning &
    just dev-frontend-cloning &
    wait -n

# Combined API + OpenCloningDB frontend in one terminal (Ctrl+C stops both)
[group('dev')]
dev-db:
    #!/usr/bin/env bash
    trap 'trap - INT TERM EXIT; kill 0' INT TERM EXIT
    just dev-api-combined &
    just dev-frontend-db &
    wait -n

# Apply database migrations
[working-directory: 'python']
[group('backend')]
db-migrate:
    uv run opencloning-cli db migrate

# Reset the local DB to the test baseline, e.g. just db-seed --recreate-schema (destructive)
[group('backend')]
[working-directory: 'python']
db-seed *args:
    OPENCLONING_TESTING=1 uv run opencloning-cli db seed {{args}}

# Regenerate the DB test stubs in python/stubs/db (reseeds the local DB, destructive)
[group('backend')]
[working-directory: 'python']
db-stubs *args:
    OPENCLONING_TESTING=1 uv run opencloning-cli db stubs {{args}}

# Python tests, e.g. just pytest -k assembly
[working-directory: 'python']
[group('backend')]
pytest *args:
    uv run pytest {{args}}

# JS unit tests, e.g. just vitest packages/ui
[working-directory: 'js']
[group('frontend')]
vitest *args:
    yarn vitest run {{args}}

# Cypress component tests, e.g. just cypress-component --spec packages/ui/src/Foo.cy.jsx
[working-directory: 'js']
[group('frontend')]
cypress-component *args:
    env -u ELECTRON_RUN_AS_NODE xvfb-run -a yarn cypress run --component {{args}}

# Cypress e2e tests, e.g. just cypress-e2e --spec cypress/e2e/group-3/source_empty.cy.js
[working-directory: 'js']
[group('frontend')]
cypress-e2e *args:
    env -u ELECTRON_RUN_AS_NODE xvfb-run -a yarn cypress run --e2e {{args}}

# Cypress UI, LOCAL MACHINE ONLY (needs a display + local yarn install), e.g. just cypress-open --e2e --browser chrome
[working-directory: 'js']
[group('frontend')]
cypress-open *args:
    #!/usr/bin/env bash
    if [ "${DEVCONTAINER:-}" = true ]; then
        echo "cypress open needs a display: run it from the local machine, not the dev container." >&2
        exit 1
    fi
    yarn cypress open {{args}}

# Docs site dev server (8002), reloads as you edit
[working-directory: 'docs']
[group('docs')]
docs-serve *args:
    {{docs_uv}} run --frozen mkdocs serve -a localhost:8002 {{args}}

# Build the docs site in strict mode, as CI does (fails on broken links and missing images)
[working-directory: 'docs']
[group('docs')]
docs-build *args:
    {{docs_uv}} run --frozen mkdocs build --strict {{args}}

# All pre-commit checks on all files
lint:
    pre-commit run --all-files

# Build the eLabFTW images from the local repo (served under /opencloning/), all tagged :local
[group('docker')]
docker-build-elabftw:
    docker build -f python/docker/opencloning.Dockerfile --build-arg APP_TARGET=cloning -t manulera/opencloningbackend:local python
    docker build --build-arg BASE_URL=/opencloning/ -t manulera/opencloningfrontend:local js
    docker build --build-arg BACKEND_TAG=local --build-arg FRONTEND_TAG=local -t manulera/opencloning:local .

# Serve eLabFTW (https://localhost) with the :local OpenCloning image, e.g. just docker-serve-elabftw --force-recreate
[working-directory: 'integrations/elabFTW']
[group('docker')]
docker-serve-elabftw *args:
    #!/usr/bin/env bash
    set -euo pipefail
    # eLabFTW v6 runs as a non-root user, which must own the folders it mounts: run it as you,
    # and create them as you (Docker would create them owned by root)
    mkdir -p data/web data/exports data/cache data/mysql
    OPENCLONING_TAG=local ELABFTW_UID=$(id -u) ELABFTW_GID=$(id -g) docker compose up {{args}}

# Create resource types, templates, plasmids and primers in a local eLabFTW (asks for an API key)
[working-directory: 'integrations/elabFTW']
[group('docker')]
setup-elabftw *args:
    uv run setup_elabftw.py {{args}}
