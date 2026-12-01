"""Remove AnnotationSource (opencloning-linkml 2.0.0): annotated sequences take the place of their input

Revision ID: 849afc9daed4
Revises: 3c5e8f1a9b27
Create Date: 2026-12-01 16:00:00.000000

pLannotate writes its results as features of the annotated sequence, so opencloning-linkml 2.0.0 removes
AnnotationSource. As its migration does for cloning strategies, each AnnotationSource is spliced out:

- its input sequence (which keeps its id, name and source) takes the content of the annotated sequence (unlike
  the opencloning-linkml migration, the db_xref of the hits in the report are not added to the features);
- whatever used the annotated sequence now uses the input sequence: sources that take it as input, its
  instances (samples and sequences in lines, with their sequencing files) and its tags;
- the AnnotationSource and the annotated sequence are deleted, and the value is removed from sourcetype.

The input sequence gets the annotated content for all its uses. The id of the annotated sequence no longer
exists.
"""

from typing import Sequence, Union

from alembic import op
from sqlalchemy import text

# revision identifiers, used by Alembic.
revision: str = '849afc9daed4'
down_revision: Union[str, Sequence[str], None] = '3c5e8f1a9b27'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _splice_annotation_source(conn, source_id: int) -> None:
    # The output of a source has the same id as the source
    annotated_id = source_id
    # Read the input here (not before the loop): splicing an earlier annotation of a chain changes it
    input_id = conn.execute(
        text('SELECT input_entity_id FROM source_input WHERE source_id = :id ORDER BY position LIMIT 1'),
        {'id': source_id},
    ).scalar_one()
    ids = {'annotated_id': annotated_id, 'input_id': input_id}
    # Sources always output a sequence (not a template sequence): source.id references sequence.id
    conn.execute(
        text(
            'UPDATE sequence SET file_content = (SELECT file_content FROM sequence WHERE id = :annotated_id) '
            'WHERE id = :input_id'
        ),
        ids,
    )
    conn.execute(
        text('UPDATE source_input SET input_entity_id = :input_id WHERE input_entity_id = :annotated_id'), ids
    )
    conn.execute(text('UPDATE sequence_instance SET sequence_id = :input_id WHERE sequence_id = :annotated_id'), ids)
    conn.execute(
        text("""
            INSERT INTO input_entity_tag (input_entity_id, tag_id)
            SELECT :input_id, tag_id FROM input_entity_tag WHERE input_entity_id = :annotated_id
            ON CONFLICT DO NOTHING
            """),
        ids,
    )
    conn.execute(text('DELETE FROM input_entity_tag WHERE input_entity_id = :annotated_id'), ids)

    # The annotation source (and its input), then the annotated sequence
    conn.execute(text('DELETE FROM source_input WHERE source_id = :annotated_id'), ids)
    conn.execute(text('DELETE FROM source WHERE id = :annotated_id'), ids)
    for table in ('sequence', 'base_sequence', 'input_entity'):
        conn.execute(text(f'DELETE FROM {table} WHERE id = :annotated_id'), ids)


def upgrade() -> None:
    """Upgrade schema."""
    conn = op.get_bind()
    source_ids = conn.execute(text("SELECT id FROM source WHERE type = 'AnnotationSource' ORDER BY id")).scalars()
    for source_id in list(source_ids):
        _splice_annotation_source(conn, source_id)

    # Remove the value from the enum (Postgres cannot drop a value: the type is recreated)
    values = conn.execute(text('SELECT unnest(enum_range(NULL::sourcetype))::text')).scalars()
    values = [v for v in values if v != 'AnnotationSource']
    op.execute('ALTER TYPE sourcetype RENAME TO sourcetype_old')
    op.execute('CREATE TYPE sourcetype AS ENUM (' + ', '.join(f"'{v}'" for v in values) + ')')
    op.execute('ALTER TABLE source ALTER COLUMN type TYPE sourcetype USING type::text::sourcetype')
    op.execute('DROP TYPE sourcetype_old')


def downgrade() -> None:
    """Downgrade schema. Only the enum value is added back: the annotation sources are not restored."""
    op.execute("ALTER TYPE sourcetype ADD VALUE IF NOT EXISTS 'AnnotationSource' AFTER 'PolymeraseExtensionSource'")
