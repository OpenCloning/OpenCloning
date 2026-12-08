"""Bulk rename of samples, and bulk update (rename / create a sample) of sequences."""

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from opencloning_db.context import WriteContext
from opencloning_db.models import BaseSequence, Sequence, SequenceSample, SequenceType, TemplateSequence, User

from .helpers import attach_standard_tokens, seed_standard_users, workspace_headers


@pytest.fixture
def bulk_client(request):
    engine, client, _ = request.getfixturevalue('engine_client_config_write')
    seeded = attach_standard_tokens(_seed(engine), client)
    seeded['engine'] = engine
    return seeded


def _seed(engine):
    with Session(engine) as session:
        ctx = seed_standard_users(session)
        w1_ctx = WriteContext(user=session.get(User, ctx['owner_w1_id']), workspace_id=ctx['w1'])
        w2_ctx = WriteContext(user=session.get(User, ctx['owner_w2_id']), workspace_id=ctx['w2'])

        def sequence(name, workspace, owner):
            return Sequence(
                workspace_id=ctx[workspace],
                name=name,
                file_content=f'{name}.gb',
                sequence_type=SequenceType.allele,
                seguid=f'SEGUID-{workspace}-{name}',
                created_by_id=ctx[owner],
            )

        seq_a = sequence('seq-a', 'w1', 'owner_w1_id')
        seq_b = sequence('seq-b', 'w1', 'owner_w1_id')
        # Two sequences with the same name, and one with the same name in another case
        dup_1 = sequence('dup', 'w1', 'owner_w1_id')
        dup_2 = sequence('dup', 'w1', 'owner_w1_id')
        case_1 = sequence('Case', 'w1', 'owner_w1_id')
        case_2 = sequence('case', 'w1', 'owner_w1_id')
        seq_w2 = sequence('seq-w2', 'w2', 'owner_w2_id')
        template_1 = TemplateSequence.from_create(name='template-1', sequence_type=SequenceType.allele, ctx=w1_ctx)
        template_2 = TemplateSequence.from_create(name='template-2', sequence_type=SequenceType.allele, ctx=w1_ctx)
        session.add_all([seq_a, seq_b, dup_1, dup_2, case_1, case_2, seq_w2, template_1, template_2])
        session.flush()
        session.add_all(
            [
                SequenceSample.from_create(uid='S1', sequence=seq_a, ctx=w1_ctx),
                SequenceSample.from_create(uid='S2', sequence=seq_a, ctx=w1_ctx),
                SequenceSample.from_create(uid='S3', sequence=seq_b, ctx=w1_ctx),
                SequenceSample.from_create(uid='S-W2', sequence=seq_w2, ctx=w2_ctx),
            ]
        )
        session.commit()
        return {
            **ctx,
            'seq_a': seq_a.id,
            'seq_b': seq_b.id,
            'case_1': case_1.id,
            'template_1': template_1.id,
        }


def _headers(c, role='owner'):
    return workspace_headers(c[f'token_{role}_w1'], c['w1'])


def _sample_uids(engine, workspace_id):
    with Session(engine) as session:
        return sorted(
            session.scalars(select(SequenceSample.uid).where(SequenceSample.uid_workspace_id == workspace_id))
        )


def _name(engine, sequence_id):
    with Session(engine) as session:
        return session.get(BaseSequence, sequence_id).name


# --- Samples ---


def test_sample_bulk_rename_validate_flags(bulk_client):
    c = bulk_client
    items = [
        {'uid': 's1', 'new_uid': 'S1-renamed'},  # clear (UID case-insensitive)
        {'uid': 'missing', 'new_uid': 'X'},  # not found
        {'uid': 'S2', 'new_uid': 'S3'},  # new UID taken (and also given in the next row)
        {'uid': 'S3', 'new_uid': 'S3'},  # unchanged
        {'uid': 'S-W2', 'new_uid': 'Y'},  # other workspace: not found
        {'uid': 'S1', 'new_uid': 'bad/uid'},  # duplicated uid, invalid new uid
    ]
    response = c['client'].post('/sequence_samples/bulk_rename/validate', headers=_headers(c, 'viewer'), json=items)
    assert response.status_code == 200
    rows = response.json()
    flags = [k for k in rows[0] if k not in ('uid', 'new_uid', 'sample_id')]
    set_flags = [sorted(k for k in flags if row[k]) for row in rows]
    assert set_flags == [
        ['uid_duplicated'],
        ['not_found'],
        ['new_uid_duplicated', 'new_uid_exists'],
        ['new_uid_duplicated', 'unchanged'],
        ['not_found'],
        ['new_uid_invalid', 'uid_duplicated'],
    ]
    assert rows[0]['sample_id'] is not None
    assert rows[1]['sample_id'] is None


