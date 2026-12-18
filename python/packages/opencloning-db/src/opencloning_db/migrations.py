"""Alembic helpers for schema management and test database resets."""

from __future__ import annotations

import functools
import logging
import weakref
from pathlib import Path

from alembic import command
from alembic.config import Config as AlembicConfig
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from alembic.util import CommandError
from sqlalchemy import text
from sqlalchemy.engine import Engine

from opencloning_db.models import Base


def _alembic_root() -> Path:
    """Directory containing ``alembic.ini`` (package root in dev, site-packages when bundled)."""
    here = Path(__file__).resolve()
    for root in (here.parents[2], here.parents[1]):
        if (root / 'alembic.ini').is_file():
            return root
    raise RuntimeError('Could not locate alembic.ini next to opencloning-db package')  # pragma: no cover


def _alembic_config(database_url: str | None = None) -> AlembicConfig:
    cfg = AlembicConfig(str(_alembic_root() / 'alembic.ini'))
    if database_url is not None:
        cfg.set_main_option('sqlalchemy.url', database_url)
    return cfg


@functools.cache
def _script_directory() -> ScriptDirectory:
    """The revisions shipped with this package (they do not change while the app runs)."""
    return ScriptDirectory.from_config(_alembic_config())


def _quiet_alembic_logs() -> None:
    for logger_name in ('alembic', 'alembic.runtime.migration'):
        logging.getLogger(logger_name).setLevel(logging.WARNING)


def upgrade_head(database_url: str) -> None:
    """Apply all pending Alembic revisions (creates schema from empty DB at head)."""
    _quiet_alembic_logs()
    command.upgrade(_alembic_config(database_url), 'head')


def migrate_to(engine: Engine, revision: str) -> None:
    """Upgrade the database to a specific Alembic revision."""
    _quiet_alembic_logs()
    command.upgrade(_alembic_config(engine.url.render_as_string(hide_password=False)), revision)


def downgrade_to(engine: Engine, revision: str) -> None:
    """Downgrade the database to a specific Alembic revision."""
    _quiet_alembic_logs()
    command.downgrade(_alembic_config(engine.url.render_as_string(hide_password=False)), revision)


class SchemaNotCurrentError(Exception):
    """The database is not at the Alembic revision(s) that this version of the code needs."""


# Engines whose database was found at head, so that it is checked once, not on every request.
# A WeakSet does not keep its members alive: when an engine is replaced (get_engine builds a new one
# if the settings change) and the old one is garbage collected, it drops out of the set by itself,
# and the new engine is checked again.
_engines_at_head: weakref.WeakSet[Engine] = weakref.WeakSet()


def _is_known_revision(script: ScriptDirectory, revision: str) -> bool:
    try:
        return script.get_revision(revision) is not None
    except CommandError:
        return False


def check_schema_is_current(engine: Engine) -> None:
    """Raise ``SchemaNotCurrentError`` unless the database is at the head revision(s) of this package.

    Once an engine's database is found at head it is not checked again: the app does not migrate
    the database while it runs. Until then it is checked on every call, so that running
    ``opencloning-cli db migrate`` takes effect without restarting the app.
    """
    if engine in _engines_at_head:
        return
    script = _script_directory()
    expected = set(script.get_heads())
    with engine.connect() as conn:
        current = set(MigrationContext.configure(conn).get_current_heads())
    if current == expected:
        _engines_at_head.add(engine)
        return

    needed = ', '.join(sorted(expected))
    if not current:
        raise SchemaNotCurrentError(
            'The database has no OpenCloningDB schema. '
            'An administrator must run "opencloning-cli db migrate" to create it.'
        )
    found = ', '.join(sorted(current))
    if not all(_is_known_revision(script, revision) for revision in current):
        raise SchemaNotCurrentError(
            f'The database schema (revision {found}) is newer than this version of OpenCloningDB, '
            f'which needs revision {needed}. An administrator must update OpenCloningDB.'
        )
    raise SchemaNotCurrentError(
        f'The database schema (revision {found}) is older than this version of OpenCloningDB, '
        f'which needs revision {needed}. An administrator must run "opencloning-cli db migrate".'
    )


def recreate_public_schema(engine: Engine) -> None:
    """Drop and recreate the public schema (destructive)."""
    # Drop the whole schema rather than Base.metadata.drop_all: the database may contain
    # tables/types from migrations newer than the checked-out models, whose foreign keys
    # would block dropping only the known tables. Also removes alembic_version.
    with engine.begin() as conn:
        conn.execute(text('DROP SCHEMA public CASCADE'))
        conn.execute(text('CREATE SCHEMA public'))
    upgrade_head(engine.url.render_as_string(hide_password=False))


def truncate_application_tables(engine: Engine) -> None:
    """Clear all rows from ORM tables; leaves ``alembic_version`` untouched."""
    table_names = list(Base.metadata.tables.keys())
    quoted = ', '.join(f'"{name}"' for name in table_names)
    with engine.begin() as conn:
        conn.execute(text(f'TRUNCATE TABLE {quoted} RESTART IDENTITY CASCADE'))


def ensure_schema(engine: Engine) -> None:
    """Ensure the database schema is at Alembic head."""
    upgrade_head(engine.url.render_as_string(hide_password=False))


def reset_database(engine: Engine) -> None:
    """Ensure schema at head and truncate all application tables."""
    ensure_schema(engine)
    truncate_application_tables(engine)
