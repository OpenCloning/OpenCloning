"""Remove AnnotationSource (opencloning-linkml 2.0.0): annotated sequences take the place of their input

Revision ID: 849afc9daed4
Revises: 3c5e8f1a9b27
Create Date: 2026-12-01 16:00:00.000000

pLannotate writes its results as features of the annotated sequence, so opencloning-linkml 2.0.0 removes
AnnotationSource. As its migration does for cloning strategies, each AnnotationSource is spliced out:

- its input sequence (which keeps its id, name and source) takes the content of the annotated sequence, with
  the ids of swissprot and Rfam hits added to the features as db_xref (they are only in the report);
- whatever used the annotated sequence now uses the input sequence: sources that take it as input, its
  instances (samples and sequences in lines, with their sequencing files) and its tags;
- the AnnotationSource and the annotated sequence are deleted, and the value is removed from sourcetype.

The input sequence gets the annotated content for all its uses. The id of the annotated sequence no longer
exists.
"""

import re
from io import StringIO
from typing import Sequence, Union
import warnings

from alembic import op
from sqlalchemy import text

# revision identifiers, used by Alembic.
revision: str = '849afc9daed4'
down_revision: Union[str, Sequence[str], None] = '3c5e8f1a9b27'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# The db_xref logic is copied from opencloning-linkml (migrations/transformations/v0_4_9_to_v2_0_0.py), so that
# this migration does not depend on code that may change.
def _report_db_xref(report: dict) -> str | None:
    if report.get('database') == 'swissprot' and report.get('sseqid'):
        return f'UniProtKB/Swiss-Prot:{report["sseqid"]}'
    if report.get('database') == 'Rfam':
        match = re.search(r'\bRF\d{5}\b', report.get('Description') or '')
        if match:
            return f'RFAM:{match.group()}'
    return None


def _is_report_feature(feature, report: dict, sequence_length: int) -> bool:
    start, end = report['start_location'], report['end_location']
    ranges = {(start, end)} if start < end else {(start, sequence_length), (0, end)}
    labels = {report['Feature'], f'{report["Feature"]} (fragment)'}
    return (
        {(int(part.start), int(part.end)) for part in feature.location.parts} == ranges
        and feature.location.strand == report['strand']
        and feature.qualifiers.get('database') == [report['database']]
        and any(label in labels for label in feature.qualifiers.get('label', []))
    )


def _add_db_xrefs(genbank: str, reports: list[dict]) -> str:
    """Add the db_xref of each pLannotate hit to its feature. Returns the input if nothing is added."""
    db_xrefs = [(report, db_xref) for report in reports if (db_xref := _report_db_xref(report))]
    if not db_xrefs:
        return genbank
    from Bio import BiopythonWarning, SeqIO

    try:
        record = SeqIO.read(StringIO(genbank), 'genbank')
    except ValueError:
        return genbank
    added = False
    for report, db_xref in db_xrefs:
        feature = next((f for f in record.features if _is_report_feature(f, report, len(record))), None)
        if feature is not None and db_xref not in feature.qualifiers.get('db_xref', []):
            feature.qualifiers.setdefault('db_xref', []).append(db_xref)
            added = True
    if not added:
        return genbank
    output = StringIO()
    with warnings.catch_warnings():
        warnings.filterwarnings('ignore', message='Increasing length of locus line', category=BiopythonWarning)
        SeqIO.write(record, output, 'genbank')
    return output.getvalue()


def _splice_annotation_source(conn, source_id: int) -> None:
    # The output of a source has the same id as the source
    annotated_id = source_id
    # Read the input here (not before the loop): splicing an earlier annotation of a chain changes it
    input_id = conn.execute(
        text('SELECT input_entity_id FROM source_input WHERE source_id = :id ORDER BY position LIMIT 1'),
        {'id': source_id},
    ).scalar_one()
    extra_fields = (
        conn.execute(text('SELECT extra_fields FROM source WHERE id = :id'), {'id': source_id}).scalar_one() or {}
    )
    # Sources always output a sequence (not a template sequence): source.id references sequence.id
    file_content = conn.execute(
        text('SELECT file_content FROM sequence WHERE id = :id'), {'id': annotated_id}
    ).scalar_one()
    file_content = _add_db_xrefs(file_content, extra_fields.get('annotation_report') or [])
    conn.execute(
        text('UPDATE sequence SET file_content = :file_content WHERE id = :id'),
        {'file_content': file_content, 'id': input_id},
    )

    ids = {'annotated_id': annotated_id, 'input_id': input_id}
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
