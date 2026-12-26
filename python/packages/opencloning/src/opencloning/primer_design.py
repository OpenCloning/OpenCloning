from pydna.dseqrecord import Dseqrecord
from pydna.primer import Primer
from pydna.design import primer_design, assembly_fragments
from Bio.SeqFeature import SimpleLocation
from pydna.utils import locations_overlap, shift_location, location_boundaries
from pydna.amplicon import Amplicon
from Bio.Seq import reverse_complement
from Bio.Restriction.Restriction import RestrictionType
from Bio.Data.IUPACData import ambiguous_dna_values as _ambiguous_dna_values
from typing import Callable
from .primer3_functions import primer3_calc_tm, PrimerDesignSettings, primer3_design_primers

ambiguous_dna_values = _ambiguous_dna_values.copy()
# Remove acgt
for base in 'ACGT':
    del ambiguous_dna_values[base]


def default_tm_func(sequence: str) -> float:
    return primer3_calc_tm(sequence, PrimerDesignSettings())


def homologous_recombination_primers(
    pcr_seq: Dseqrecord,
    pcr_loc: SimpleLocation,
    hr_seq: Dseqrecord,
    hr_loc: SimpleLocation,
    homology_length: int,
    minimal_hybridization_length: int,
    insert_forward: bool,
    target_tm: float,
    spacers: list[str] | None = None,
    tm_func: Callable[[str], float] = default_tm_func,
    estimate_function: Callable[[str], float] | None = None,
) -> tuple[str, str]:

    fragment2amplify = pcr_loc.extract(pcr_seq)
    amplicon = primer_design(
        fragment2amplify,
        limit=minimal_hybridization_length,
        target_tm=target_tm,
        tm_func=tm_func,
        estimate_function=estimate_function,
    )

    if insert_forward:
        fwd_primer, rvs_primer = amplicon.primers()
    else:
        rvs_primer, fwd_primer = amplicon.primers()

    if fwd_primer is None or rvs_primer is None:
        raise ValueError('Primers could not be designed, try changing settings.')

    hr_loc_start, hr_loc_end = location_boundaries(hr_loc)
    fwd_homology_start = hr_loc_start - homology_length
    rvs_homology_end = hr_loc_end + homology_length

    if spacers is None:
        spacers = ['', '']

    if len(spacers) != 2:
        raise ValueError("The 'spacers' list must contain exactly two elements.")

    if not hr_seq.circular:
        if fwd_homology_start < 0:
            raise ValueError('Forward homology region is out of bounds.')
        if rvs_homology_end > len(hr_seq):
            raise ValueError('Reverse homology region is out of bounds.')

    # Convert to locations
    fwd_arm = shift_location(SimpleLocation(fwd_homology_start, hr_loc_start), 0, len(hr_seq))
    rvs_arm = shift_location(SimpleLocation(hr_loc_end, rvs_homology_end), 0, len(hr_seq))

    if locations_overlap(fwd_arm, rvs_arm, len(hr_seq)):
        raise ValueError('Homology arms overlap.')

    fwd_homology = fwd_arm.extract(hr_seq)
    rvs_homology = rvs_arm.extract(hr_seq).reverse_complement()

    fwd_primer_seq = (str(fwd_homology.seq) + spacers[0]).lower() + str(fwd_primer.seq).upper()
    rvs_primer_seq = (str(rvs_homology.seq) + reverse_complement(spacers[1])).lower() + str(rvs_primer.seq).upper()

    return fwd_primer_seq, rvs_primer_seq


