import asyncio
import copy
from dataclasses import dataclass
from fastapi import HTTPException
from urllib.parse import quote
import math
from Bio.Restriction.Restriction import RestrictionBatch
from Bio.Seq import Seq, reverse_complement
from Bio.SeqFeature import SeqFeature, SimpleLocation
from Bio.SeqUtils import gc_fraction
from Bio.SeqUtils import MeltingTemp as _melting_temp
from pydna.dseqrecord import Dseqrecord
from pydna.dseq import Dseq
from pydna.primer import Primer as PydnaPrimer
from pydna.assembly2 import primer_template_overlap
from pydna.utils import shift_location
from opencloning_linkml.datamodel import (
    TextFileSequence,
    SequenceFileFormat,
)
from pydna.opencloning_models import (
    AddgeneIdSource,
    OpenDNACollectionsSource,
    SEVASource,
    SnapGenePlasmidSource,
    WekWikGeneIdSource,
    BenchlingUrlSource,
    IGEMSource,
    EuroscarfSource,
)

from bs4 import BeautifulSoup
from pydna.common_sub_strings import common_sub_strings
from Bio.SeqIO import parse as seqio_parse
from pydna.parsers import parse as pydna_parse
import io

from opencloning.catalogs import iGEM2024_catalog, openDNA_collections_catalog, seva_catalog, snapgene_catalog
from .primer3_functions import PrimerDesignSettings, primer3_calc_tm
from . import addgene_api
from .http_client import get_http_client
from .ncbi_requests import get_genbank_sequence
from typing import Callable


def format_sequence_genbank(seq: Dseqrecord, seq_name: str = None) -> TextFileSequence:

    if seq_name is not None:
        # GenBank LOCUS names cannot contain whitespace, BioPython would raise a ValueError
        if seq_name == '' or any(c.isspace() for c in seq_name):
            raise HTTPException(
                422, f'Invalid sequence name "{seq_name}": it must be non-empty and contain no spaces.'
            )
        seq.name = seq_name
    elif seq.name.lower() == 'exported':
        correct_name(seq)

    return TextFileSequence(
        id=int(seq.id) if seq.id is not None and str(seq.id).isdigit() else 0,
        file_content=seq.format('genbank'),
        sequence_file_format=SequenceFileFormat('genbank'),
        overhang_crick_3prime=seq.seq.ovhg,
        overhang_watson_3prime=seq.seq.watson_ovhg,
    )


def read_dsrecord_from_json(seq: TextFileSequence) -> Dseqrecord:
    with io.StringIO(seq.file_content) as handle:
        try:
            out_dseq_record: Dseqrecord = custom_file_parser(handle, 'genbank')[0]
        except ValueError as e:
            raise HTTPException(
                422, f'The file for sequence with id {seq.id} is not in a valid genbank format: {e}'
            ) from e
    if seq.overhang_watson_3prime != 0 or seq.overhang_crick_3prime != 0:
        out_dseq_record.seq = Dseq.from_full_sequence_and_overhangs(
            str(out_dseq_record.seq), seq.overhang_crick_3prime, seq.overhang_watson_3prime
        )
    # We set the id to the integer converted to integer (this is only
    # useful for assemblies)
    out_dseq_record.id = str(seq.id)
    return out_dseq_record


def get_invalid_enzyme_names(enzyme_names_list: list[str | None]) -> list[str]:
    rest_batch = RestrictionBatch()
    invalid_names = list()
    for name in enzyme_names_list:
        # Empty enzyme names are the natural edges of the molecule
        if name is not None:
            try:
                rest_batch.format(name)
            except ValueError:
                invalid_names.append(name)
    return invalid_names


