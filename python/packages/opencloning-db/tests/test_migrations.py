"""Tests for opencloning_db.migrations helpers."""

import json

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from opencloning_db.init_db import load_seed_data
from opencloning_db.models import Base, User
from opencloning_db.migrations import (
    _alembic_root,
    downgrade_to,
    migrate_to,
    truncate_application_tables,
)


def test_alembic_root_finds_ini_and_versions():
    root = _alembic_root()
    assert (root / 'alembic.ini').is_file()
    assert (root / 'alembic' / 'versions').is_dir()


def test_truncate_application_tables_preserves_alembic_version(postgres_test_engine_write):
    """TRUNCATE must not target alembic_version (not in ORM metadata)."""
    assert 'alembic_version' not in Base.metadata.tables

    load_seed_data(postgres_test_engine_write)

    with postgres_test_engine_write.connect() as conn:
        version_before = conn.execute(text('SELECT version_num FROM alembic_version')).scalar_one()

    with Session(postgres_test_engine_write) as session:
        assert session.query(User).count() > 0

    truncate_application_tables(postgres_test_engine_write)

    with postgres_test_engine_write.connect() as conn:
        version_after = conn.execute(text('SELECT version_num FROM alembic_version')).scalar_one()
    assert version_after == version_before

    with Session(postgres_test_engine_write) as session:
        assert session.query(User).count() == 0


