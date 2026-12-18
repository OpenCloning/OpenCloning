"""Tests for deleting workspaces and pruning a database to some of its workspaces."""

from __future__ import annotations

import json
from pathlib import Path

import opencloning_linkml.datamodel.models as opencloning_models
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session
from typer.testing import CliRunner

import opencloning_db.db as db_module
import opencloning_db.init_db as init_db_module
from opencloning_cli import admin_db
from opencloning_cli.main import app
from opencloning_db.context import WriteContext
from opencloning_db.db import cloning_strategy_to_db, create_sequencing_file
from opencloning_db.init_db import load_seed_data
from opencloning_db.migrations import reset_database
from opencloning_db.models import (
    Base,
    Line,
    Primer,
    SequenceInLine,
    SequenceSample,
    SequenceType,
    Tag,
    TemplateSequence,
    User,
    Workspace,
    WorkspaceMembership,
    WorkspaceRole,
)

runner = CliRunner()

_SEED_DATA_DIR = Path(init_db_module.__file__).resolve().parent / 'init_db'
# Tables that hold rows outside any workspace
_TABLES_OUTSIDE_WORKSPACES = {'user', 'workspace', 'workspace_membership'}


@pytest.fixture
def seeded_engine(temp_workspace):
    _, config = temp_workspace
    engine = db_module.get_engine(config)
    reset_database(engine)
    load_seed_data(engine)
    return engine


def _workspace_id(session: Session, name: str) -> int:
    return session.scalar(select(Workspace.id).where(Workspace.name == name))


def _add_user(session: Session, name: str) -> User:
    user = User(email=f"{name}@example.com", display_name=name.title())
    session.add(user)
    session.flush()
    return user


def _add_workspace_with_data(session: Session, name: str, member: User) -> int:
    """A workspace with a row in every table that a workspace owns."""
    workspace = Workspace(name=name)
    session.add(workspace)
    session.flush()
    session.add(WorkspaceMembership(user_id=member.id, workspace_id=workspace.id, role=WorkspaceRole.owner))
    ctx = WriteContext(user=member, workspace_id=workspace.id)

    with open(_SEED_DATA_DIR / 'gibson_assembly.json') as f:
        strategy = opencloning_models.CloningStrategy.model_validate(json.load(f))
    sequences, _ = cloning_strategy_to_db(strategy, session, ctx=ctx)

    tag = Tag(name='tag', workspace_id=workspace.id)
    parent = Line.from_create(uid='parent', ctx=ctx)
    line = Line.from_create(uid='line', ctx=ctx)
    session.add_all([parent, line])
    line.parents = [parent]
    line.tags.append(tag)
    template = TemplateSequence.from_create(name='template', sequence_type=SequenceType.allele, ctx=ctx)
    line.sequences_in_line.append(SequenceInLine(sequence=template))
    line.sequences_in_line.append(SequenceInLine(sequence=sequences[-1]))
    sequences[-1].tags.append(tag)
    sample = SequenceSample.from_create(uid='sample', sequence=sequences[-1], ctx=ctx)
    session.add(sample)
    session.add(create_sequencing_file(sample, b'ACGT', 'read.fasta'))
    session.flush()
    return workspace.id


def _counts(engine) -> dict[str, int]:
    with Session(engine) as session:
        return admin_db._row_counts(session)


class TestDeleteWorkspace:
    def test_deletes_exactly_the_rows_of_the_workspace(self, seeded_engine):
        before = _counts(seeded_engine)
        with Session(seeded_engine) as session:
            carol = _add_user(session, 'carol')
            workspace_id = _add_workspace_with_data(session, 'Carol lab', carol)
            session.commit()
        with_workspace = _counts(seeded_engine)
        # Check that the helper fills every table that a workspace owns, so that this test covers them
        assert [
            name for name in before if name not in _TABLES_OUTSIDE_WORKSPACES and with_workspace[name] == before[name]
        ] == []

        result = admin_db.delete_workspace(workspace_id)

        assert result['workspace'] == {'id': workspace_id, 'name': 'Carol lab'}
        assert result['counts']['workspace'] == (with_workspace['workspace'], before['workspace'])
        # Everything is back as before, but the user, who is kept
        assert _counts(seeded_engine) == {**before, 'user': before['user'] + 1}

    def test_deleting_the_seeded_workspace_empties_every_workspace_table(self, seeded_engine):
        with Session(seeded_engine) as session:
            bootstrap_id = _workspace_id(session, 'Bootstrap Workspace')
            other_id = _workspace_id(session, 'Other Workspace')

        admin_db.delete_workspace(bootstrap_id)

        counts = _counts(seeded_engine)
        assert {name: count for name, count in counts.items() if name not in _TABLES_OUTSIDE_WORKSPACES} == {
            name: 0 for name in counts if name not in _TABLES_OUTSIDE_WORKSPACES
        }
        with Session(seeded_engine) as session:
            assert session.scalars(select(Workspace.id)).all() == [other_id]
            assert session.scalars(select(WorkspaceMembership.workspace_id)).all() == [other_id]

    def test_dry_run_changes_nothing(self, seeded_engine):
        before = _counts(seeded_engine)
        with Session(seeded_engine) as session:
            bootstrap_id = _workspace_id(session, 'Bootstrap Workspace')

        result = admin_db.delete_workspace(bootstrap_id, dry_run=True)

        assert result['counts']['workspace'] == (before['workspace'], before['workspace'] - 1)
        assert _counts(seeded_engine) == before

    def test_not_found(self, seeded_engine):
        with pytest.raises(RuntimeError, match='Workspace not found: 999999'):
            admin_db.delete_workspace(999999)