async def get_sequences_from_file_url(
    url: str,
    format: SequenceFileFormat = SequenceFileFormat('genbank'),
    params: dict | None = None,
    headers: dict | None = None,
    get_function: None | Callable = None,
) -> list[Dseqrecord]:

    if get_function is None:
        async with get_http_client() as client:
            resp = await client.get(url, params=params, headers=headers)
    else:
        resp = await get_function(url, params=params, headers=headers)

    if math.floor(resp.status_code / 100) == 5:
        raise HTTPException(503, 'the external server (not OpenCloning) returned an error')
    elif math.floor(resp.status_code / 100) != 2:
        raise HTTPException(404, 'file requested from url not found')
    try:
        # Parsing is CPU-bound, so it runs in a thread to avoid blocking the event loop
        if format == SequenceFileFormat('snapgene'):
            return await asyncio.to_thread(custom_file_parser, io.BytesIO(resp.content), format)
        else:
            return await asyncio.to_thread(custom_file_parser, io.StringIO(resp.text), format)
    except ValueError as e:
        raise HTTPException(400, f'{e}') from e


async def request_from_snapgene(plasmid_set: dict, plasmid_name: str) -> Dseqrecord:
    if plasmid_set not in snapgene_catalog:
        raise HTTPException(404, 'invalid plasmid set')
    if plasmid_name not in snapgene_catalog[plasmid_set]:
        raise HTTPException(404, f'{plasmid_name} is not part of {plasmid_set}')
    url = f'https://www.snapgene.com/local/fetch.php?set={plasmid_set}&plasmid={plasmid_name}'
    seqs = await get_sequences_from_file_url(url, SequenceFileFormat('snapgene'))
    seq = seqs[0]
    seq.name = plasmid_name
    seq.source = SnapGenePlasmidSource(repository_id=f'{plasmid_set}/{plasmid_name}')
    return seq


async def request_from_addgene(repository_id: str) -> Dseqrecord:
    plasmid = await addgene_api.get_plasmid_with_sequences(repository_id)

    # Prefer the depositor full sequence, then the addgene full sequence
    for addgene_sequence_type, key in [
        ('depositor-full', 'public_user_full_sequences'),
        ('addgene-full', 'public_addgene_full_sequences'),
    ]:
        if plasmid['sequences'][key]:
            sequence_id = plasmid['sequences'][key][0]['sequence_id']
            break
    else:
        raise HTTPException(
            404,
            f'The requested plasmid does not have full sequences, see https://www.addgene.org/{repository_id}/sequences/',
        )

    genbank_text = await addgene_api.download_genbank(sequence_id)

    dseqr = (await asyncio.to_thread(custom_file_parser, io.StringIO(genbank_text), SequenceFileFormat('genbank')))[0]
    dseqr.name = plasmid['name'].replace(' ', '_')

    dseqr.source = AddgeneIdSource(
        repository_id=repository_id,
        sequence_file_url=addgene_api.genbank_api_url(sequence_id),
        addgene_sequence_type=addgene_sequence_type,
    )
    return dseqr


# WekWikGene's firewall blocks (403) requests with the default python-httpx User-Agent
WEKWIKGENE_HEADERS = {'User-Agent': 'OpenCloning (+https://opencloning.org)'}


async def request_from_wekwikgene(repository_id: str) -> Dseqrecord:
    url = f'https://wekwikgene.wllsb.edu.cn/plasmids/{repository_id}'
    async with get_http_client() as client:
        resp = await client.get(url, headers=WEKWIKGENE_HEADERS)
    if resp.status_code == 404:
        raise HTTPException(404, 'invalid wekwikgene id')
    soup = BeautifulSoup(resp.content, 'html.parser')
    # Get the sequence file URL from the page
    sequence_file_url = soup.find('a', text=lambda x: x and 'Download Sequence' in x).get('href')
    sequence_name = soup.find('h1', class_='plasmid__info__name').text.replace(' ', '_')
    seq = (await get_sequences_from_file_url(sequence_file_url, 'snapgene', headers=WEKWIKGENE_HEADERS))[0]
    seq.name = sequence_name
    seq.source = WekWikGeneIdSource(repository_id=repository_id, sequence_file_url=sequence_file_url)
    return seq


