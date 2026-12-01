from fastapi import HTTPException, Query

from ..get_router import get_router
from opencloning_linkml.datamodel import TextFileSequence
from ..dna_functions import (
    read_dsrecord_from_json,
    annotate_with_plannotate as _annotate_with_plannotate,
    add_plannotate_db_xrefs,
    format_sequence_genbank,
)
from pydna.gateway import find_gateway_sites
from ..app_settings import settings

router = get_router()


@router.post('/annotation/get_gateway_sites', response_model=dict[str, list[str]])
def get_gateway_sites(
    sequence: TextFileSequence, greedy: bool = Query(False, description='Whether to use the greedy algorithm.')
) -> dict[str, list[str]]:
    """
    Get a dictionary with the names of the gateway sites present in the sequence and their locations as strings.
    """
    dseqr = read_dsrecord_from_json(sequence)
    sites_dict = find_gateway_sites(dseqr, greedy)
    for site in sites_dict:
        sites_dict[site] = [str(loc) for loc in sites_dict[site]]
    return sites_dict


if settings.PLANNOTATE_URL is not None:

    @router.post(
        '/annotate/plannotate',
        summary='Annotate a sequence with Plannotate',
        response_model=TextFileSequence,
    )
    async def annotate_with_plannotate(sequence: TextFileSequence):
        """
        Annotate the features of a sequence with pLannotate. Returns the same sequence (same id, bases,
        overhangs and name) with the features found by pLannotate, which replace its features. The ids of
        swissprot and Rfam hits are added to their features as db_xref.
        """
        input_seqr = read_dsrecord_from_json(sequence)
        seqr, report, version = await _annotate_with_plannotate(
            sequence.file_content,
            f'{sequence.id}.gb',
            settings.PLANNOTATE_URL + 'annotate',
            settings.PLANNOTATE_TIMEOUT,
        )
        if str(seqr.seq).upper() != str(input_seqr.seq).upper():
            raise HTTPException(500, 'pLannotate returned a different sequence')

        # pLannotate does not write the ids of the hits in the features
        add_plannotate_db_xrefs(seqr, report)
        input_seqr.features = seqr.features
        comment = f'Annotated with pLannotate v{version}'
        previous_comment = input_seqr.annotations.get('comment')
        input_seqr.annotations['comment'] = f'{previous_comment}\n{comment}' if previous_comment else comment

        annotated_sequence = format_sequence_genbank(input_seqr)
        annotated_sequence.id = sequence.id
        return annotated_sequence
