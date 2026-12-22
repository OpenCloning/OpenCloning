"""Guest mode (public demo instances): guest tokens, and the demo workspace of each new guest."""

import json
import time

import jwt
import pytest
from jwt.exceptions import InvalidTokenError
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

import opencloning_db.db as db_module
from opencloning_db.auth.oidc import create_guest_token, new_guest_identity
from opencloning_db.config import OidcConfig
import opencloning_db.demo_workspace as demo_workspace
from opencloning_db.demo_workspace import DEMO_DATA_DIR
from opencloning_db.init_db import read_cloning_strategies
from opencloning_db.migrations import truncate_application_tables
from opencloning_db.models import Sequence, User

from .helpers import bearer_headers, make_test_bearer_token
from .test_oidc_auth import run_verify

GUEST_SECRET = 'guest-secret-for-tests-0123456789abcdef'
GUEST_ISSUER = 'https://demo.example'


def guest_oidc_config() -> OidcConfig:
    return OidcConfig(issuer_url=GUEST_ISSUER, authorized_parties=[], guest_token_secret=GUEST_SECRET)


@pytest.fixture
def guest_client(engine_client_config_write):
    engine, client, config = engine_client_config_write
    guest_config = config.model_copy(update={'oidc_config': guest_oidc_config()})
    db_module.reset_runtime_state(guest_config)
    return engine, client


def get_guest_token(client) -> str:
    response = client.post('/auth/guest')
    assert response.status_code == 200
    return response.json()['token']


def test_guest_endpoint_not_found_without_guest_mode(engine_client_config_write):
    _, client, _ = engine_client_config_write
    assert client.post('/auth/guest').status_code == 404


def test_guest_gets_demo_workspace(guest_client):
    engine, client = guest_client
    token = get_guest_token(client)

    me = client.get('/auth/me', headers=bearer_headers(token))
    assert me.status_code == 200
    assert me.json()['display_name'] == 'Guest'
    assert me.json()['email'] is None

    # Calling again reuses the user and its workspace, and does not add the demo content twice
    assert client.get('/auth/me', headers=bearer_headers(token)).status_code == 200
    workspaces = client.get('/workspaces', headers=bearer_headers(token)).json()
    assert len(workspaces) == 1
    assert workspaces[0]['role'] == 'owner'

    demo_sequence_count = sum(len(cs.sequences) for _, cs in read_cloning_strategies(DEMO_DATA_DIR))
    assert demo_sequence_count > 0
    with Session(engine) as session:
        count = session.scalar(
            select(func.count()).select_from(Sequence).where(Sequence.workspace_id == workspaces[0]['id'])
        )
        assert count == demo_sequence_count


def test_each_guest_gets_own_workspace(guest_client):
    engine, client = guest_client
    tokens = [get_guest_token(client), get_guest_token(client)]
    workspace_ids = [client.get('/workspaces', headers=bearer_headers(t)).json()[0]['id'] for t in tokens]
    assert workspace_ids[0] != workspace_ids[1]
    with Session(engine) as session:
        assert session.scalar(select(func.count()).select_from(User)) == 2


def test_token_of_deleted_guest_is_rejected(guest_client):
    engine, client = guest_client
    token = get_guest_token(client)
    truncate_application_tables(engine)
    assert client.get('/auth/me', headers=bearer_headers(token)).status_code == 401
    with Session(engine) as session:
        assert session.scalar(select(func.count()).select_from(User)) == 0


def test_demo_files_exported_from_the_database(guest_client, tmp_path, monkeypatch):
    """Exported files have the database ids of another instance, which must not be looked up in this one."""
    _, client = guest_client
    headers = bearer_headers(get_guest_token(client))
    headers['X-Workspace-Id'] = str(client.get('/workspaces', headers=headers).json()[0]['id'])
    strategy = client.get('/export', headers=headers).json()['cloning_strategy']
    assert any(source['database_id'] for source in strategy['sources'])
    assert any(primer['database_id'] for primer in strategy['primers'])
    (tmp_path / 'exported.json').write_text(json.dumps(strategy))
    monkeypatch.setattr(demo_workspace, 'DEMO_DATA_DIR', tmp_path)

    headers = bearer_headers(get_guest_token(client))
    headers['X-Workspace-Id'] = str(client.get('/workspaces', headers=headers).json()[0]['id'])
    exported = client.get('/export', headers=headers).json()
    assert len(exported['sequences']) == len(strategy['sequences'])
    assert len(exported['primers']) == len(strategy['primers'])


def test_guest_mode_rejects_other_tokens(guest_client):
    _, client = guest_client
    test_token = make_test_bearer_token('someone', 'Someone')
    assert client.get('/auth/me', headers=bearer_headers(test_token)).status_code == 401

    forged = jwt.encode(
        {'iss': GUEST_ISSUER, 'sub': 'x', 'exp': int(time.time()) + 60}, 'other-secret' * 4, algorithm='HS256'
    )
    assert client.get('/auth/me', headers=bearer_headers(forged)).status_code == 401


def test_guest_token_roundtrip_and_expiry():
    oidc = guest_oidc_config()
    new_identity = new_guest_identity(oidc)
    identity = run_verify(create_guest_token(new_identity, oidc), oidc)
    assert identity == new_identity
    assert identity.display_name == 'Guest'
    assert identity.provider == 'oidc:demo.example'

    expired = jwt.encode(
        {'iss': GUEST_ISSUER, 'sub': 'x', 'exp': int(time.time()) - 60}, GUEST_SECRET, algorithm='HS256'
    )
    with pytest.raises(InvalidTokenError):
        run_verify(expired, oidc)


def test_guest_secret_is_not_shown():
    with pytest.raises(ValidationError) as exc_info:
        OidcConfig(issuer_url=GUEST_ISSUER, authorized_parties=[], guest_token_secret=GUEST_SECRET, test_mode=True)
    assert GUEST_SECRET[-8:] not in str(exc_info.value)
    assert GUEST_SECRET not in repr(guest_oidc_config())


def test_guest_config_validation():
    with pytest.raises(ValidationError, match='at least 32 characters'):
        OidcConfig(issuer_url=GUEST_ISSUER, authorized_parties=[], guest_token_secret='short')
    with pytest.raises(ValidationError, match='cannot be used together'):
        OidcConfig(issuer_url=GUEST_ISSUER, authorized_parties=[], guest_token_secret=GUEST_SECRET, test_mode=True)
    assert not OidcConfig(issuer_url=GUEST_ISSUER, authorized_parties=[]).guest_mode