async def get_seva_plasmid(repository_id: str) -> Dseqrecord:
    if repository_id not in seva_catalog:
        raise HTTPException(404, 'invalid SEVA id')
    link = seva_catalog[repository_id]
    if 'http' not in link:
        seq = await get_genbank_sequence(link)
    else:
        seqs = await get_sequences_from_file_url(link)
        seq = seqs[0]

    if not seq.circular:
        seq = seq.looped()
    seq.name = repository_id
    sequence_file_url = link if 'http' in link else f'https://www.ncbi.nlm.nih.gov/nuccore/{link}'
    seq.source = SEVASource(repository_id=repository_id, sequence_file_url=sequence_file_url)
    return seq


async def get_sequence_from_benchling_url(url: str) -> Dseqrecord:
    dseqs = await get_sequences_from_file_url(url)
    dseq = dseqs[0]
    dseq.source = BenchlingUrlSource(repository_id=url)
    return dseq


def correct_name(dseq: Dseqrecord):
    # Can set the name from keyword if locus is set to Exported
    if dseq.name.lower() == 'exported' and dseq.locus.lower() == 'exported' and 'keywords' in dseq.annotations:
        dseq.name = dseq.annotations['keywords'][0].replace(' ', '_')


def oligonucleotide_hybridization_overhangs(
    fwd_oligo_seq: str, rvs_oligo_seq: str, minimal_annealing: int
) -> list[int]:
    """
    Returns possible overhangs between two oligos, and returns an error if mismatches are found.

    see https://github.com/OpenCloning/OpenCloning_backend/issues/302 for notation

    """
    matches = common_sub_strings(fwd_oligo_seq.lower(), reverse_complement(rvs_oligo_seq.lower()), minimal_annealing)

    for pos_fwd, pos_rvs, length in matches:

        if (pos_fwd != 0 and pos_rvs != 0) or (
            pos_fwd + length < len(fwd_oligo_seq) and pos_rvs + length < len(rvs_oligo_seq)
        ):
            raise ValueError('The oligonucleotides can anneal with mismatches')

    # Return possible overhangs
    return [pos_rvs - pos_fwd for pos_fwd, pos_rvs, length in matches]


def parse(file_streamer: io.BytesIO | io.StringIO, sequence_file_format: SequenceFileFormat) -> list[Dseqrecord]:
    if sequence_file_format == SequenceFileFormat('genbank'):
        return pydna_parse(file_streamer.read(), is_path=False)
    else:
        return seqio_parse(file_streamer, sequence_file_format)


def custom_file_parser(
    file_streamer: io.BytesIO | io.StringIO, sequence_file_format: SequenceFileFormat, circularize: bool = False
) -> list[Dseqrecord]:
    """
    Parse a file with SeqIO.parse (specifying the format and using the topology annotation to determine circularity).

    If the format is genbank and the parsing of the LOCUS line fails, fallback to custom regex-based parsing.
    """

    out = list()

    with file_streamer as handle:

        for parsed_seq in parse(handle, sequence_file_format):
            circularize = circularize or (
                'topology' in parsed_seq.annotations.keys() and parsed_seq.annotations['topology'] == 'circular'
            )
            out.append(Dseqrecord(parsed_seq, circular=circularize))

    if len(out) == 0:
        raise ValueError('No sequences found in file')
    return out


async def get_sequence_from_euroscarf_url(plasmid_id: str) -> Dseqrecord:
    url = f'http://www.euroscarf.de/plasmid_details.php?accno={plasmid_id}'
    async with get_http_client() as client:
        resp = await client.get(url)

    # Use beautifulsoup to parse the html
    soup = BeautifulSoup(resp.text, 'html.parser')
    # Identify if it's an error (seems to be a php error log without a body tag)
    body_tag = soup.find('body')
    if body_tag is None:
        if 'Call to a member function getName()' in resp.text:
            raise HTTPException(404, 'invalid euroscarf id')
        else:
            msg = f'Could not retrieve plasmid details, double-check the euroscarf site: {url}'
            raise HTTPException(503, msg)
    # Get the download link
    subpath = soup.find('a', href=lambda x: x and x.startswith('files/dna'))
    if subpath is None:
        msg = f'Could not retrieve plasmid details, double-check the euroscarf site: {url}'
        raise HTTPException(503, msg)
    genbank_url = f'http://www.euroscarf.de/{subpath.get("href")}'
    seq = (await get_sequences_from_file_url(genbank_url))[0]
    # Sometimes the files do not contain correct topology information, so we loop them
    if not seq.circular:
        seq = seq.looped()
    seq.source = EuroscarfSource(repository_id=plasmid_id)
    return seq