def test_sample_bulk_rename_new_uid_duplicated_and_case_change(bulk_client):
    c = bulk_client
    items = [{'uid': 'S1', 'new_uid': 'new'}, {'uid': 'S2', 'new_uid': 'NEW'}, {'uid': 'S3', 'new_uid': 's3'}]
    rows = c['client'].post('/sequence_samples/bulk_rename/validate', headers=_headers(c), json=items).json()
    assert [r['new_uid_duplicated'] for r in rows] == [True, True, False]
    # Changing the case of its own UID is allowed
    assert not rows[2]['new_uid_exists'] and not rows[2]['unchanged']


def test_sample_bulk_rename_ok(bulk_client):
    c = bulk_client
    items = [{'uid': 'S1', 'new_uid': 'A1'}, {'uid': 's3', 'new_uid': 's3'}]
    response = c['client'].post('/sequence_samples/bulk_rename', headers=_headers(c), json=items)
    assert response.status_code == 200
    assert response.json() == {'renamed': 2}
    assert _sample_uids(c['engine'], c['w1']) == ['A1', 'S2', 's3']


def test_sample_bulk_rename_conflict_renames_nothing(bulk_client):
    c = bulk_client
    items = [{'uid': 'S1', 'new_uid': 'A1'}, {'uid': 'S2', 'new_uid': 'S3'}]
    response = c['client'].post('/sequence_samples/bulk_rename', headers=_headers(c), json=items)
    assert response.status_code == 409
    assert [row['new_uid_exists'] for row in response.json()] == [False, True]
    assert _sample_uids(c['engine'], c['w1']) == ['S1', 'S2', 'S3']


def test_sample_bulk_rename_viewer_forbidden(bulk_client):
    c = bulk_client
    response = c['client'].post(
        '/sequence_samples/bulk_rename', headers=_headers(c, 'viewer'), json=[{'uid': 'S1', 'new_uid': 'A1'}]
    )
    assert response.status_code == 403


# --- Sequences ---


def _set_flags(row):
    return sorted(k for k, v in row.items() if v is True and k != 'is_template')


def test_sequence_bulk_update_validate_flags(bulk_client):
    c = bulk_client
    items = [
        {'name': 'SEQ-A', 'new_name': 'seq-a-renamed', 'new_sample_uid': 'S9'},  # clear
        {'name': 'missing', 'new_name': 'x'},  # not found
        {'name': 'dup', 'new_name': 'y'},  # ambiguous
        {'name': 'Case', 'new_sample_uid': 'S10'},  # resolved by exact case
        {'name': 'seq-b', 'new_name': '', 'new_sample_uid': ''},  # nothing to do
        {'name': 'seq-w2', 'new_name': 'z'},  # other workspace: not found
    ]
    response = c['client'].post('/sequences/bulk_update/validate', headers=_headers(c, 'viewer'), json=items)
    assert response.status_code == 200
    rows = response.json()
    assert [_set_flags(row) for row in rows] == [
        [],
        ['not_found'],
        ['ambiguous'],
        [],
        ['nothing_to_do'],
        ['not_found'],
    ]
    assert rows[0]['sequence_id'] == c['seq_a']
    assert rows[3]['sequence_id'] == c['case_1']
    assert rows[4]['new_name'] is None and rows[4]['new_sample_uid'] is None


def test_sequence_bulk_update_validate_name_and_sample_conflicts(bulk_client):
    c = bulk_client
    items = [
        {'name': 'seq-a', 'new_name': 'seq-b', 'new_sample_uid': 's1'},  # name taken (warning), sample taken
        {'name': 'seq-a', 'new_sample_uid': 'bad/uid'},  # same sequence twice, invalid UID
        {'name': 'seq-b', 'new_name': 'common', 'new_sample_uid': 'new'},
        {'name': 'template-1', 'new_name': 'COMMON', 'new_sample_uid': 'NEW'},
        {'name': 'template-2', 'new_name': 'template-1'},  # template names are unique
    ]
    rows = c['client'].post('/sequences/bulk_update/validate', headers=_headers(c), json=items).json()
    assert [_set_flags(row) for row in rows] == [
        ['name_duplicated', 'new_name_exists', 'sample_uid_exists'],
        ['name_duplicated', 'sample_uid_invalid'],
        ['new_name_duplicated', 'sample_uid_duplicated'],
        ['new_name_duplicated', 'sample_uid_duplicated'],
        ['new_name_exists'],
    ]
    assert [row['is_template'] for row in rows] == [False, False, False, True, True]


