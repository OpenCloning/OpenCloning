"""Turn the output of the Genetic Systems Builder (GSB) into OpenCloning cloning strategies.

GSB (https://www.denovodna.com/build_genetic_systems) designs an oligo pool that is assembled into a
DNA part by Golden Gate. It outputs three CSV files:

* ``GSB_Overview*.csv``  - one row per assembly: name, Type IIS enzyme, terminal overhangs, sequence
* ``GSB_Oligopool*.csv`` - one row per oligo, named ``A<assembly_id>-O<index>``, in assembly order
* ``GSB_Primers*.csv``   - one primer pair per assembly, shared by all the oligos of that assembly

Each oligo is ``[fwd primer][padding][Type IIS site][payload][Type IIS site][rev primer]``, and the
payloads of an assembly are ligated in file order into the sequence of the overview file.

Why the first and last oligos are digested up front
---------------------------------------------------
The product of this Golden Gate is *linear*, and both of its ends are overhangs left by the enzyme
(they are what ligates the part into the destination vector afterwards). ``restriction_and_ligation``
cannot build that in one step: for a linear product, the assembly keeps the terminal fragments whole
out to their native ends, so the outermost Type IIS site looks uncut and the product is discarded as
partially digested ("No compatible restriction-ligation was found").

Since the oligo order is known from the file, the two terminal oligos can be digested in a separate
step and the payload passed in pre-cut. pydna does not treat the ends of an already-cut fragment as
undigested sites, so the assembly then succeeds. This mirrors the bench: in the real reaction the
part is assembled together with the destination vector and the product is circular, which has no such
problem — the workaround is only needed to document the linear part on its own.

This needs pydna >= 5.5.17b2. Before that, an end of a pre-cut fragment was also required to be an
intermediate position of its own subfragment, so an assembly with an overhang and its reverse
complement in the same reaction came back empty instead of returning its products.

Usage::

    uv run python scripts/gsb_to_opencloning.py <gsb-output-dir> -o <strategies-dir>
    uv run python scripts/gsb_to_opencloning.py <gsb-output-dir> --assembly 0 --assembly 106
"""

import argparse
import csv
import json
import sys
from collections import defaultdict
from pathlib import Path
from typing import NamedTuple

from fastapi import HTTPException, Response
from pydna.dseqrecord import Dseqrecord

from opencloning.dna_functions import format_sequence_genbank, read_dsrecord_from_json
from opencloning.endpoints.assembly import pcr, restriction_and_ligation
from opencloning.endpoints.endpoint_utils import parse_restriction_enzymes
from opencloning.endpoints.no_assembly import restriction
from opencloning.pydantic_models import BaseCloningStrategy, PrimerModel
from opencloning_linkml.datamodel import (
    ManuallyTypedSource,
    PCRSource,
    RestrictionAndLigationSource,
    RestrictionEnzymeDigestionSource,
    TextFileSequence,
)

# The default of the pcr endpoint; the GSB primers are 18 nt and anneal over their whole length
MINIMAL_ANNEALING = 14

# GSB names enzymes after the NEB product, OpenCloning after the Biopython one
GSB_ENZYMES = {
    'BsaI_HFv2': 'BsaI',
    'BbsI_HF': 'BbsI',
    'BsmBI_v2': 'BsmBI',
    'Esp3I': 'Esp3I',
    'SapI': 'SapI',
}


class GSBError(Exception):
    """An assembly that cannot be built, with an explanation for the user."""


class Clash(NamedTuple):
    """Two overhangs of an assembly that are reverse complements of each other, by position in the
    list returned by ``assembly_overhangs``. ``first == last`` for a palindromic overhang, which is
    its own partner."""

    first: int
    last: int
    overhang: str
    partner: str


class Built(NamedTuple):
    """One built assembly: the strategy, the sequence of its product, how many products the assembly
    could have given, and any overhangs in it that are reverse complements of each other."""

    strategy: BaseCloningStrategy
    product: str
    candidates: int
    clashes: list[Clash]


# === Reading the GSB files ===


def read_gsb_output(folder: Path) -> tuple[list[dict], dict[str, list[str]], dict[str, dict]]:
    """Read the three GSB files, returning the overview rows, the oligos per assembly (in assembly
    order) and the primer row per assembly."""

    def read_one(pattern: str) -> list[dict]:
        matches = sorted(folder.glob(pattern))
        if len(matches) != 1:
            raise GSBError(f'Expected exactly one {pattern} in {folder}, found {len(matches)}')
        with open(matches[0], newline='') as f:
            # GSB writes a space after some commas in the header
            return [{k.strip(): v for k, v in row.items()} for row in csv.DictReader(f)]

    overview = read_one('GSB_Overview*.csv')
    primers = {row['assembly_id']: row for row in read_one('GSB_Primers*.csv')}

    indexed = defaultdict(list)
    for row in read_one('GSB_Oligopool*.csv'):
        assembly_id, index = row['name'].split('-O')
        indexed[assembly_id.lstrip('A')].append((int(index), row['sequence'].strip()))
    oligos = {k: [seq for _, seq in sorted(v)] for k, v in indexed.items()}

    return overview, oligos, primers