class TestMigration_8deebdee4ca0:

    _EXPECTED_UIDS_AFTER_MIGRATION = {
        'line': {'strain-a', 'STRAIN-A-dedupe1', 'unique-line'},
        'primer': {'ml7', 'ML7-dedupe1', 'unique-primer'},
        'sequence_sample': {'sample-1', 'SAMPLE-1-dedupe1', 'unique-sample'},
    }

    def _seed_workspace_case_insensitive_uid_collisions(
        self,
        conn,
        *,
        workspace_id: int,
        user_id: int,
    ) -> None:
        """Seed one workspace with case-only UID duplicates (valid under pre-migration constraints)."""
        id_base = workspace_id * 100

        conn.execute(
            text("""
                INSERT INTO line (workspace_id, uid, created_by_id)
                VALUES (:workspace_id, 'strain-a', :user_id),
                    (:workspace_id, 'STRAIN-A', :user_id),
                    (:workspace_id, 'unique-line', :user_id)
                """),
            {'workspace_id': workspace_id, 'user_id': user_id},
        )

        conn.execute(
            text("""
                INSERT INTO input_entity (id, workspace_id, type, name, created_by_id)
                VALUES (:id1, :workspace_id, 'primer', 'primer-1', :user_id),
                    (:id2, :workspace_id, 'primer', 'primer-2', :user_id),
                    (:id3, :workspace_id, 'primer', 'primer-unique', :user_id)
                """),
            {
                'id1': id_base + 1,
                'id2': id_base + 2,
                'id3': id_base + 3,
                'workspace_id': workspace_id,
                'user_id': user_id,
            },
        )
        conn.execute(
            text("""
                INSERT INTO primer (id, workspace_id, uid, sequence)
                VALUES (:id1, :workspace_id, 'ml7', 'ACGT'),
                    (:id2, :workspace_id, 'ML7', 'ACGT'),
                    (:id3, :workspace_id, 'unique-primer', 'ACGT')
                """),
            {'id1': id_base + 1, 'id2': id_base + 2, 'id3': id_base + 3, 'workspace_id': workspace_id},
        )

        seq_id = id_base + 10
        conn.execute(
            text("""
                INSERT INTO input_entity (id, workspace_id, type, name, created_by_id)
                VALUES (:seq_id, :workspace_id, 'sequence', 'plasmid-seq', :user_id)
                """),
            {'seq_id': seq_id, 'workspace_id': workspace_id, 'user_id': user_id},
        )
        conn.execute(
            text('INSERT INTO base_sequence (id, sequence_type) VALUES (:seq_id, \'plasmid\')'),
            {'seq_id': seq_id},
        )
        conn.execute(
            text("""
                INSERT INTO sequence (id, overhang_crick_3prime, overhang_watson_3prime, seguid, file_content)
                VALUES (:seq_id, 0, 0, :seguid, '')
                """),
            {'seq_id': seq_id, 'seguid': f'MIGTESTSEG{workspace_id}'},
        )
        instance_ids = [
            conn.execute(
                text("""
                    INSERT INTO sequence_instance (sequence_id, type)
                    VALUES (:seq_id, 'sequence_sample')
                    RETURNING id
                    """),
                {'seq_id': seq_id},
            ).scalar_one()
            for _ in range(3)
        ]
        conn.execute(
            text("""
                INSERT INTO sequence_sample (id, workspace_id, uid)
                VALUES (:id1, :workspace_id, 'sample-1'),
                    (:id2, :workspace_id, 'SAMPLE-1'),
                    (:id3, :workspace_id, 'unique-sample')
                """),
            {
                'id1': instance_ids[0],
                'id2': instance_ids[1],
                'id3': instance_ids[2],
                'workspace_id': workspace_id,
            },
        )

    def _seed_case_insensitive_uid_collisions(self, conn) -> None:
        """Insert minimal rows with case-only UID duplicates in workspaces 1 and 2."""
        user_id = conn.execute(text("""
                INSERT INTO "user" (email, display_name, password_hash, is_instance_admin)
                VALUES ('migration@test.com', 'Migr', NULL, false)
                RETURNING id
                """)).scalar_one()
        for workspace_id in (1, 2):
            conn.execute(
                text('INSERT INTO workspace (id, name) VALUES (:workspace_id, :name)'),
                {'workspace_id': workspace_id, 'name': f'migration-ws-{workspace_id}'},
            )
            self._seed_workspace_case_insensitive_uid_collisions(conn, workspace_id=workspace_id, user_id=user_id)

    def test_make_uids_unique_migration_renames_case_insensitive_duplicates(self, postgres_test_engine_write):
        """Migration renames CI UID collisions per workspace; unique UIDs are left unchanged."""
        engine = postgres_test_engine_write
        downgrade_to(engine, '995b57893b33')

        with engine.begin() as conn:
            self._seed_case_insensitive_uid_collisions(conn)

        migrate_to(engine, '8deebdee4ca0')

        with engine.connect() as conn:
            for workspace_id in (1, 2):
                line_uids = {
                    row[0]
                    for row in conn.execute(
                        text('SELECT uid FROM line WHERE workspace_id = :workspace_id'),
                        {'workspace_id': workspace_id},
                    ).fetchall()
                }
                primer_uids = {
                    row[0]
                    for row in conn.execute(
                        text('SELECT uid FROM primer WHERE workspace_id = :workspace_id'),
                        {'workspace_id': workspace_id},
                    ).fetchall()
                }
                sample_uids = {
                    row[0]
                    for row in conn.execute(
                        text('SELECT uid FROM sequence_sample WHERE workspace_id = :workspace_id'),
                        {'workspace_id': workspace_id},
                    ).fetchall()
                }
                assert line_uids == self._EXPECTED_UIDS_AFTER_MIGRATION['line']
                assert primer_uids == self._EXPECTED_UIDS_AFTER_MIGRATION['primer']
                assert sample_uids == self._EXPECTED_UIDS_AFTER_MIGRATION['sequence_sample']

            indexes = {row[0] for row in conn.execute(text("""
                        SELECT indexname FROM pg_indexes
                        WHERE indexname IN (
                            'uq_line_workspace_uid_ci',
                            'uq_primer_workspace_uid_ci',
                            'uq_sequence_sample_workspace_uid_ci'
                        )
                        """)).fetchall()}

        assert indexes == {
            'uq_line_workspace_uid_ci',
            'uq_primer_workspace_uid_ci',
            'uq_sequence_sample_workspace_uid_ci',
        }

        with engine.begin() as conn:
            with pytest.raises(IntegrityError):
                conn.execute(text("""
                        INSERT INTO line (workspace_id, uid, created_by_id)
                        VALUES (1, 'Strain-A', 1)
                        """))


