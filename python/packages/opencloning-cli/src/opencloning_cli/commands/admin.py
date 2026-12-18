"""``opencloning-cli admin`` command group."""

from __future__ import annotations

from typing import Any, Callable

import typer

from .. import admin_db

admin_app = typer.Typer(no_args_is_help=True, help='Database admin operations.')


def _handle_runtime_error(exc: RuntimeError) -> None:
    typer.echo(str(exc), err=True)
    raise typer.Exit(code=1) from exc


@admin_app.command('list-users')
def list_users_command() -> None:
    """List email addresses of all registered users."""
    try:
        emails = admin_db.list_user_emails()
    except RuntimeError as exc:
        _handle_runtime_error(exc)
    for email in emails:
        typer.echo(email)


@admin_app.command('list-workspaces')
def list_workspaces_command() -> None:
    """List all workspaces (id and name)."""
    try:
        workspaces = admin_db.list_workspaces()
    except RuntimeError as exc:
        _handle_runtime_error(exc)
    for workspace in workspaces:
        typer.echo(f"{workspace['id']}\t{workspace['name']}")


@admin_app.command('assign-user')
def assign_user_command(
    email: str = typer.Argument(help='User email to assign.'),
    workspace_id: int = typer.Argument(help='Target workspace id.'),
    role: str = typer.Option('viewer', help='Workspace role (owner, editor, or viewer).'),
) -> None:
    """Assign a user to a workspace with the given role."""
    try:
        membership = admin_db.assign_user_to_workspace(email, workspace_id, role)
    except RuntimeError as exc:
        _handle_runtime_error(exc)
    typer.echo(
        f"user_id={membership['user_id']} " f"workspace_id={membership['workspace_id']} " f"role={membership['role']}"
    )


@admin_app.command('set-instance-admin')
def set_instance_admin_command(
    email: str = typer.Argument(help='User email.'),
    grant: bool = typer.Option(
        True,
        '--grant/--revoke',
        help='Grant instance admin (--grant) or revoke it (--revoke).',
    ),
) -> None:
    """Grant or revoke instance-wide admin privileges for a user."""
    try:
        result = admin_db.set_user_instance_admin(email, is_instance_admin=grant)
    except RuntimeError as exc:
        _handle_runtime_error(exc)
    typer.echo(
        f"user_id={result['user_id']} email={result['email']} " f"is_instance_admin={result['is_instance_admin']}"
    )


def _echo_counts(counts: dict[str, tuple[int, int]]) -> None:
    typer.echo('Rows per table (before -> after):')
    for table, (before, after) in counts.items():
        typer.echo(f"  {table}: {before} -> {after}")


def _preview_then_apply(
    run: Callable[[bool], dict[str, Any]],
    echo_result: Callable[[dict[str, Any]], None],
    *,
    dry_run: bool,
    yes: bool,
    question: str,
) -> None:
    """Show what *run* would change (a dry run), then ask before running it for real, unless *yes*."""
    try:
        preview = run(True)
    except RuntimeError as exc:
        _handle_runtime_error(exc)
    echo_result(preview)
    if dry_run:
        typer.echo('Dry run: nothing was changed.')
        return
    if not yes:
        typer.confirm(question, abort=True)
    try:
        run(False)
    except RuntimeError as exc:
        _handle_runtime_error(exc)
    typer.echo('Done.')


DryRunOption = typer.Option(False, '--dry-run', help='Show what would be deleted, and change nothing.')
YesOption = typer.Option(False, '--yes', '-y', help='Do not ask for confirmation.')


@admin_app.command('delete-workspace')
def delete_workspace_command(
    workspace_id: int = typer.Argument(help='Id of the workspace to delete.'),
    dry_run: bool = DryRunOption,
    yes: bool = YesOption,
) -> None:
    """Delete a workspace and all its data (sequences, primers, samples, lines, tags, memberships). Users are kept."""

    def echo_result(result: dict[str, Any]) -> None:
        workspace = result['workspace']
        typer.echo(f"Workspace to delete: {workspace['id']}\t{workspace['name']}")
        _echo_counts(result['counts'])

    _preview_then_apply(
        lambda dry: admin_db.delete_workspace(workspace_id, dry_run=dry),
        echo_result,
        dry_run=dry_run,
        yes=yes,
        question=f"Delete workspace {workspace_id} and all its data?",
    )


@admin_app.command('prune')
def prune_command(
    keep_workspace: list[int] = typer.Option(
        ..., '--keep-workspace', help='Id of a workspace to keep (repeat for several).'
    ),
    dry_run: bool = DryRunOption,
    yes: bool = YesOption,
) -> None:
    """Delete every workspace except the ones kept, and the users left without a workspace.

    Use it on a copy of the database, to make an instance with only some of the workspaces.

    A user without a workspace who created data that is kept is not deleted.
    """

    def echo_result(result: dict[str, Any]) -> None:
        typer.echo('Workspaces to delete:')
        for workspace in result['deleted_workspaces']:
            typer.echo(f"  {workspace['id']}\t{workspace['name']}")
        typer.echo('Users to delete:')
        for user in result['deleted_users']:
            typer.echo(f"  {user}")
        typer.echo('Users kept without a workspace, because they created data that is kept:')
        for user in result['kept_users']:
            typer.echo(f"  {user}")
        _echo_counts(result['counts'])

    _preview_then_apply(
        lambda dry: admin_db.prune(keep_workspace, dry_run=dry),
        echo_result,
        dry_run=dry_run,
        yes=yes,
        question='Delete these workspaces and users?',
    )


@admin_app.command('unlink-identities')
def unlink_identities_command(
    dry_run: bool = typer.Option(False, '--dry-run', help='Show which users would be unlinked, and change nothing.'),
    yes: bool = YesOption,
) -> None:
    """Unlink every user from their account at the identity provider, so that they are linked again by email.

    Use it on a copy of the database for an instance that uses another identity provider, or another
    application of the same one (e.g. a new Clerk application). At their next login, each user is linked to
    the account with their email, and keeps their workspaces and data.
    """

    def echo_result(result: dict[str, Any]) -> None:
        typer.echo('Users to unlink:')
        for user in result['unlinked_users']:
            typer.echo(f"  {user}")
        if result['users_without_email']:
            typer.echo('Users without an email, who cannot be linked again:')
            for user in result['users_without_email']:
                typer.echo(f"  {user}")

    _preview_then_apply(
        lambda dry: admin_db.unlink_identities(dry_run=dry),
        echo_result,
        dry_run=dry_run,
        yes=yes,
        question='Unlink these users?',
    )


__all__ = ['admin_app']