# === Overhangs ===


def payload_fragment(record: Dseqrecord, enzyme: str) -> Dseqrecord:
    """The part of an oligo that ends up in the assembly: the fragment cut on both sides."""
    fragments = [
        f
        for f in record.cut(*parse_restriction_enzymes([enzyme]))
        if f.seq.five_prime_end()[0] != 'blunt' and f.seq.three_prime_end()[0] != 'blunt'
    ]
    if len(fragments) != 1:
        raise GSBError(f'Expected 1 fragment cut on both sides with {enzyme}, found {len(fragments)}')
    return fragments[0]


def reverse_complement(overhang: str) -> str:
    return overhang.translate(str.maketrans('ACGT', 'TGCA'))[::-1]


def assembly_overhangs(oligos: list[str], enzyme: str) -> list[str]:
    """The overhangs of an assembly as top-strand 4-mers: the 5' terminal one, then one per junction,
    then the 3' terminal one."""
    payloads = [payload_fragment(Dseqrecord(seq), enzyme) for seq in oligos]
    return [payloads[0].seq.five_prime_end()[1].upper()] + [
        reverse_complement(p.seq.three_prime_end()[1].upper()) for p in payloads
    ]


def clashing_overhangs(overhangs: list[str]) -> list[Clash]:
    """Overhangs in the same reaction that are reverse complements of each other, including
    palindromic ones, which are their own partner.

    Two such ends can anneal to each other, which makes the whole block between them reversible: its
    two ends then present the same single-stranded overhang, as do the two ends it has to fill, so it
    ligates in either orientation and the wrong one is still a full-length, closed plasmid. Nothing
    is lost or gained, so the mis-assembly cannot be told apart by size.

    GSB's efficiency score does not rule this out: it keeps the overhangs of an assembly distinct
    from each other, but not from each other's reverse complements.

    This is not reported as an error, because the assembly still builds: the terminal oligos go into
    it pre-cut (see the module docstring), which removes the alternative arrangement, even though the
    bench reaction, where every fragment is cut in situ, is free to make it.
    """
    return [
        Clash(i, j, x, y)
        for i, x in enumerate(overhangs)
        for j, y in enumerate(overhangs)
        if j >= i and y == reverse_complement(x)
    ]


def describe_clash(clash: Clash, oligo_count: int) -> str:
    """One line explaining a clash and what it lets the reaction build."""
    if clash.first == clash.last:
        return f'overhang {clash.first} ({clash.overhang}) is palindromic, so that end can ligate to a copy of itself'
    # Overhang k is the left end of oligo k, so the block between two overhangs is oligos first..last-1
    oligos = f'oligo {clash.first}' if clash.last - clash.first == 1 else f'oligos {clash.first}-{clash.last - 1}'
    whole = ' (the whole part)' if clash.first == 0 and clash.last == oligo_count else ''
    return (
        f'overhangs {clash.first} ({clash.overhang}) and {clash.last} ({clash.partner}) are reverse '
        f'complements, so {oligos}{whole} can also go in inverted'
    )


# === Building the cloning strategy ===


def add_sequence(strategy: BaseCloningStrategy, record: Dseqrecord, name: str) -> TextFileSequence:
    """Add a starting sequence (a synthesised oligo) to the strategy."""
    sequence = TextFileSequence.model_validate(format_sequence_genbank(record, name).model_dump())
    strategy.add_source_and_sequence(ManuallyTypedSource(id=0, input=[], output_name=name), sequence)
    return sequence


def add_response(strategy: BaseCloningStrategy, response: dict, source_class, index: int = 0) -> TextFileSequence:
    """Add one of the products returned by an endpoint, and the source that made it."""
    source = source_class.model_validate(response['sources'][index])
    sequence = TextFileSequence.model_validate(response['sequences'][index])
    strategy.add_source_and_sequence(source, sequence)
    return sequence


def digest_payload(
    strategy: BaseCloningStrategy, template: TextFileSequence, enzyme: str, name: str
) -> TextFileSequence:
    """Digest an amplicon and keep the payload, so that the assembly gets it already cut."""
    source = RestrictionEnzymeDigestionSource(id=0, input=[], output_name=name)
    response = restriction(source, [template], [enzyme])
    for index, product in enumerate(response['sequences']):
        record = read_dsrecord_from_json(TextFileSequence.model_validate(product))
        if record.seq.five_prime_end()[0] != 'blunt' and record.seq.three_prime_end()[0] != 'blunt':
            return add_response(strategy, response, RestrictionEnzymeDigestionSource, index)
    raise GSBError(f'No fragment of {name} is cut on both sides by {enzyme}')