class TestMigration_3c5e8f1a9b27:
    """Sequencing files move from sequences to samples."""

    def _insert_sequence(self, conn, *, seq_id: int, workspace_id: int, user_id: int) -> None:
        conn.execute(
            text("""
                INSERT INTO input_entity (id, workspace_id, type, name, created_by_id)
                VALUES (:id, :workspace_id, 'sequence', :name, :user_id)
                """),
            {'id': seq_id, 'workspace_id': workspace_id, 'name': f'seq-{seq_id}', 'user_id': user_id},
        )
        conn.execute(text("INSERT INTO base_sequence (id, sequence_type) VALUES (:id, 'plasmid')"), {'id': seq_id})
        conn.execute(
            text("""
                INSERT INTO sequence (id, overhang_crick_3prime, overhang_watson_3prime, seguid, file_content)
                VALUES (:id, 0, 0, :seguid, '')
                """),
            {'id': seq_id, 'seguid': f'SEG{seq_id}'},
        )

    def _insert_sample(self, conn, *, seq_id: int, workspace_id: int, uid: str) -> int:
        sample_id = conn.execute(
            text("INSERT INTO sequence_instance (sequence_id, type) VALUES (:id, 'sequence_sample') RETURNING id"),
            {'id': seq_id},
        ).scalar_one()
        conn.execute(
            text('INSERT INTO sequence_sample (id, workspace_id, uid) VALUES (:id, :workspace_id, :uid)'),
            {'id': sample_id, 'workspace_id': workspace_id, 'uid': uid},
        )
        return sample_id

    def _insert_files(self, conn, seq_id: int, *names: str) -> None:
        for name in names:
            conn.execute(
                text("""
                    INSERT INTO sequencing_file (sequence_id, original_name, file_content)
                    VALUES (:seq_id, :name, 'x')
                    """),
                {'seq_id': seq_id, 'name': name},
            )

    def _files(self, conn) -> dict[str, str]:
        """{file name: sample uid}"""
        return dict(conn.execute(text("""
                    SELECT sf.original_name, ss.uid
                    FROM sequencing_file sf JOIN sequence_sample ss ON ss.id = sf.sequence_instance_id
                    """)).fetchall())

    def test_sequencing_files_to_samples(self, postgres_test_engine_write):
        engine = postgres_test_engine_write
        downgrade_to(engine, 'eae106d3b1d2')

        with engine.begin() as conn:
            user_id = conn.execute(text("""
                    INSERT INTO "user" (email, display_name, is_instance_admin)
                    VALUES ('migration@test.com', 'Migr', false)
                    RETURNING id
                    """)).scalar_one()
            conn.execute(text("INSERT INTO workspace (id, name) VALUES (1, 'ws')"))
            for seq_id in (101, 102, 103, 104):
                self._insert_sequence(conn, seq_id=seq_id, workspace_id=1, user_id=user_id)
            # One sample: all files go to it
            self._insert_sample(conn, seq_id=101, workspace_id=1, uid='only-sample')
            self._insert_files(conn, 101, 'a1.ab1', 'a2.ab1')
            # No sample: placeholder, its uid is already taken
            # we create a smaple in 104 that has the name that would have been
            # generated automatically if 102 had no samples
            self._insert_sample(conn, seq_id=104, workspace_id=1, uid='Unassigned-102')
            self._insert_files(conn, 102, 'b.ab1')
            # Several samples: by uid in the file name (longest match), else placeholder
            self._insert_sample(conn, seq_id=103, workspace_id=1, uid='clone-1')
            self._insert_sample(conn, seq_id=103, workspace_id=1, uid='clone-10')
            self._insert_files(conn, 103, 'CLONE-10_run.ab1', 'clone-1_run.ab1', 'other.ab1')

        migrate_to(engine, '3c5e8f1a9b27')

        with engine.begin() as conn:
            assert self._files(conn) == {
                'a1.ab1': 'only-sample',
                'a2.ab1': 'only-sample',
                'b.ab1': 'unassigned-102-1',
                'CLONE-10_run.ab1': 'clone-10',
                'clone-1_run.ab1': 'clone-1',
                'other.ab1': 'unassigned-103',
            }
            placeholder_seq, created_by = conn.execute(text("""
                    SELECT si.sequence_id, ss.created_by_id
                    FROM sequence_sample ss JOIN sequence_instance si ON si.id = ss.id
                    WHERE ss.uid = 'unassigned-103'
                    """)).one()
            assert (placeholder_seq, created_by) == (103, user_id)
            assert (
                conn.execute(
                    text('SELECT count(*) FROM sequence_sample WHERE created_by_id = :u'), {'u': user_id}
                ).scalar_one()
                == conn.execute(text('SELECT count(*) FROM sequence_sample')).scalar_one()
            )

            # A file with the same name in another sample of the same sequence
            clone_1 = conn.execute(text("SELECT id FROM sequence_sample WHERE uid = 'clone-1'")).scalar_one()
            conn.execute(
                text("""
                    INSERT INTO sequencing_file (sequence_instance_id, original_name, file_content)
                    VALUES (:id, 'other.ab1', 'x')
                    """),
                {'id': clone_1},
            )

        downgrade_to(engine, 'eae106d3b1d2')

        with engine.connect() as conn:
            files = sorted(conn.execute(text('SELECT sequence_id, original_name FROM sequencing_file')).fetchall())
        assert files == [
            (101, 'a1.ab1'),
            (101, 'a2.ab1'),
            (102, 'b.ab1'),
            (103, 'CLONE-10_run.ab1'),
            # Renamed, the file of the placeholder sample keeps the name
            (103, 'clone-1_other.ab1'),
            (103, 'clone-1_run.ab1'),
            (103, 'other.ab1'),
        ]