def _as_matching_string(seq) -> str:
    """Uppercase DNA string with U replaced by T, the form used to compare primers and templates."""
    return str(seq).upper().replace('U', 'T')


# How many matched bases a mismatch has to be paid for by to be worth crossing. Without it
# the walk spends its budget on the first opportunity, and a 5' tail that does not anneal
# is pulled into the footprint by the bases that match it by chance.
MISMATCH_PENALTY = 4


def _extend_binding_site(
    template_seq: str, aligned_primer: str, anchor: int, allowed_mismatches: int
) -> tuple[int, int]:
    """Extend a binding site from the 3' end of the primer towards its 5' end.

    `aligned_primer` is the primer written 5'->3' along the watson strand of the template
    (i.e. reverse complemented for a primer that binds the crick strand), and `anchor` is
    the position in `template_seq` of the base that pairs with the 3' end of the primer.
    Both are given in the direction in which the primer is read, so the walk is always
    towards increasing indices.

    A mismatch on the 3' terminal base rejects the site, whatever the mismatch budget:
    a polymerase does not extend from an unpaired 3' end, so such a site does not prime.

    Returns `(length, mismatches)` of the run that scores highest, a match being worth one
    base and a mismatch costing `MISMATCH_PENALTY`. This is not the longest run within the
    budget: crossing a mismatch has to pay for itself in the bases that follow it, so the
    walk stops where the primer stops annealing instead of reaching into a 5' tail.
    """
    best_length = best_mismatches = best_score = 0
    length = mismatches = score = 0
    while length < len(aligned_primer) and anchor + length < len(template_seq):
        if template_seq[anchor + length] != aligned_primer[length]:
            if length == 0:
                return 0, 0
            if mismatches == allowed_mismatches:
                break
            mismatches += 1
            score -= MISMATCH_PENALTY
        else:
            score += 1
            # The score only grows on a match, so the footprint never ends on a mismatch,
            # and a tie is resolved towards the shorter run, i.e. towards fewer mismatches
            if score > best_score:
                best_score, best_length, best_mismatches = score, length + 1, mismatches
        length += 1
    return best_length, best_mismatches


