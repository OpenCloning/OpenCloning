"""The API answers 503 when the database is not at the Alembic revision that the code needs."""

from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.engine import Engine

from opencloning_db.api import app as db_app
from opencloning_db.api import fastapi_app
from opencloning_db.combined import create_app
from opencloning_db.deps import get_db
from opencloning_db.migrations import (
    SchemaNotCurrentError,
    check_schema_is_current,
    downgrade_to,
    upgrade_head,
)

from .helpers import bearer_headers, make_test_bearer_token


def _set_alembic_version(engine: Engine, revisions: list[str]) -> None:
    with engine.begin() as conn:
        conn.execute(text('DELETE FROM alembic_version'))
        for revision in revisions:
            conn.execute(text('INSERT INTO alembic_version (version_num) VALUES (:v)'), {'v': revision})


@pytest.fixture
def engine_at_head(postgres_test_engine_write: Engine) -> Generator[Engine, None, None]:
    """The write test engine, put back at head after the test, so that later resets can migrate it."""
    engine = postgres_test_engine_write
    with engine.connect() as conn:
        revisions = list(conn.execute(text('SELECT version_num FROM alembic_version')).scalars())
    yield engine
    try:
        # Undoes a downgrade
        upgrade_head(engine.url.render_as_string(hide_password=False))
    except Exception:
        # The test stamped a revision that does not exist, or none (the failed upgrade is rolled back)
        _set_alembic_version(engine, revisions)


@pytest.fixture
def client_with_schema_check(engine_client_config_write, monkeypatch) -> Generator[TestClient, None, None]:
    """Combined app (/db and /cloning) whose get_db is the real one, which checks the schema."""
    monkeypatch.delitem(fastapi_app.dependency_overrides, get_db)
    with TestClient(create_app(db_app=db_app)) as client:
        yield client


def test_check_passes_at_head(engine_at_head: Engine):
    check_schema_is_current(engine_at_head)


def test_check_older_schema(engine_at_head: Engine):
    downgrade_to(engine_at_head, '-1')
    with pytest.raises(SchemaNotCurrentError, match='is older than this version.*opencloning-cli db migrate'):
        check_schema_is_current(engine_at_head)


def test_check_newer_schema(engine_at_head: Engine):
    _set_alembic_version(engine_at_head, ['0123456789ab'])
    with pytest.raises(SchemaNotCurrentError, match='is newer than this version.*must update OpenCloningDB'):
        check_schema_is_current(engine_at_head)


def test_check_no_schema(engine_at_head: Engine):
    _set_alembic_version(engine_at_head, [])
    with pytest.raises(SchemaNotCurrentError, match='has no OpenCloningDB schema'):
        check_schema_is_current(engine_at_head)


def test_check_is_cached_once_at_head(engine_at_head: Engine):
    check_schema_is_current(engine_at_head)
    # Not checked again: changing the database while the app runs is not supported
    _set_alembic_version(engine_at_head, [])
    check_schema_is_current(engine_at_head)


def test_api_answers_503_until_migrated(engine_at_head: Engine, client_with_schema_check: TestClient):
    downgrade_to(engine_at_head, '-1')
    headers = bearer_headers(make_test_bearer_token('schema-check-user', 'Schema Check User'))

    for path in ('/db/auth/me', '/cloning/version'):
        response = client_with_schema_check.get(path, headers=headers)
        assert response.status_code == 503, path
        assert 'opencloning-cli db migrate' in response.json()['detail']

    # Migrating takes effect without restarting the app
    upgrade_head(engine_at_head.url.render_as_string(hide_password=False))
    assert client_with_schema_check.get('/db/auth/me', headers=headers).status_code == 200
    assert client_with_schema_check.get('/cloning/version', headers=headers).status_code == 200
