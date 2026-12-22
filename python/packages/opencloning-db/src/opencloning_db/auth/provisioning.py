"""Map verified OIDC identities to local ``User`` rows.

Flow
----
1. Return an existing user linked to ``(auth_provider, external_subject)``.
2. Else link a legacy password-era user with the same email (one-time migration).
3. Else create a user and default workspace (just-in-time provisioning).

Guests of public demo instances (guest mode) don't follow this flow: ``create_guest_user`` creates them.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from opencloning_db.utils import normalize_email
from opencloning_db.auth.oidc import OidcIdentity, new_guest_identity
from opencloning_db.config import Config
from opencloning_db.context import WriteContext
from opencloning_db.demo_workspace import populate_demo_workspace
from opencloning_db.models import User, Workspace, WorkspaceMembership, WorkspaceRole


def resolve_oidc_user(session: Session, config: Config, identity: OidcIdentity) -> User:
    """Return the local user for an externally authenticated identity."""
    user = find_linked_user(session, identity)
    if user is not None:
        return user

    if identity.email:
        legacy = _link_legacy_user(session, identity)
        if legacy is not None:
            return legacy

    return _provision_new_user(session, identity)


def find_linked_user(session: Session, identity: OidcIdentity) -> User | None:
    return session.scalar(
        select(User).where(
            User.auth_provider == identity.provider,
            User.external_subject == identity.subject,
        )
    )


def _link_legacy_user(session: Session, identity: OidcIdentity) -> User | None:
    if not identity.email:
        raise ValueError('Legacy user email is required')

    legacy = session.scalar(
        select(User)
        .where(
            User.email == normalize_email(identity.email),
            User.auth_provider.is_(None),
            User.external_subject.is_(None),
        )
        .with_for_update()
    )
    if legacy is None:
        return None
    legacy.auth_provider = identity.provider
    legacy.external_subject = identity.subject
    session.commit()
    session.refresh(legacy)
    return legacy


def _provision_new_user(session: Session, identity: OidcIdentity) -> User:
    user, _ = _create_user_with_default_workspace(session, identity)
    session.commit()
    session.refresh(user)
    return user


def create_guest_user(session: Session, config: Config) -> OidcIdentity:
    """Create a guest user with a workspace that contains the demo content, and return its identity."""
    identity = new_guest_identity(config.oidc_config)
    user, workspace = _create_user_with_default_workspace(session, identity)
    populate_demo_workspace(session, WriteContext(user=user, workspace_id=workspace.id))
    session.commit()
    return identity


def _create_user_with_default_workspace(session: Session, identity: OidcIdentity) -> tuple[User, Workspace]:
    user = User(
        email=normalize_email(identity.email) if identity.email else None,
        display_name=identity.display_name,
        auth_provider=identity.provider,
        external_subject=identity.subject,
    )
    workspace = Workspace(name=f"{identity.display_name}'s workspace")
    session.add(user)
    session.add(workspace)
    session.flush()
    session.add(
        WorkspaceMembership(
            user_id=user.id,
            workspace_id=workspace.id,
            role=WorkspaceRole.owner,
        )
    )
    return user, workspace