def find_primer_binding_sites(
    template: Dseqrecord, primer: PydnaPrimer, minimal_annealing: int, allowed_mismatches: int
) -> list[tuple[int, int, int, int]]:
    """Find all the sites where a primer anneals to a template.

    Returns a sorted list of `(start, end, strand, mismatches)`, where the coordinates are
    0-based half-open and the strand is 1 for the watson strand and -1 for the crick strand.
    Matches are anchored on the 3' end of the primer and extended towards its 5' end for as
    long as they match, so a primer with a 5' tail (e.g. a restriction site) is only
    annotated over the part that anneals.

    For circular templates, a site that spans the origin has `end` greater than the length
    of the template.
    """
    template_seq = _as_matching_string(template.seq)
    # A site is never longer than the template (on a circular one, it would pair with the same
    # bases twice), so only that much of the 3' end of the primer can anneal
    primer_seq = _as_matching_string(primer.seq)[-len(template_seq) :]
    # A site can span the origin of a circular template, so the sequence is repeated,
    # in the same way pydna does it to find the candidate sites
    search_space = template_seq * 2 if template.circular else template_seq

    # `primer_template_overlap` locates the candidate sites, but the match it returns is
    # trimmed at the first mismatch, so the footprint and the mismatch count are recomputed
    # here. What is kept from it is the position of the 3' end of the primer, which is the
    # right edge of a forward match and the left edge of a reverse match.
    candidates = set()
    for _, start, length in primer_template_overlap(
        primer, template, limit=minimal_annealing, mismatches=allowed_mismatches
    ):
        three_prime_end = start + length
        # With mismatches the match can be only a few bases past the origin, while the rest of the
        # primer anneals before it: in the repeated sequence, that is right before the second copy.
        # An anchor already in the second copy has room before it
        if template.circular and three_prime_end < len(primer_seq):
            three_prime_end += len(template_seq)
        candidates.add((three_prime_end, 1))
    for start, _, _ in primer_template_overlap(
        template, primer.reverse_complement(), limit=minimal_annealing, mismatches=allowed_mismatches
    ):
        candidates.add((start, -1))

    sites = set()
    for three_prime_end, strand in candidates:
        if strand == 1:
            # The primer is read right to left along the watson strand, so both the template
            # and the primer are reversed to walk in a single direction. The walk never goes
            # further than the length of the primer
            window = search_space[max(0, three_prime_end - len(primer_seq)) : three_prime_end]
            length, mismatches = _extend_binding_site(window[::-1], primer_seq[::-1], 0, allowed_mismatches)
            start, end = three_prime_end - length, three_prime_end
        else:
            length, mismatches = _extend_binding_site(
                search_space, reverse_complement(primer_seq), three_prime_end, allowed_mismatches
            )
            start, end = three_prime_end, three_prime_end + length

        # A candidate whose perfect seed was shorter than requested can fall below the
        # minimal annealing length once the mismatches are accounted for. Mismatched bases
        # do not anneal, so they do not count towards it
        if length - mismatches < minimal_annealing:
            continue
        # For circular templates a site can be found in the second copy of the sequence: it is
        # moved to the first one, where the set merges it with the same site if found there too
        if start >= len(template_seq):
            start, end = start - len(template_seq), end - len(template_seq)
        sites.add((start, end, strand, mismatches))

    return sorted(sites)


def _mismatch_tm_delta(primer_part: str, template_part: str, settings: PrimerDesignSettings) -> float | None:
    """How much the mismatches of a binding site lower its melting temperature.

    `primer_part` is the bound stretch of the primer and `template_part` the stretch of the
    template it pairs with, both read 5'->3' along the primer.

    primer3 has no parameters for mismatched pairs, so the destabilisation is taken from
    Biopython, as the difference between the duplex the primer actually forms and the one it
    would form against its perfect complement. Both terms use the same tables and the same
    salt, so the offset between the two implementations cancels and a stretch that matches
    over its whole length gets exactly zero.

    Returns `None` where the nearest-neighbour model has no parameters for the mismatches,
    which is the case for two adjacent ones. The parameters were measured for a single
    internal mismatch, so several of them in one duplex are an extrapolation, and the
    result is good for ranking sites rather than as a measured temperature.
    """
    kwargs = dict(
        nn_table=_melting_temp.DNA_NN3,
        imm_table=_melting_temp.DNA_IMM1,
        # A footprint pairs at both of its ends (`find_primer_binding_sites` rejects a
        # mismatch on the 3' terminal base and never extends past the last match) and is as
        # long as the stretch of template it is compared against, so neither the terminal
        # mismatch nor the dangling end parameters can apply as things stand. They are kept
        # so that this stays correct if those rules ever change
        tmm_table=_melting_temp.DNA_TMM1,
        de_table=_melting_temp.DNA_DE1,
        Na=settings.primer_salt_monovalent,
        K=0,
        Tris=0,
        Mg=settings.primer_salt_divalent,
        # The primer is in large excess over the template, and 0.8 mM is what primer3 assumes
        # for the dNTPs, which the settings do not expose
        dnac1=settings.primer_dna_conc / 2,
        dnac2=0,
        dNTPs=0.8,
        saltcorr=5,
    )
    try:
        bound = _melting_temp.Tm_NN(primer_part, c_seq=str(Seq(template_part).complement()), **kwargs)
        perfect = _melting_temp.Tm_NN(primer_part, c_seq=str(Seq(primer_part).complement()), **kwargs)
    except (ValueError, KeyError):
        return None
    return bound - perfect


