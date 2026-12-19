"""Direct database access for admin CLI commands."""

from __future__ import annotations

from typing import Any

import opencloning_db.db as db_module
from sqlalchemy import exists, func, select
from sqlalchemy.orm import Session

from opencloning_db.utils import normalize_email
from fastapi import HTTPException
from opencloning_db.config import get_config
from opencloning_db.db_utils import get_workspace_or_404
from opencloning_db.models import Base, User, Workspace, WorkspaceMembership, WorkspaceRole


def _parse_workspace_role(role: str) -> WorkspaceRole:
    try:
        return WorkspaceRole(role)
    except ValueError as exc:
        raise RuntimeError(f'Invalid role: {role}') from exc


def _get_user_by_email(session: Session, email: str) -> User:
    # Exact (case-insensitive) match
    users = session.scalars(select(User).where(func.lower(User.email) == normalize_email(email))).all()
    if not users:
        raise RuntimeError('User not found')
    if len(users) > 1:
        raise RuntimeError(f'Multiple users match email {email}')
    return users[0]


def list_user_emails() -> list[str]:
    config = get_config()
    with Session(db_module.get_engine(config)) as session:
        return list(session.scalars(select(User.email).order_by(User.email.asc())).all())


def list_workspaces() -> list[dict[str, Any]]:
    config = get_config()
    with Session(db_module.get_engine(config)) as session:
        workspaces = session.scalars(select(Workspace).order_by(Workspace.id.asc())).all()
        return [{'id': workspace.id, 'name': workspace.name} for workspace in workspaces]


def assign_user_to_workspace(email: str, workspace_id: int, role: str) -> dict[str, Any]:
    config = get_config()
    workspace_role = _parse_workspace_role(role)

    with Session(db_module.get_engine(config)) as session:
        try:
            get_workspace_or_404(session, workspace_id)
        except HTTPException as exc:
            raise RuntimeError('Workspace not found') from exc

        user = _get_user_by_email(session, email)

        membership = session.scalar(
            select(WorkspaceMembership).where(
                WorkspaceMembership.user_id == user.id,
                WorkspaceMembership.workspace_id == workspace_id,
            )
        )
        if membership is None:
            membership = WorkspaceMembership(
                user_id=user.id,
                workspace_id=workspace_id,
                role=workspace_role,
            )
            session.add(membership)
        else:
            membership.role = workspace_role
        session.commit()
        return {
            'user_id': user.id,
            'workspace_id': workspace_id,
            'role': membership.role.value,
        }


def set_user_instance_admin(email: str, *, is_instance_admin: bool) -> dict[str, Any]:
    config = get_config()

    with Session(db_module.get_engine(config)) as session:
        user = _get_user_by_email(session, email)

        user.is_instance_admin = is_instance_admin
        session.commit()
        return {
            'user_id': user.id,
            'email': user.email,
            'is_instance_admin': user.is_instance_admin,
        }


def _row_counts(session: Session) -> dict[str, int]:
    """Number of rows in every table of the model, so that a table added later is counted too."""
    return {
        table.name: session.scalar(select(func.count()).select_from(table)) for table in Base.metadata.sorted_tables
    }


def _count_changes(before: dict[str, int], after: dict[str, int]) -> dict[str, tuple[int, int]]:
    return {name: (before[name], after[name]) for name in before if before[name] != after[name]}


def _check_workspaces_exist(session: Session, workspace_ids: list[int]) -> None:
    found = set(session.scalars(select(Workspace.id).where(Workspace.id.in_(workspace_ids))).all())
    missing = sorted(set(workspace_ids) - found)
    if missing:
        raise RuntimeError(f"Workspace not found: {', '.join(str(ws_id) for ws_id in missing)}")


def _delete_workspaces(session: Session, workspace_ids: list[int]) -> None:
    """Delete workspaces and everything in them (ORM cascade from ``Workspace``)."""
    for workspace in session.scalars(select(Workspace).where(Workspace.id.in_(workspace_ids))).all():
        session.delete(workspace)
    session.flush()