class TestMigration_849afc9daed4:
    """Remove AnnotationSource: annotated sequences take the place of their input."""

    PLAIN_GENBANK = """LOCUS       plain                     12 bp    DNA     linear   UNK 01-JAN-1980
FEATURES             Location/Qualifiers
     misc_feature    1..4
                     /label="original_feature"
ORIGIN
        1 acgtacgtac gt
//
"""
    ANNOTATED_GENBANK = """LOCUS       plain_annotated           12 bp    DNA     linear   SYN 01-JAN-1980
COMMENT     Annotated with pLannotate v1.2.2
FEATURES             Location/Qualifiers
     CDS             3..10
                     /note="pLannotate"
                     /label="X (fragment)"
                     /database="swissprot"
ORIGIN
        1 acgtacgtac gt
//
"""
    SWISSPROT_HIT = {
        'type': 'PlannotateAnnotationReport',
        'sseqid': 'P12345',
        'start_location': 2,
        'end_location': 10,
        'strand': 1,
        'database': 'swissprot',
        'Feature': 'X',
        'Description': 'X_HUMAN',
    }

    def _insert_sequence(self, conn, seq_id, name, file_content, source_type, extra_fields, inputs):
        conn.execute(
            text("""
                INSERT INTO input_entity (id, workspace_id, type, name, created_by_id)
                VALUES (:id, 1, :type, :name, :user_id)
                """),
            {
                'id': seq_id,
                'type': 'sequence',
                'name': name,
                'user_id': self.user_id,
            },
        )
        conn.execute(text('INSERT INTO base_sequence (id) VALUES (:id)'), {'id': seq_id})
        conn.execute(
            text("""
                INSERT INTO sequence (id, overhang_crick_3prime, overhang_watson_3prime, seguid, file_content)
                VALUES (:id, 0, 0, 'SEGUID', :file_content)
                """),
            {'id': seq_id, 'file_content': file_content},
        )
        conn.execute(
            text('INSERT INTO source (id, type, extra_fields) VALUES (:id, :type, :extra_fields)'),
            {'id': seq_id, 'type': source_type, 'extra_fields': json.dumps(extra_fields)},
        )
        for position, input_id in enumerate(inputs):
            conn.execute(
                text("""
                    INSERT INTO source_input (source_id, position, input_entity_id, type)
                    VALUES (:id, :position, :input_id, 'source_input')
                    """),
                {'id': seq_id, 'position': position, 'input_id': input_id},
            )

    def _seed(self, conn):
        self.user_id = conn.execute(text("""
                INSERT INTO "user" (email, display_name, is_instance_admin)
                VALUES ('annotation@test.com', 'Annot', false)
                RETURNING id
                """)).scalar_one()
        conn.execute(text("INSERT INTO workspace (id, name) VALUES (1, 'annotation-ws')"))
        annotation = {'annotation_tool': 'plannotate', 'annotation_tool_version': '1.2.2'}
        uploaded = {'file_name': 'plain.gb', 'index_in_file': 0, 'circularize': False}

        # P (upload) -> A (annotation, with a swissprot hit) -> C (reverse complement of A)
        self._insert_sequence(conn, 101, 'P', self.PLAIN_GENBANK, 'UploadedFileSource', uploaded, [])
        self._insert_sequence(
            conn,
            102,
            'A',
            self.ANNOTATED_GENBANK,
            'AnnotationSource',
            {**annotation, 'annotation_report': [self.SWISSPROT_HIT]},
            [101],
        )
        self._insert_sequence(conn, 103, 'C', self.PLAIN_GENBANK, 'ReverseComplementSource', {}, [102])
        # A sample of A, with a sequencing file, and tags (one of them also on P)
        instance_id = conn.execute(text("""
                INSERT INTO sequence_instance (sequence_id, type) VALUES (102, 'sequence_sample') RETURNING id
                """)).scalar_one()
        conn.execute(
            text("""
                INSERT INTO sequence_sample (id, workspace_id, uid, created_by_id)
                VALUES (:id, 1, 'sample-of-A', :user_id)
                """),
            {'id': instance_id, 'user_id': self.user_id},
        )
        conn.execute(
            text("""
                INSERT INTO sequencing_file (original_name, file_content, sequence_instance_id)
                VALUES ('read.ab1', 'data', :id)
                """),
            {'id': instance_id},
        )
        self.instance_id = instance_id
        tag_ids = [
            conn.execute(
                text('INSERT INTO tag (workspace_id, name) VALUES (1, :name) RETURNING id'), {'name': name}
            ).scalar_one()
            for name in ('shared', 'only-A', 'only-P')
        ]
        self.tag_ids = tag_ids
        for input_entity_id, tag_id in [(101, tag_ids[0]), (102, tag_ids[0]), (102, tag_ids[1]), (101, tag_ids[2])]:
            conn.execute(
                text('INSERT INTO input_entity_tag (input_entity_id, tag_id) VALUES (:e, :t)'),
                {'e': input_entity_id, 't': tag_id},
            )

        # Chain: Q (upload) -> B1 (annotation) -> B2 (annotation of B1)
        self._insert_sequence(conn, 201, 'Q', self.PLAIN_GENBANK, 'UploadedFileSource', uploaded, [])
        self._insert_sequence(conn, 202, 'B1', 'B1 content', 'AnnotationSource', annotation, [201])
        self._insert_sequence(conn, 203, 'B2', 'B2 content', 'AnnotationSource', annotation, [202])

    def test_remove_annotation_source(self, postgres_test_engine_write):
        engine = postgres_test_engine_write
        downgrade_to(engine, '3c5e8f1a9b27')
        with engine.begin() as conn:
            self._seed(conn)
        migrate_to(engine, '849afc9daed4')

        with engine.connect() as conn:

            def scalar(query, **params):
                return conn.execute(text(query), params).scalar()

            # The annotated sequences and their sources are gone
            for table in ('input_entity', 'base_sequence', 'source'):
                ids = set(conn.execute(text(f'SELECT id FROM {table}')).scalars())
                assert ids == {101, 103, 201}, table
            assert scalar("SELECT count(*) FROM source WHERE type::text = 'AnnotationSource'") == 0

            # P keeps its id, name and source, with the annotated content and the db_xref of the hit
            assert scalar('SELECT name FROM input_entity WHERE id = 101') == 'P'
            assert scalar('SELECT type::text FROM source WHERE id = 101') == 'UploadedFileSource'
            p_content = scalar('SELECT file_content FROM sequence WHERE id = 101')
            assert 'Annotated with pLannotate' in p_content
            assert '/db_xref="UniProtKB/Swiss-Prot:P12345"' in p_content
            assert 'original_feature' not in p_content

            # C now uses P, and the sample (with its sequencing file) and tags of A are on P
            assert scalar('SELECT input_entity_id FROM source_input WHERE source_id = 103') == 101
            assert scalar('SELECT sequence_id FROM sequence_instance WHERE id = :id', id=self.instance_id) == 101
            assert (
                scalar('SELECT count(*) FROM sequencing_file WHERE sequence_instance_id = :id', id=self.instance_id)
                == 1
            )
            tags_of_p = set(
                conn.execute(text('SELECT tag_id FROM input_entity_tag WHERE input_entity_id = 101')).scalars()
            )
            assert tags_of_p == set(self.tag_ids)
            assert scalar('SELECT count(*) FROM input_entity_tag WHERE input_entity_id = 102') == 0

            # A chain of annotations ends in Q, with the content of the last one
            assert scalar('SELECT file_content FROM sequence WHERE id = 201') == 'B2 content'
            assert scalar('SELECT count(*) FROM source_input WHERE source_id IN (202, 203)') == 0

            # The value is no longer in the enum
            values = set(conn.execute(text('SELECT unnest(enum_range(NULL::sourcetype))::text')).scalars())
            assert 'AnnotationSource' not in values
            assert 'ReverseComplementSource' in values

        # Downgrade adds the enum value back (the annotations are not restored)
        downgrade_to(engine, '3c5e8f1a9b27')
        with engine.connect() as conn:
            values = set(conn.execute(text('SELECT unnest(enum_range(NULL::sourcetype))::text')).scalars())
        assert 'AnnotationSource' in values
        migrate_to(engine, '849afc9daed4')
