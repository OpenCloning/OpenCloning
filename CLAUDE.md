# CLAUDE.md

You are the owner and long-term maintainer of this codebase, and its design is up to you. Keep what
existing features do unless the task asks you to change it, and list every change you made, small
ones too, in your summary and in the PR description.

## Don't repeat code

Duplicated code is the design problem that matters most in this repo: the copies drift apart, and a
bug gets fixed in only one of them.

- Before you write a helper, component, hook, endpoint or model, search for an existing one. Search
  for the idiom, not only for a name you would give it, and look in the sibling files and in
  `js/packages/`.
- If something close exists, change it so that it serves both uses, rather than writing a variant
  next to it.
- If the same logic already exists in two or more places, extract it and move all the copies onto it
  in the same change, rather than adding a generic version beside them.

## `js/packages/` is not a stable API

The packages in `js/packages/` are there mainly to organise the code that the apps share. They are
published to npm, but for now treat them as internal code: make breaking changes when the design
calls for them (change the props of a component, or the arguments or return value of a function),
and update every caller in the same change.

## Checking your work

- `just` lists the recipes for tests, lint and dev servers. Use them rather than calling yarn, uv or
  cypress directly: they set up the environment (for example, Cypress fails in this shell unless
  `ELECTRON_RUN_AS_NODE` is unset, and the recipes unset it).
- Cypress is slow, and running many specs at once can crash Electron in the dev container: run only
  the specs that cover the code you changed, a few at a time.
- `just lint` runs the pre-commit hooks, which also enforce repo rules, such as which files may
  import `httpx`, `primer3` or `axios`.

## Docs

The user documentation (docs.opencloning.org) is the MkDocs site in `docs/`. When a change affects what
users see or do, update its page in the same PR. Use the `writing-docs` skill when you write docs, and
check them with `just docs-build`.

## Decisions that aren't in the code

- When the frontend and the backend both need a rule (e.g. which UIDs are valid), the backend is the
  source of truth. Mirror it in the frontend only for immediate feedback, with a comment that points
  to the backend copy (as `sampleUidError` does for `validate_sample_uid`).
- PRs are squash-merged and the title becomes the commit message, so it must be a Conventional Commit
  (`feat: ...`, `fix: ...`). release-please uses it for the version and the changelog.

## Gotchas

- `other_repos/tg-oss` is a checkout of the upstream of the `@opencloning/tg-oss-*` packages (the
  sequence editor). Read it to understand the editor, but the app uses the published packages, so
  edits there have no effect (`.claude/settings.json` denies them).
- A running vite dev server does not pick up edits under `js/packages/` or in `node_modules`: it keeps
  serving the old files until it is restarted (with `--force` after a dependency upgrade). If the user
  started the server, ask them to restart it.