@pytest.fixture
def prune_setup(seeded_engine):
    """Seed, plus Carol's workspace and Erin, a member of it who created a primer in the bootstrap workspace."""
    with Session(seeded_engine) as session:
        bootstrap_id = _workspace_id(session, 'Bootstrap Workspace')
        carol = _add_user(session, 'carol')
        carol_workspace_id = _add_workspace_with_data(session, 'Carol lab', carol)
        erin = _add_user(session, 'erin')
        session.add(WorkspaceMembership(user_id=erin.id, workspace_id=carol_workspace_id, role=WorkspaceRole.editor))
        session.add(
            Primer.from_pydantic(
                opencloning_models.Primer(id=0, name='erin_primer', sequence='ACGTACGT'),
                ctx=WriteContext(user=erin, workspace_id=bootstrap_id),
            )
        )
        session.commit()
    return seeded_engine, bootstrap_id, carol_workspace_id


class TestPrune:
    def test_keeps_only_the_given_workspaces_and_their_users(self, prune_setup):
        engine, bootstrap_id, carol_workspace_id = prune_setup
        before = _counts(engine)
        with Session(engine) as session:
            other_id = _workspace_id(session, 'Other Workspace')

        result = admin_db.prune([bootstrap_id])

        assert result['counts']['user'] == (before['user'], before['user'] - 2)
        assert result['counts']['workspace'] == (before['workspace'], 1)

        assert result['deleted_workspaces'] == [
            {'id': other_id, 'name': 'Other Workspace'},
            {'id': carol_workspace_id, 'name': 'Carol lab'},
        ]
        assert result['deleted_users'] == ['other-workspace-user@example.com', 'carol@example.com']
        assert result['kept_users'] == ['erin@example.com']
        with Session(engine) as session:
            assert session.scalars(select(Workspace.id)).all() == [bootstrap_id]
            assert sorted(session.scalars(select(User.email)).all()) == [
                'bootstrap+clerk_test@example.com',
                'erin@example.com',
                'view-only-user@example.com',
            ]
            assert session.scalar(select(Primer).where(Primer.name == 'erin_primer')) is not None

    def test_dry_run_changes_nothing(self, prune_setup):
        engine, bootstrap_id, _ = prune_setup
        before = _counts(engine)

        result = admin_db.prune([bootstrap_id], dry_run=True)

        assert result['deleted_users'] == ['other-workspace-user@example.com', 'carol@example.com']
        assert _counts(engine) == before

    def test_keep_workspace_not_found(self, prune_setup):
        engine, bootstrap_id, _ = prune_setup
        before = _counts(engine)
        with pytest.raises(RuntimeError, match='Workspace not found: 999999'):
            admin_db.prune([bootstrap_id, 999999])
        assert _counts(engine) == before

    def test_requires_a_workspace_to_keep(self, prune_setup):
        with pytest.raises(RuntimeError, match='at least one workspace'):
            admin_db.prune([])


class TestCommands:
    def test_prune_asks_before_deleting(self, prune_setup):
        engine, bootstrap_id, _ = prune_setup
        before = _counts(engine)

        result = runner.invoke(app, ['admin', 'prune', '--keep-workspace', str(bootstrap_id)], input='n\n')

        assert result.exit_code == 1
        assert 'Carol lab' in result.output
        assert 'erin@example.com' in result.output
        assert _counts(engine) == before

    def test_prune_dry_run(self, prune_setup):
        engine, bootstrap_id, _ = prune_setup
        before = _counts(engine)

        result = runner.invoke(app, ['admin', 'prune', '--keep-workspace', str(bootstrap_id), '--dry-run'])

        assert result.exit_code == 0, result.output
        assert 'carol@example.com' in result.output
        assert 'Dry run: nothing was changed.' in result.output
        assert _counts(engine) == before

    def test_prune_yes(self, prune_setup):
        engine, bootstrap_id, carol_workspace_id = prune_setup

        result = runner.invoke(
            app,
            [
                'admin',
                'prune',
                '--keep-workspace',
                str(bootstrap_id),
                '--keep-workspace',
                str(carol_workspace_id),
                '-y',
            ],
        )

        assert result.exit_code == 0, result.output
        with Session(engine) as session:
            assert sorted(session.scalars(select(Workspace.id)).all()) == sorted([bootstrap_id, carol_workspace_id])

    def test_prune_keep_workspace_not_found(self, prune_setup):
        result = runner.invoke(app, ['admin', 'prune', '--keep-workspace', '999999', '-y'])
        assert result.exit_code == 1
        assert 'Workspace not found: 999999' in result.output

    def test_delete_workspace(self, prune_setup):
        engine, _, carol_workspace_id = prune_setup

        result = runner.invoke(app, ['admin', 'delete-workspace', str(carol_workspace_id)], input='y\n')

        assert result.exit_code == 0, result.output
        assert 'Carol lab' in result.output
        with Session(engine) as session:
            assert session.get(Workspace, carol_workspace_id) is None

    def test_delete_workspace_not_found(self, prune_setup):
        result = runner.invoke(app, ['admin', 'delete-workspace', '999999', '--yes'])
        assert result.exit_code == 1
        assert 'Workspace not found: 999999' in result.output


def test_tables_outside_workspaces_exist():
    # If one of these is renamed, the tests above would silently check less
    assert _TABLES_OUTSIDE_WORKSPACES <= set(Base.metadata.tables)