def gibson_assembly_primers(
    templates: list[Dseqrecord],
    homology_length: int,
    minimal_hybridization_length: int,
    target_tm: float,
    circular: bool,
    spacers: list[str] | None = None,
    tm_func: Callable[[str], float] = default_tm_func,
    estimate_function: Callable[[str], float] | None = None,
    amplify_templates: list[bool] | None = None,
) -> list[Primer]:

    if amplify_templates is None:
        amplify_templates = [True] * len(templates)
    if len(amplify_templates) != len(templates):
        raise ValueError('The number of amplify_templates must be the same as the number of templates.')
    for prev, next in zip(amplify_templates[:-1], amplify_templates[1:]):
        if not prev and not next:
            raise ValueError('Two consecutive templates with amplify_templates=False are not allowed.')
    if circular and (not amplify_templates[-1] and not amplify_templates[0]):
        raise ValueError('Two consecutive templates with amplify_templates=False are not allowed.')

    if len(templates) == 1 and amplify_templates[0] is False:
        raise ValueError('amplify_templates cannot be False for a single template.')

    if spacers is not None and not circular:
        if spacers[0] != '' and not amplify_templates[0]:
            raise ValueError(
                'The first spacer must be empty if the first template is not amplified in linear assembly.'
            )
        if spacers[-1] != '' and not amplify_templates[-1]:
            raise ValueError('The last spacer must be empty if the last template is not amplified in linear assembly.')

    # For the function assembly_fragments, maxlink is the maximum length of a Dseqrecord to be considered a spacer.
    # It's important to check that the amplify_templates=False parts are not longer than maxlink, otherwise, they
    # would be considered as spacers. This is perhaps not ideal, as there could be a case, for now we just do it
    # like this.

    maxlink = minimal_hybridization_length * 2
    if spacers is not None:
        maxlink = max(len(spacer) for spacer in spacers)

    inputs: list[Amplicon | Dseqrecord] = list()
    for i, template in enumerate(templates):
        if amplify_templates[i]:
            inputs.append(
                primer_design(
                    template,
                    limit=minimal_hybridization_length,
                    target_tm=target_tm,
                    tm_func=tm_func,
                    estimate_function=estimate_function,
                )
            )
        else:
            if len(template) < maxlink:
                raise ValueError(
                    f'Template {template.name} ({len(template)} bps) is shorter than the longest spacer or 2x the minimal hybridization length.'
                )
            inputs.append(template)

    for i, amplicon in enumerate(inputs):
        if amplify_templates[i] is True and None in amplicon.primers():
            raise ValueError(f'Primers could not be designed for template {templates[i].name}, try changing settings.')

    if spacers is not None:
        spacers = [Dseqrecord(spacer) for spacer in spacers]
        inputs_withspacers = []
        # For linear assemblies, the first spacer is the first thing
        if not circular:
            inputs_withspacers.append(spacers.pop(0))
        for part in inputs:
            inputs_withspacers.append(part)
            inputs_withspacers.append(spacers.pop(0))
        inputs = inputs_withspacers
        # Maxlink is used to define what is a spacer or what is a template (see docs)
    inputs = [i for i in inputs if len(i) > 0]
    assembly_output: list[Amplicon] = assembly_fragments(
        inputs, overlap=homology_length, circular=circular, maxlink=maxlink
    )

    all_primers = list()
    for i, part in enumerate(assembly_output):
        all_primers.extend(list(part.primers() if amplify_templates[i] is True else [None, None]))

    for i in range(0, len(all_primers), 2):
        fwd, rvs = all_primers[i : i + 2]
        if fwd is None or rvs is None:
            continue
        template = templates[i // 2]
        template_name = template.name if template.name != 'name' else f'seq_{template.id}'
        fwd.name = f'{template_name}_fwd'
        rvs.name = f'{template_name}_rvs'

    return all_primers


def sanitize_enzyme_site(site: str) -> str:
    """
    Replaces any ambiguous bases with the first value of the ambiguous base from the Biopython IUPACData.
    """
    return ''.join(b if b not in ambiguous_dna_values else ambiguous_dna_values[b][0] for b in site)


# A cutsite as returned by pydna's Dseq.get_cutsites: ((cut_watson, ovhg), enzyme)
CutSite = tuple[tuple[int, int], RestrictionType]


def _iupac_bases_compatible(pattern_base: str, sequence_base: str) -> bool:
    """Whether two IUPAC bases can refer to the same base (e.g. R and A, N and G)."""
    pattern_bases = ambiguous_dna_values.get(pattern_base, pattern_base)
    sequence_bases = ambiguous_dna_values.get(sequence_base, sequence_base)
    return len(set(pattern_bases) & set(sequence_bases)) > 0


def _slice_recognition_site(parent: Dseqrecord, start: int, enzyme: RestrictionType) -> str | None:
    """Return the parent sequence slice [start, start + len(site)) (wrapping around if circular)."""
    length = len(enzyme.site)
    if start < 0 or start + length > len(parent.seq):
        if not parent.seq.circular:
            return None
        # Allow negative / overflow positions by wrapping them around the sequence
        start = start % len(parent.seq)
    seq = str(parent.seq).upper()
    if start + length <= len(seq):
        return seq[start : start + length]
    return seq[start:] + seq[: start + length - len(seq)]


def _recognition_site_start(parent: Dseqrecord, cutsite: CutSite) -> int:
    """
    Return the start position (0-based, on the parent sequence) of the recognition site
    occurrence that the enzyme cut at the cutsite's watson position. For non-palindromic
    enzymes the site can be found in either orientation.
    """
    (cut_watson, _), enzyme = cutsite
    site = str(enzyme.site).upper()
    n = len(parent.seq)

    # In the forward orientation, the watson cut is fst5 bases into the site. In the
    # reverse orientation (site present as its reverse complement), the watson cut is
    # -fst3 bases into the site (see Bio.Restriction's fst3 convention).
    candidates = []
    for site_start, expected_sequence in (
        (cut_watson - enzyme.fst5, site),
        (cut_watson + enzyme.fst3, str(reverse_complement(site))),
    ):
        site_slice = _slice_recognition_site(parent, site_start, enzyme)
        if site_slice is not None and all(
            _iupac_bases_compatible(pattern_base, sequence_base)
            for pattern_base, sequence_base in zip(expected_sequence, site_slice)
        ):
            candidates.append(site_start)
    if len({start % n if parent.seq.circular else start for start in candidates}) > 1:
        raise ValueError('The cutsite matches the enzyme recognition site in more than one orientation.')
    if len(candidates) == 0:
        raise ValueError('The cutsite does not match the enzyme recognition site in the sequence.')
    return candidates[0]


def restriction_site_regeneration_spacers(
    parent: Dseqrecord,
    left_cut: CutSite | None,
    right_cut: CutSite | None,
) -> tuple[str | None, str | None]:
    """
    Bases that primers of neighbouring fragments must add as spacers in a Gibson-like
    assembly so that the restriction sites broken by the cuts are regenerated in the
    final construct.

    The fragment resulting from the cuts carries the part of each recognition site
    that lies between the watson and crick cuts. The returned spacers are the site
    bases that lie outside the fragment: the spacer before the fragment completes the
    left enzyme's site, and the spacer after the fragment the right enzyme's site.

    Returns None for an edge when its site cannot be regenerated: there is no cut for
    that edge, the enzyme cuts outside its recognition site (e.g. type IIS enzymes,
    whose site stays intact after the cut), or the fragment already carries the full
    site.
    """
    seq = str(parent.seq).upper()
    n = len(seq)

    def sequence_slice(start: int, end: int) -> str:
        """Return seq[start:end], wrapping around for circular parents."""
        if parent.seq.circular:
            start %= n
            end = start + (end - start)
            return seq[start:end] if end <= n else seq[start:] + seq[: end - n]
        if start < 0 or end > n:
            raise ValueError('The cutsite falls outside the sequence bounds.')
        return seq[start:end]

    spacers = []
    for cutsite, is_left_edge in ((left_cut, True), (right_cut, False)):
        if cutsite is None:
            spacers.append(None)
            continue
        (cut_watson, ovhg), enzyme = cutsite
        site_len = len(enzyme.site)
        site_start = _recognition_site_start(parent, cutsite)
        # Offset of the watson cut within the recognition site occurrence
        watson_cut_offset = cut_watson - site_start
        # Regeneration only makes sense if the cut breaks the site, i.e. the watson
        # cut falls strictly inside it
        if not 1 <= watson_cut_offset <= site_len - 1:
            spacers.append(None)
            continue
        if is_left_edge:
            # The fragment starts at the watson cut, or at the crick cut if the
            # latter comes first (3' overhang, ovhg > 0)
            spacer_start = site_start
            spacer_end = cut_watson - max(0, ovhg)
        else:
            # The fragment ends at the watson cut, or at the crick cut if the latter
            # comes after it (5' overhang, ovhg < 0)
            spacer_start = cut_watson + max(0, -ovhg)
            spacer_end = site_start + site_len
        # The fragment already carries the full site
        if spacer_end - spacer_start < 1:
            spacers.append(None)
            continue
        spacers.append(sequence_slice(spacer_start, spacer_end))
    return spacers[0], spacers[1]


def simple_pair_primers(
    template: Dseqrecord,
    minimal_hybridization_length: int,
    target_tm: float,
    left_enzyme: RestrictionType,
    right_enzyme: RestrictionType,
    filler_bases: str,
    spacers: list[str] | None = None,
    left_enzyme_inverted: bool = False,
    right_enzyme_inverted: bool = False,
    tm_func: Callable[[str], float] = default_tm_func,
    estimate_function: Callable[[str], float] | None = None,
) -> tuple[Primer, Primer]:
    """
    Design primers to amplify a DNA fragment, if left_enzyme or right_enzyme are set, the primers will be designed
    to include the restriction enzyme sites.
    """

    if spacers is None:
        spacers = ['', '']

    if len(spacers) != 2:
        raise ValueError("The 'spacers' list must contain exactly two elements.")

    amplicon = primer_design(
        template,
        limit=minimal_hybridization_length,
        target_tm=target_tm,
        tm_func=tm_func,
        estimate_function=estimate_function,
    )
    fwd_primer, rvs_primer = amplicon.primers()

    if fwd_primer is None or rvs_primer is None:
        raise ValueError('Primers could not be designed, try changing settings.')

    template_name = template.name if template.name != 'name' else f'seq_{template.id}'

    left_site = '' if left_enzyme is None else sanitize_enzyme_site(left_enzyme.site)
    right_site = '' if right_enzyme is None else sanitize_enzyme_site(right_enzyme.site)

    if left_enzyme_inverted:
        left_site = reverse_complement(left_site)
    if right_enzyme_inverted:
        right_site = reverse_complement(right_site)
    if left_enzyme is not None:
        left_site = filler_bases + left_site
    if right_enzyme is not None:
        right_site = filler_bases + right_site

    fwd_primer_seq = left_site + spacers[0] + fwd_primer.seq
    rvs_primer_seq = right_site + reverse_complement(spacers[1]) + rvs_primer.seq

    fwd_primer_name = f'{template_name}_{left_enzyme}_fwd' if left_enzyme is not None else f'{template_name}_fwd'
    rvs_primer_name = f'{template_name}_{right_enzyme}_rvs' if right_enzyme is not None else f'{template_name}_rvs'

    return (Primer(fwd_primer_seq, name=fwd_primer_name), Primer(rvs_primer_seq, name=rvs_primer_name))


def primer_to_amplify_fragment_of_given_size_knowing_other_primer(
    template: Dseqrecord,
    known_primer: Primer,
    known_is_forward: bool,
    fragment_size_range: list[int, int],
) -> Primer:
    """
    Design primers to amplify a DNA fragment of a given size, knowing one primer.
    """
    settings = PrimerDesignSettings()

    if known_is_forward:
        seq_args = {
            'SEQUENCE_PRIMER': str(known_primer.seq),
        }
    else:
        seq_args = {
            'SEQUENCE_PRIMER_REVCOMP': str(known_primer.seq),
        }

    result = primer3_design_primers(
        str(template.seq).upper(),
        seq_args=seq_args,
        global_args={
            'PRIMER_PRODUCT_SIZE_RANGE': [fragment_size_range],  # ~500 bp band
            'PRIMER_OPT_SIZE': 20,
            'PRIMER_MIN_SIZE': 18,
            'PRIMER_MAX_SIZE': 30,
            'PRIMER_PAIR_MAX_DIFF_TM': 3,
            'PRIMER_PICK_ANYWAY': 1,
            'GC_CONTENT_MIN': 10,
            'GC_CONTENT_MAX': 90,
            **settings.to_primer3_args(),
        },
    )
    try:
        if known_is_forward:
            return Primer(result['PRIMER_RIGHT'][0]['SEQUENCE'], name=f'{template.name}_fwd')
        else:
            return Primer(result['PRIMER_LEFT'][0]['SEQUENCE'], name=f'{template.name}_rvs')
    except IndexError:
        print(result)
        raise ValueError(f'Primers for checking could not be designed: {result}')


def primer_in_region(sequence: Dseqrecord, forward: bool) -> Primer:
    """
    Design a forward or reverse primer constrained to lie within a subsequence of a template.
    """

    settings = PrimerDesignSettings()

    result = primer3_design_primers(
        str(sequence.seq).upper(),
        seq_args={},
        global_args={
            'PRIMER_PICK_LEFT_PRIMER': int(forward),
            'PRIMER_PICK_RIGHT_PRIMER': int(not forward),
            'PRIMER_OPT_TM': 55,
            'PRIMER_MIN_TM': 52,
            'PRIMER_MAX_TM': 60,
            **settings.to_primer3_args(),
        },
    )
    try:
        if forward:
            return Primer(result['PRIMER_LEFT'][0]['SEQUENCE'], name=f'{sequence.name}_fwd')
        else:
            return Primer(result['PRIMER_RIGHT'][0]['SEQUENCE'], name=f'{sequence.name}_rvs')
    except (IndexError, KeyError):
        raise ValueError(f'Primer could not be designed in region: {result}')
