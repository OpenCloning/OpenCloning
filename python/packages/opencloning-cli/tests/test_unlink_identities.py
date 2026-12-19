"""Tests for unlinking users from their identity provider, for an instance that moves to another one."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session
from typer.testing import CliRunner

from opencloning_cli import admin_db
from opencloning_cli.main import app
from opencloning_db.auth.oidc import OidcIdentity
from opencloning_db.auth.provisioning import resolve_oidc_user
from opencloning_db.models import User, WorkspaceMembership

runner = CliRunner()


def _link_users(engine) -> dict[str, int]:
    """Link the seeded users to the old provider, add one without email, and return their ids by label."""
    with Session(engine) as session:
        session.add(User(display_name='No Email'))
        session.flush()
        users = session.scalars(select(User).order_by(User.id.asc())).all()
        for user in users:
            user.auth_provider = 'oidc:old.example'
            user.external_subject = f"old_{user.id}"
        session.commit()
        return {admin_db._user_label(user): user.id for user in users}


def _identities(engine) -> list[tuple[str | None, str | None]]:
    with Session(engine) as session:
        return session.execute(select(User.auth_provider, User.external_subject).order_by(User.id.asc())).all()


def test_unlinked_user_is_linked_again_by_email_at_login(seeded_engine, temp_workspace):
    _, config = temp_workspace
    user_ids = _link_users(seeded_engine)

    result = admin_db.unlink_identities()

    assert result['unlinked_users'] == list(user_ids)
    assert result['users_without_email'] == [label for label in user_ids if label.startswith('No Email')]
    assert set(_identities(seeded_engine)) == {(None, None)}

    email = next(label for label in user_ids if '@' in label)
    with Session(seeded_engine) as session:
        workspaces_before = sorted(
            session.scalars(
                select(WorkspaceMembership.workspace_id).where(WorkspaceMembership.user_id == user_ids[email])
            ).all()
        )
        user = resolve_oidc_user(
            session,
            config,
            OidcIdentity(provider='oidc:new.example', subject='user_new', display_name='New', email=email.upper()),
        )
        assert user.id == user_ids[email]
        assert (user.auth_provider, user.external_subject) == ('oidc:new.example', 'user_new')
        # No new workspace: the user keeps the ones they had
        assert sorted(m.workspace_id for m in user.memberships) == workspaces_before


def test_dry_run_changes_nothing(seeded_engine):
    user_ids = _link_users(seeded_engine)
    before = _identities(seeded_engine)

    result = admin_db.unlink_identities(dry_run=True)

    assert result['unlinked_users'] == list(user_ids)
    assert _identities(seeded_engine) == before


def test_users_already_unlinked_are_not_listed(seeded_engine):
    # Seeded users have no identity until their first login
    assert admin_db.unlink_identities() == {'unlinked_users': [], 'users_without_email': []}


def test_command_asks_before_unlinking(seeded_engine):
    user_ids = _link_users(seeded_engine)
    before = _identities(seeded_engine)

    declined = runner.invoke(app, ['admin', 'unlink-identities'], input='n\n')
    assert declined.exit_code == 1
    assert _identities(seeded_engine) == before

    dry = runner.invoke(app, ['admin', 'unlink-identities', '--dry-run'])
    assert dry.exit_code == 0, dry.output
    assert 'Dry run: nothing was changed.' in dry.output
    assert _identities(seeded_engine) == before

    result = runner.invoke(app, ['admin', 'unlink-identities', '-y'])
    assert result.exit_code == 0, result.output
    for label in user_ids:
        assert label in result.output
    assert 'Users without an email, who cannot be linked again:' in result.output
    assert set(_identities(seeded_engine)) == {(None, None)}