# The qualifier of the primer_bind features added by annotate_primer_binding_sites, which holds the
# properties of the site, e.g. "mismatches:0; tm:62.0; primer_tm:62.0; gc_content:45.8". The space after
# the separator is where GenBank wraps the value, otherwise it would be wrapped within a key or a number,
# and the space that readers put back where they join the lines would end up there.
PRIMER_MAPPING_QUALIFIER = 'opencloning_primer_mapping'


@dataclass(frozen=True)
class PrimerBindingSite:
    """A site where a primer anneals to a template, with the properties of the bound duplex."""

    start: int
    end: int
    strand: int
    mismatches: int
    # Of the stretch that is actually bound, which is shorter than the primer wherever it
    # does not anneal over its entire length. `None` where the mismatches of the site are
    # outside what the nearest-neighbour model has parameters for
    melting_temperature: float | None
    primer_melting_temperature: float
    gc_content: float

    def mapping_qualifier(self) -> str:
        """The value of the PRIMER_MAPPING_QUALIFIER of its feature. A melting temperature that cannot be
        computed is left out."""
        values = [('mismatches', str(self.mismatches))]
        if self.melting_temperature is not None:
            values.append(('tm', f'{self.melting_temperature:.1f}'))
        values.append(('primer_tm', f'{self.primer_melting_temperature:.1f}'))
        values.append(('gc_content', f'{self.gc_content * 100:.1f}'))
        return '; '.join(f'{key}:{value}' for key, value in values)


def annotate_primer_binding_sites(
    template: Dseqrecord,
    primers: list[PydnaPrimer],
    minimal_annealing: int,
    allowed_mismatches: int,
    max_sites: int,
    settings: PrimerDesignSettings,
    minimal_tm: float | None = None,
) -> Dseqrecord:
    """Add a `primer_bind` feature for every site where any of the primers anneals to the template.

    The properties of each site are in the PRIMER_MAPPING_QUALIFIER of its feature, and the whole
    sequence of the primer in its /note (used by the sequence editor to show the bases that do not
    anneal). The features of a previous mapping (those with that qualifier) are replaced, the
    rest are kept.

    Every site has two melting temperatures: that of the stretch which is actually bound, and that
    of the whole primer. `minimal_tm` filters on the former, since that is the one that says whether
    the site primes. A site whose melting temperature cannot be computed is never filtered out, as
    there is nothing to decide on.
    """
    output = copy.deepcopy(template)
    # A site of a circular template can run past its end, hence the doubled sequence
    doubled_template_seq = _as_matching_string(template.seq) * 2
    features = list()
    # Sites left out by minimal_tm count as well, since they cost the same to compute
    number_of_sites = 0
    # The same duplex is often formed more than once (e.g. a primer with two binding sites),
    # and the melting temperature calls are by far the most expensive part. Two sites of the
    # same primer can pair with different template bases, so the template is part of the key
    melting_temperature_cache = dict()

    def melting_temperature(seq: str, paired_with: str | None = None) -> float | None:
        """Melting temperature of `seq` bound to `paired_with`, or to its complement if given none."""
        key = (seq, paired_with)
        if key not in melting_temperature_cache:
            tm = primer3_calc_tm(seq, settings)
            if paired_with is not None and paired_with != seq:
                delta = _mismatch_tm_delta(seq, paired_with, settings)
                tm = None if delta is None else tm + delta
            melting_temperature_cache[key] = tm
        return melting_temperature_cache[key]

    for primer in primers:
        primer_seq = _as_matching_string(primer.seq)
        primer_tm = melting_temperature(primer_seq)
        sites = find_primer_binding_sites(template, primer, minimal_annealing, allowed_mismatches)
        # Checked before computing the melting temperatures, which are the expensive part
        number_of_sites += len(sites)
        if number_of_sites > max_sites:
            raise HTTPException(
                400,
                f'Too many binding sites found (more than {max_sites}). '
                'Try increasing the minimal annealing length or removing short primers.',
            )
        for start, end, strand, mismatches in sites:
            # The match is anchored on the 3' end, so that is the part of the primer that pairs
            bound_seq = primer_seq[-(end - start) :]
            # The bases of the template the primer pairs with, read 5'->3' along the primer
            template_part = doubled_template_seq[start:end]
            if strand == -1:
                template_part = reverse_complement(template_part)
            tm = melting_temperature(bound_seq, template_part)
            if minimal_tm is not None and tm is not None and tm < minimal_tm:
                continue
            # gc_fraction is only counting characters, so unlike the primer3 calls it is
            # not worth caching
            site = PrimerBindingSite(start, end, strand, mismatches, tm, primer_tm, gc_fraction(bound_seq))
            # shift_location turns a site that spans the origin into a join() location,
            # which add_feature would not do correctly
            location = shift_location(SimpleLocation(site.start, site.end, site.strand), 0, len(template))
            features.append(
                SeqFeature(
                    location,
                    type='primer_bind',
                    qualifiers={
                        'label': [primer.name],
                        'note': [f'sequence: {primer.seq}'],
                        PRIMER_MAPPING_QUALIFIER: [site.mapping_qualifier()],
                    },
                )
            )

    output.features = [f for f in output.features if PRIMER_MAPPING_QUALIFIER not in f.qualifiers] + features
    return output