def test_sequence_bulk_update_template_name_only_conflicts_with_templates(bulk_client):
    c = bulk_client
    items = [{'name': 'template-1', 'new_name': 'seq-a'}]
    rows = c['client'].post('/sequences/bulk_update/validate', headers=_headers(c), json=items).json()
    assert not rows[0]['new_name_exists']


def test_sequence_bulk_update_ok(bulk_client):
    c = bulk_client
    items = [
        {'name': 'seq-a', 'new_name': 'seq-b', 'new_sample_uid': 'S9'},  # warning only: allowed
        {'name': 'template-1', 'new_name': 'template-renamed'},
        {'name': 'seq-b', 'new_sample_uid': 'S10'},
    ]
    response = c['client'].post('/sequences/bulk_update?strict=false', headers=_headers(c), json=items)
    assert response.status_code == 200, response.json()
    assert response.json() == {'renamed': 2, 'created_samples': 2}
    assert _name(c['engine'], c['seq_a']) == 'seq-b'
    assert _name(c['engine'], c['template_1']) == 'template-renamed'
    assert _sample_uids(c['engine'], c['w1']) == ['S1', 'S10', 'S2', 'S3', 'S9']
    with Session(c['engine']) as session:
        sample = session.scalar(select(SequenceSample).where(SequenceSample.uid == 'S10'))
        assert sample.sequence_id == c['seq_b']


def test_sequence_bulk_update_strict_fails_on_warnings(bulk_client):
    c = bulk_client
    # A clear row and a warning (the new name is already used): strict is the default
    items = [{'name': 'seq-b', 'new_sample_uid': 'S10'}, {'name': 'seq-a', 'new_name': 'seq-b'}]
    response = c['client'].post('/sequences/bulk_update', headers=_headers(c), json=items)
    assert response.status_code == 409
    assert [row['new_name_exists'] for row in response.json()] == [False, True]
    assert _name(c['engine'], c['seq_a']) == 'seq-a'
    assert _sample_uids(c['engine'], c['w1']) == ['S1', 'S2', 'S3']


def test_sequence_bulk_update_conflict_changes_nothing(bulk_client):
    c = bulk_client
    items = [{'name': 'seq-a', 'new_name': 'renamed'}, {'name': 'seq-b', 'new_sample_uid': 'S1'}]
    response = c['client'].post('/sequences/bulk_update', headers=_headers(c), json=items)
    assert response.status_code == 409
    assert [row['sample_uid_exists'] for row in response.json()] == [False, True]
    assert _name(c['engine'], c['seq_a']) == 'seq-a'


def test_sequence_bulk_update_viewer_forbidden(bulk_client):
    c = bulk_client
    response = c['client'].post(
        '/sequences/bulk_update', headers=_headers(c, 'viewer'), json=[{'name': 'seq-a', 'new_name': 'x'}]
    )
    assert response.status_code == 403


# --- Values that cannot be sent to the database (a NUL character) ---


def test_sample_bulk_rename_nul_character_is_flagged(bulk_client):
    c = bulk_client
    items = [{'uid': 'S1', 'new_uid': 'bad\x00uid'}, {'uid': 'bad\x00uid', 'new_uid': 'A1'}]
    rows = c['client'].post('/sequence_samples/bulk_rename/validate', headers=_headers(c), json=items)
    assert rows.status_code == 200
    assert [(r['new_uid_invalid'], r['not_found']) for r in rows.json()] == [(True, False), (False, True)]
    response = c['client'].post('/sequence_samples/bulk_rename', headers=_headers(c), json=items)
    assert response.status_code == 409
    assert _sample_uids(c['engine'], c['w1']) == ['S1', 'S2', 'S3']


def test_sequence_bulk_update_nul_character_is_flagged(bulk_client):
    c = bulk_client
    items = [{'name': 'seq-a', 'new_name': 'x', 'new_sample_uid': 'bad\x00uid'}]
    rows = c['client'].post('/sequences/bulk_update/validate', headers=_headers(c), json=items)
    assert rows.status_code == 200
    assert rows.json()[0]['sample_uid_invalid']
    # Names have no validity flag: the request is refused
    for name_item in ({'name': 'bad\x00name', 'new_name': 'y'}, {'name': 'seq-a', 'new_name': 'bad\x00name'}):
        response = c['client'].post('/sequences/bulk_update/validate', headers=_headers(c), json=[name_item])
        assert response.status_code == 422
    response = c['client'].post('/sequences/bulk_update', headers=_headers(c), json=items)
    assert response.status_code == 409
    assert _name(c['engine'], c['seq_a']) == 'seq-a'
