# opencloning-cli

`opencloning-cli` is the command-line companion to the OpenCloning backend. It provides Alembic-backed schema management, guarded local seeding, stub workflows and admin commands for `opencloning-db`.

## Install

`opencloning-cli` is a `uv` workspace member. From the repository root:

```bash
uv sync
uv run opencloning-cli --help
```

## Apply schema migrations

Use `db migrate` to bring the configured database to Alembic head. On an empty database this creates all tables (starts from baseline revision `faa1e883e333`).

```bash
source .env.dev
uv run opencloning-cli db migrate
```

Equivalent to `uv run alembic -c packages/opencloning-db/alembic.ini upgrade head` with `OPENCLONING_DB_URL` set. See [opencloning-db/README.md](../opencloning-db/README.md) for autogenerate workflow.

## Seed local DB state

`db seed` clears object-storage prefixes, ensures schema at head, truncates application tables, and loads the deterministic demo/test baseline. It only runs when `OPENCLONING_TESTING=1`.

```bash
source .env.dev
OPENCLONING_TESTING=1 uv run opencloning-cli db seed
```

Use `--recreate-schema` to drop and recreate the `public` schema before migrating (for broken mid-dev states).

## Admin commands

Admin commands read and write the configured database directly. Load `.env.dev` first.

```bash
source .env.dev
uv run opencloning-cli admin list-users
uv run opencloning-cli admin list-workspaces
uv run opencloning-cli admin assign-user view-only-user@example.com 1 --role editor
uv run opencloning-cli admin set-instance-admin bootstrap@example.com
```

Local `.env.dev` sets `OIDC_TEST_MODE=1`, which accepts `test:...` bearer tokens and requires `OPENCLONING_TESTING=1` and only localhost/127.0.0.1 origins (config loading fails otherwise). The origin check does not restrict network access, so only expose a test-mode server on a trusted network. `OPENCLONING_TESTING=1` is also required for `db seed` and `db stubs`.

### Delete workspaces

```bash
uv run opencloning-cli admin delete-workspace 3
uv run opencloning-cli admin prune --keep-workspace 1 --keep-workspace 4
```

- `delete-workspace` deletes a workspace and all its data: sequences, primers, samples and their sequencing files, lines, tags and memberships. Users are kept, also those left without a workspace.
- `prune` deletes every workspace except the ones given with `--keep-workspace`, then the users left without a workspace. A user without a workspace is kept if they created something that is kept (sequences, primers, samples and lines record who created them).

Both run in one transaction. They first print the workspaces and users they would delete and the row count of each table before and after, then ask for confirmation. `--dry-run` prints this and changes nothing; `--yes` (`-y`) skips the confirmation.

### Split an instance in two

To move some workspaces to a new instance (e.g. the people of one workshop), copy the database and keep different workspaces in each copy:

1. List the workspaces with `admin list-workspaces` and decide which go to the new instance. Include the personal workspace that each user who moves got at their first login, or it is deleted from the new instance.
2. Copy the database into a new one, e.g. `pg_dump -Fc "$OLD_URL" > opencloning.dump` and `pg_restore --no-owner -d "$NEW_URL" opencloning.dump`. `pg_dump` and `pg_restore` take a plain `postgresql://` URL, without the `+psycopg` of `OPENCLONING_DB_URL`.
3. Set `OPENCLONING_DB_URL` to the new database (the admin commands act on the database it names), and run `db migrate` if the new instance runs a newer version.
4. Run `admin prune --dry-run` with `--keep-workspace` for each workspace that moves. Check the output, then run it without `--dry-run`.
5. Set `OPENCLONING_DB_URL` back to the old database, and run `admin prune` with `--keep-workspace` for each workspace that stays. A user who is in workspaces of both instances is kept in both.
6. Check who is instance admin in each database (`admin set-instance-admin EMAIL --grant` or `--revoke`).
7. Set up login on the new instance. Users are matched to their account by the identity provider (`oidc:` and the hostname of `OIDC_ISSUER_URL`) and their subject at that provider (e.g. their Clerk user id):
   - With the same issuer URL as the old instance (e.g. the same Clerk application), there is nothing to do.
   - With another one (e.g. a new Clerk application), run `admin unlink-identities` in the new database (see below). Otherwise users cannot log in: their email already belongs to an account linked to the old provider.
8. Run `VACUUM FULL` on both databases: Postgres keeps the disk space of the deleted rows (including sequencing files) until then.

### Unlink users from their identity provider

```bash
uv run opencloning-cli admin unlink-identities
```

Removes the link between every user and their account at the identity provider. At their next login, each user is linked again to the account with their email, and keeps their workspaces and data. Use it when an instance moves to another identity provider or application (step 7 above):

- Users must sign up at the new provider with the same email as before.
- Linking by email trusts the email in the login token, so the new provider must verify emails at sign-up (in Clerk, require email verification). Otherwise whoever signs up first with someone's email gets their account.
- Users without an email cannot be linked again: the command lists them.

Like the commands above, it first prints the users it would unlink and asks for confirmation; `--dry-run` and `--yes` (`-y`) work the same way.

## Generate DB Stubs

 Use `db stubs` to generate JSON stubs for frontend testing. By default it writes one JSON file per yielded stub request into `./stubs/db` (for example, `get_primers.json`, `get_sequences.json`, and similar request-specific files).

`db stubs` writes JSON request/response fixtures for frontend or integration tests. It requires `OPENCLONING_TESTING=1` because it calls `db seed` between cases.

```bash
source .env.dev
OPENCLONING_TESTING=1 uv run opencloning-cli db stubs --output-dir ./stubs/db
```

The command reseeds the database to the default baseline between stub cases and records the yielded stub requests as separate files in the output directory.
