from typing import Annotated

from fastapi import Body, HTTPException, Query
from pydantic import Field

from ..get_router import get_router
from opencloning_linkml.datamodel import TextFileSequence, Primer as PrimerModel
from ..dna_functions import (
    read_dsrecord_from_json,
    annotate_with_plannotate as _annotate_with_plannotate,
    annotate_primer_binding_sites as _annotate_primer_binding_sites,
    format_sequence_genbank,
)
from ..primer3_functions import PrimerDesignSettings
from ..temp_functions import primer_model_to_pydna_primer
from pydna.gateway import find_gateway_sites
from Bio.SeqFeature import SeqFeature
from ..app_settings import settings

router = get_router()

# Guard against a very short primer producing thousands of features on a large sequence
MAX_PRIMER_BINDING_SITES = 500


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


def _feature_key(feature: SeqFeature) -> tuple:
    return (feature.type, str(feature.location))


def merge_features(features: list[SeqFeature], new_features: list[SeqFeature]) -> list[SeqFeature]:
    """The features followed by the new features, without the new ones that have the same type and location
    as an existing one (their qualifiers are not compared)."""
    keys = {_feature_key(f) for f in features}
    return list(features) + [f for f in new_features if _feature_key(f) not in keys]


@router.post(
    '/annotate/primer_binding_sites',
    summary='Annotate the binding sites of a set of primers in a sequence',
    response_model=TextFileSequence,
)
def annotate_primer_binding_sites(
    sequence: TextFileSequence,
    primers: Annotated[list[PrimerModel], Field(min_length=1)],
    primer_settings: PrimerDesignSettings = Body(
        description='Settings used to compute the melting temperatures.',
        default_factory=PrimerDesignSettings,
        alias='settings',
    ),
    minimal_annealing: int = Query(
        14,
        description='The minimal amount of bases that must match between the primer and the sequence, excluding mismatches.',
        ge=1,
    ),
    allowed_mismatches: int = Query(0, description='The number of mismatches allowed', ge=0),
    minimal_tm: float | None = Query(
        None,
        description='If set, binding sites whose melting temperature is below this value (in Celsius) are left out.',
    ),
):
    """
    Map primers onto a sequence. Returns the same sequence (same id, bases, overhangs and name) with a
    `primer_bind` feature for every site where any of the primers anneals. The features of a previous
    mapping are replaced, the other features are kept.

    Each feature has the name of the primer in /label, its whole sequence in /note ("sequence: ...") and
    the properties of the site in /opencloning_primer_mapping, e.g. "mismatches:0; tm:62.0; primer_tm:62.0; gc_content:45.8":
    the number of mismatches, the melting temperature of the stretch that is bound (left out if it cannot be
    computed) and that of the whole primer, which differ where the primer does not anneal over its entire
    length, and the GC content of the bound stretch (%).
    """
    input_seqr = read_dsrecord_from_json(sequence)
    pydna_primers = [primer_model_to_pydna_primer(p) for p in primers]
    seqr = _annotate_primer_binding_sites(
        input_seqr,
        pydna_primers,
        minimal_annealing,
        allowed_mismatches,
        MAX_PRIMER_BINDING_SITES,
        primer_settings,
        minimal_tm,
    )
    annotated_sequence = format_sequence_genbank(seqr)
    annotated_sequence.id = sequence.id
    return annotated_sequence


if settings.PLANNOTATE_URL is not None:

    @router.post(
        '/annotate/plannotate',
        summary='Annotate a sequence with Plannotate',
        response_model=TextFileSequence,
    )
    async def annotate_with_plannotate(
        sequence: TextFileSequence,
        keep_features: bool = Query(
            False,
            description='Add the features found by pLannotate to those of the sequence, instead of replacing them.',
        ),
    ):
        """
        Annotate the features of a sequence with pLannotate. Returns the same sequence (same id, bases,
        overhangs and name) with the features found by pLannotate (2.0 or newer), which replace its features
        (or are added to them with keep_features, skipping those with the same type and location as an existing one). Swiss-Prot and Rfam hits have their
        ids as /db_xref.
        """
        input_seqr = read_dsrecord_from_json(sequence)
        seqr = await _annotate_with_plannotate(
            sequence.file_content,
            f'{sequence.id}.gb',
            settings.PLANNOTATE_URL + 'annotate',
            settings.PLANNOTATE_TIMEOUT,
        )
        if str(seqr.seq).upper() != str(input_seqr.seq).upper():
            raise HTTPException(500, 'pLannotate returned a different sequence')

        # Keep the bases, name, overhangs... of the input: take only the features and the comment of pLannotate
        if keep_features:
            input_seqr.features = merge_features(input_seqr.features, seqr.features)
        else:
            input_seqr.features = seqr.features
        previous_comment = input_seqr.annotations.get('comment')
        plannotate_comment = seqr.annotations.get('comment')
        if previous_comment and plannotate_comment and plannotate_comment in previous_comment:
            # Annotated again with the same version: do not repeat the comment
            plannotate_comment = None
        comments = [previous_comment, plannotate_comment]
        input_seqr.annotations['comment'] = '\n'.join(c for c in comments if c)

        annotated_sequence = format_sequence_genbank(input_seqr)
        annotated_sequence.id = sequence.id
        return annotated_sequence