def _user_reference_columns():
    """Columns that point to a user, other than memberships (e.g. ``created_by_id``)."""
    return [
        fk.parent
        for table in Base.metadata.sorted_tables
        if table is not WorkspaceMembership.__table__
        for fk in table.foreign_keys
        if fk.column.table is User.__table__
    ]


def _user_label(user: User) -> str:
    return user.email or f"{user.display_name} (id {user.id})"


def _finish(session: Session, dry_run: bool) -> None:
    if dry_run:
        session.rollback()
    else:
        session.commit()


def delete_workspace(workspace_id: int, *, dry_run: bool = False) -> dict[str, Any]:
    """Delete a workspace and all its data in one transaction. Users are kept.

    Returns the workspace and, for each table that changed, its row count before and after.
    """
    config = get_config()
    with Session(db_module.get_engine(config)) as session:
        _check_workspaces_exist(session, [workspace_id])
        name = session.get(Workspace, workspace_id).name
        before = _row_counts(session)
        _delete_workspaces(session, [workspace_id])
        counts = _count_changes(before, _row_counts(session))
        _finish(session, dry_run)
    return {'workspace': {'id': workspace_id, 'name': name}, 'counts': counts}


def prune(keep_workspace_ids: list[int], *, dry_run: bool = False) -> dict[str, Any]:
    """Keep only the given workspaces, e.g. in a copy of the database for a new instance.

    In one transaction, deletes every other workspace and all its data, then the users left without a
    membership. A user without a membership who still created something that is kept (``created_by_id``) is
    kept too, as the author of that row.

    Returns the deleted workspaces, the deleted and the kept users, and, for each table that changed, its row
    count before and after.
    """
    if not keep_workspace_ids:
        raise RuntimeError('Give at least one workspace to keep')
    config = get_config()
    with Session(db_module.get_engine(config)) as session:
        _check_workspaces_exist(session, keep_workspace_ids)
        to_delete = session.scalars(
            select(Workspace).where(Workspace.id.not_in(keep_workspace_ids)).order_by(Workspace.id.asc())
        ).all()
        deleted_workspaces = [{'id': workspace.id, 'name': workspace.name} for workspace in to_delete]
        before = _row_counts(session)
        _delete_workspaces(session, [workspace['id'] for workspace in deleted_workspaces])

        reference_columns = _user_reference_columns()
        deleted_users, kept_users = [], []
        for user in session.scalars(select(User).where(~User.memberships.any()).order_by(User.id.asc())).all():
            if any(session.scalar(select(exists().where(column == user.id))) for column in reference_columns):
                kept_users.append(_user_label(user))
            else:
                deleted_users.append(_user_label(user))
                session.delete(user)
        session.flush()

        counts = _count_changes(before, _row_counts(session))
        _finish(session, dry_run)
    return {
        'deleted_workspaces': deleted_workspaces,
        'deleted_users': deleted_users,
        'kept_users': kept_users,
        'counts': counts,
    }


def unlink_identities(*, dry_run: bool = False) -> dict[str, Any]:
    """Remove the link between every user and their account at the identity provider.

    For a copy of the database that moves to another identity provider (or another application of the same
    one, e.g. a new Clerk application), where users get a new subject. At their next login, users are linked
    again by email (see ``opencloning_db.auth.provisioning``), and keep their data.

    Returns the users that were unlinked, and those of them without an email, who cannot be linked again.
    """
    config = get_config()
    with Session(db_module.get_engine(config)) as session:
        users = session.scalars(
            select(User)
            .where((User.auth_provider.is_not(None)) | (User.external_subject.is_not(None)))
            .order_by(User.id.asc())
        ).all()
        for user in users:
            user.auth_provider = None
            user.external_subject = None
        result = {
            'unlinked_users': [_user_label(user) for user in users],
            'users_without_email': [_user_label(user) for user in users if not user.email],
        }
        session.flush()
        _finish(session, dry_run)
    return result