async def annotate_with_plannotate(file_content: str, file_name: str, url: str, timeout: int = 20) -> Dseqrecord:
    """
    Annotate a sequence with the pLannotate API (pLannotate 2 or newer, manulera/plannotate-api-v2), which
    returns the annotated GenBank file. Returns the annotated sequence: its COMMENT says the version of
    pLannotate, and the ids of swissprot and Rfam hits are in its /db_xref.
    """
    async with get_http_client(timeout) as client:
        response = await client.post(url, files={'file': (file_name, file_content, 'text/plain')})
    if response.status_code != 200:
        detail = response.json().get('detail', 'plannotate server error')
        raise HTTPException(response.status_code, detail)
    if response.headers.get('content-type', '').startswith('application/json'):
        # pLannotate 1 (manulera/plannotate-api) returns json with the GenBank file, a report and its version
        version = response.json().get('version', 'unknown')
        raise HTTPException(
            502,
            f'The pLannotate server runs version {version}, but OpenCloning needs 2.0 or newer. '
            'Update it to manulera/plannotate-api-v2.',
        )
    return (await asyncio.to_thread(custom_file_parser, io.StringIO(response.text), 'genbank'))[0]


async def get_sequence_from_openDNA_collections(collection_name: str, plasmid_id: str) -> Dseqrecord:
    if collection_name not in openDNA_collections_catalog:
        raise HTTPException(404, 'invalid openDNA collections collection')
    plasmid = next((item for item in openDNA_collections_catalog[collection_name] if item['id'] == plasmid_id), None)
    if plasmid is None:
        raise HTTPException(404, f'plasmid {plasmid_id} not found in {collection_name}')

    path = quote(plasmid['path'])
    url = f'https://assets.opencloning.org/open-dna-collections/{path}'
    seqs = await get_sequences_from_file_url(url)
    seq = seqs[0]
    seq.name = plasmid['name'] if plasmid['name'] is not None else plasmid_id
    seq.source = OpenDNACollectionsSource(repository_id=f'{collection_name}/{plasmid_id}', sequence_file_url=url)
    return seq


async def get_sequence_from_iGEM2024(part: str, backbone: str) -> Dseqrecord:
    all_plasmids = [item for collection in iGEM2024_catalog.values() for item in collection]
    plasmid = next((item for item in all_plasmids if item['part'] == part and item['backbone'] == backbone), None)
    if plasmid is None:
        raise HTTPException(404, f'plasmid {part}-{backbone} not found in iGEM 2024')
    url = f'https://assets.opencloning.org/annotated-igem-distribution/results/plasmids/{plasmid["id"]}.gb'
    seqs = await get_sequences_from_file_url(url)
    seq = seqs[0]
    seq.name = f'{part}-{backbone}'
    seq.source = IGEMSource(repository_id=f'{part}-{backbone}', sequence_file_url=url)
    return seq
