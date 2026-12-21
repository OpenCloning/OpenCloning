import asyncio
import io
import os
import re
import zipfile

from fastapi import File, Form, HTTPException, Response, UploadFile
from fastapi.responses import FileResponse

from ...app_settings import settings
from ...endpoints.endpoint_utils import read_upload_with_limit
from ...get_router import get_router
from .gsb_build import (
    MIN_ORF_AA,
    GSBError,
    build_all,
    read_gsb_output,
    strategy_filename,
    strategy_json,
    summary_csv,
    warning_messages,
)

router = get_router()


def read_text(upload: UploadFile) -> str:
    content = read_upload_with_limit(upload, settings.MAX_SEQUENCE_FILE_SIZE_MB)
    try:
        return content.decode('utf-8-sig')
    except UnicodeDecodeError:
        raise GSBError(f'{upload.filename} is not a text file')


# The x-warning header is not meant for many messages: the rest are in the summary.csv of the zip
MAX_HEADER_WARNINGS = 20


def warning_header(messages: list[str]) -> str:
    """The messages as a value for the x-warning header, in which they are separated by ';'.

    A header value can only have printable ASCII characters: the others are replaced, including the
    line breaks that a quoted assembly name of the overview file can have, which would otherwise make
    the server reject the response and the user get no zip at all. The whole text is in the
    summary.csv of the zip."""
    shown = [message.replace(';', ',') for message in messages[:MAX_HEADER_WARNINGS]]
    if len(messages) > MAX_HEADER_WARNINGS:
        shown.append(f'{len(messages) - MAX_HEADER_WARNINGS} more warnings, see summary.csv')
    value = ';'.join(shown).encode('ascii', 'replace').decode('ascii')
    return re.sub(r'[^\x20-\x7e]', ' ', value)


def build_zip(overview: str, oligopool: str, primers: str, min_orf_aa: int) -> tuple[bytes, list[str]]:
    """A zip with the strategy of each assembly that was built, and a summary.csv of all of them, and
    the warnings to give the user."""
    overview_rows, oligos, primers_by_assembly = read_gsb_output(overview, oligopool, primers)
    outcomes = list(build_all(overview_rows, oligos, primers_by_assembly, min_orf_aa))
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as archive:
        for outcome in outcomes:
            if outcome.built is not None:
                archive.writestr(strategy_filename(outcome.name), strategy_json(outcome.built))
        archive.writestr('summary.csv', summary_csv(outcomes))
    return buffer.getvalue(), warning_messages(outcomes)


@router.get('/batch_cloning/gsb')
def gsb_page():
    return FileResponse(os.path.join(os.path.dirname(__file__), 'index.html'))


@router.post(
    '/batch_cloning/gsb',
    response_class=Response,
    responses={
        200: {
            'content': {'application/zip': {}},
            'description': 'A zip with one cloning strategy per assembly',
            'headers': {
                'x-warning': {
                    'description': 'The assemblies that failed or differ from the overview file, and the '
                    'overhangs that are reverse complements of each other, separated by ";"',
                    'schema': {'type': 'string'},
                },
            },
        },
    },
)
async def gsb(
    overview: UploadFile = File(..., description='The GSB_Overview CSV file'),
    oligopool: UploadFile = File(..., description='The GSB_Oligopool CSV file'),
    primers: UploadFile = File(..., description='The GSB_Primers CSV file'),
    min_orf_aa: int = Form(MIN_ORF_AA, ge=1, description='Annotate the ORFs of at least this many amino acids'),
):
    """Build the cloning strategies of the assemblies designed by the Genetic Systems Builder (GSB).

    Each oligo of an assembly is amplified with the primers of the assembly, and the amplicons are
    assembled by Golden Gate into the sequence of the overview file. The ORFs (ATG to stop codon, either
    strand) of the product are annotated, leaving out the ones within another ORF.

    Returns a zip with one `<name>.json` cloning strategy per assembly that could be built, and a
    `summary.csv` that says, for every assembly, whether it was built and whether its product is the
    sequence in the overview file. An assembly that fails does not stop the others.
    """
    try:
        # Parsing and assembling are CPU-bound, so they run in a thread to avoid blocking the event loop
        content, warnings = await asyncio.to_thread(
            lambda: build_zip(read_text(overview), read_text(oligopool), read_text(primers), min_orf_aa)
        )
    except GSBError as e:
        raise HTTPException(400, str(e))
    headers = {'Content-Disposition': 'attachment; filename="gsb.zip"'}
    if warnings:
        headers['x-warning'] = warning_header(warnings)
    return Response(content, media_type='application/zip', headers=headers)
