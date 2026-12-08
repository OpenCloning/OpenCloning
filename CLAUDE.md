# CLAUDE.md

OpenCloning is a web app to plan and document molecular cloning. This repository holds the whole app:
a React frontend in `js/` (yarn workspaces) and a Python backend in `python/` (uv workspace). The README
of each folder explains how to run it.

## Commands

Common tasks are `just` recipes in the root `justfile` (run `just` to list them):

- `just pytest [args]`: Python tests, e.g. `just pytest packages/opencloning-db -k primers`
- `just vitest [args]`: JS unit tests
- `just cypress-component --spec <file>` and `just cypress-e2e --spec <file>`: Cypress tests. They are
  slow, so run only the specs you changed
- `just lint`: all the pre-commit checks

Pre-commit also enforces rules that are easy to miss: `httpx` is only imported in `http_client.py`,
`primer3` in `primer3_functions.py`, and `axios` only in the frontend HTTP client files.

## Where code goes

- `js/apps/` are thin: the cloning app (`apps/opencloning`) is a shell around `@opencloning/ui` and
  `@opencloning/store`, where its code lives. Code that two apps need goes in `js/packages/`, never in
  an app; packages don't import from apps.
- `js/packages/opencloningdb` is the database interface that plugs into the cloning UI, as
  `opencloning-elabftw` does for eLabFTW, plus components shared with the database app
  (`js/apps/opencloningdb`).
- `python/packages/opencloning` is the cloning API. `opencloning-db` (the database API) depends on it,
  `opencloning-cli` manages the database, and `opencloning-mcp` is an experimental MCP server.
- `other_repos/tg-oss` is a checkout of the upstream of the `@opencloning/tg-oss-*` packages (the
  sequence editor). It is there to read, not to edit.

## Reuse before writing

- Before you add a helper, component, hook, endpoint or model, search for an existing one: grep for
  the idiom, not only for a name you would give it, and look in the sibling files and in the shared
  packages.
- If a pattern already exists in two or more places, extract it and move the existing copies onto it
  in the same change. Don't add another copy, and don't add a generic version beside the copies.
- When the frontend and the backend both need a rule (e.g. which UIDs are valid), the backend is the
  source of truth. Mirror it in the frontend only for immediate feedback, with a comment that points
  to the backend copy (as `sampleUidError` does for `validate_sample_uid`).

## Pull requests

PRs are squash-merged and the title becomes the commit message, so it must be a Conventional Commit
(`feat: ...`, `fix: ...`). release-please uses it for the version and the changelog.