def build_strategy(assembly: dict, oligos: list[str], primers: dict) -> Built:
    """Build the cloning strategy for one GSB assembly."""
    name = assembly['name']
    enzyme = GSB_ENZYMES.get(assembly['enzyme'], assembly['enzyme'])
    if len(oligos) != int(assembly['number_oligos']):
        raise GSBError(f'Expected {assembly["number_oligos"]} oligos, found {len(oligos)}')
    clashes = clashing_overhangs(assembly_overhangs(oligos, enzyme))

    strategy = BaseCloningStrategy(sequences=[], sources=[], primers=[])
    fwd = PrimerModel(id=0, name=f'{name}_fwd', sequence=primers['primer_5p_sequence'].strip())
    rvs = PrimerModel(id=0, name=f'{name}_rvs', sequence=primers['primer_3p_sequence'].strip())
    strategy.add_primer(fwd)
    strategy.add_primer(rvs)

    amplicons = []
    for index, oligo in enumerate(oligos):
        oligo_name = f'{name}_oligo_{index}'
        template = add_sequence(strategy, Dseqrecord(oligo, circular=False), oligo_name)
        source = PCRSource(id=0, input=[], output_name=f'{oligo_name}_PCR')
        # The endpoints are called as plain functions, so their Query defaults have to be passed
        response = pcr(source, [template], [fwd, rvs], MINIMAL_ANNEALING, 0)
        amplicons.append(add_response(strategy, response, PCRSource))

    # Only the terminal oligos need to go in pre-cut: the ends of the others are made by the assembly
    fragments = list(amplicons)
    for position in (0, -1):
        oligo_name = f'{name}_oligo_{position % len(oligos)}'
        fragments[position] = digest_payload(strategy, amplicons[position], enzyme, f'{oligo_name}_cut')

    source = RestrictionAndLigationSource(id=0, input=[], output_name=name, restriction_enzymes=[enzyme])
    try:
        response = restriction_and_ligation(Response(), source, fragments, False, False)
    except HTTPException as e:
        hint = ''.join(f'; {describe_clash(c, len(oligos))}' for c in clashes)
        raise GSBError(f'{e.detail}{hint}')

    # The assembly is ambiguous when an overhang is the reverse complement of another one in the same
    # reaction, so more than one product can come back. The sequence submitted to GSB says which one
    # was meant; if none of them matches, keep the first so that the caller reports the mismatch.
    candidates = [
        str(read_dsrecord_from_json(TextFileSequence.model_validate(s)).seq).upper() for s in response['sequences']
    ]
    target = assembly['sequence'].strip().upper()
    index = candidates.index(target) if target in candidates else 0
    product = add_response(strategy, response, RestrictionAndLigationSource, index)
    return Built(strategy, str(read_dsrecord_from_json(product).seq), len(candidates), clashes)


# === Entry point ===


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('folder', type=Path, help='Folder with the three GSB output CSV files')
    parser.add_argument('-o', '--output', type=Path, help='Folder to write one strategy JSON per assembly')
    parser.add_argument(
        '--assembly',
        action='append',
        dest='assemblies',
        metavar='ID',
        help='Only build this assembly_id (can be repeated). Default: all of them',
    )
    args = parser.parse_args()

    overview, oligos, primers = read_gsb_output(args.folder)
    if args.assemblies is not None:
        overview = [row for row in overview if row['assembly_id'] in args.assemblies]
    if args.output:
        args.output.mkdir(parents=True, exist_ok=True)

    failed = []
    warned = []
    for assembly in overview:
        assembly_id, name = assembly['assembly_id'], assembly['name']
        try:
            built = build_strategy(assembly, oligos[assembly_id], primers[assembly_id])
        except GSBError as e:
            failed.append((assembly_id, name, str(e)))
            print(f'{assembly_id:>4}  {name:<14} FAILED  {e}')
            continue

        matches = built.product.upper() == assembly['sequence'].strip().upper()
        if not matches:
            failed.append((assembly_id, name, 'product does not match the overview sequence'))
        ambiguous = f'  ({built.candidates} possible products)' if built.candidates > 1 else ''
        print(
            f'{assembly_id:>4}  {name:<14} {len(oligos[assembly_id]):>2} oligos  {len(built.product):>5} bp  '
            f'{"matches GSB" if matches else "DIFFERS FROM GSB"}{ambiguous}'
        )
        for clash in built.clashes:
            warned.append((assembly_id, name, clash))
            print(f'{"":>4}  {"":<14} WARNING  {describe_clash(clash, len(oligos[assembly_id]))}')
        if args.output:
            path = args.output / f'{name}.json'
            with open(path, 'w') as f:
                json.dump(built.strategy.model_dump(exclude_none=True), f, indent=2)

    print(f'\n{len(overview) - len(failed)}/{len(overview)} assemblies built and verified')
    for assembly_id, name, message in failed:
        print(f'  {assembly_id:>4}  {name:<14} {message}')
    if warned:
        print(
            f'\n{len(warned)} {"pair" if len(warned) == 1 else "pairs"} of reverse-complement overhangs. '
            'The assemblies still\n'
            'build, because the terminal oligos go in pre-cut, but in the real reaction the two ends\n'
            'can ligate to each other and the inverted product is a full-length, closed plasmid that\n'
            'cannot be told apart by size:'
        )
        for assembly_id, name, clash in warned:
            print(f'  {assembly_id:>4}  {name:<14} {describe_clash(clash, len(oligos[assembly_id]))}')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
