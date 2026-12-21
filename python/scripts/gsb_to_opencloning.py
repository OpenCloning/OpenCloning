"""Turn the output of the Genetic Systems Builder (GSB) into OpenCloning cloning strategies.

GSB (https://www.denovodna.com/software/build_genetic_systems) outputs three CSV files (overview, oligopool and
primers) with the oligo pool that assembles a DNA part by Golden Gate. This script builds the cloning
strategy of each assembly and checks that its product is the sequence in the overview file. The logic is
in ``opencloning.batch_cloning.gsb.gsb_build``, which is also behind the ``/batch_cloning/gsb`` endpoint
of the API, where the same thing is done by uploading the three files.

Usage::

    uv run python scripts/gsb_to_opencloning.py <gsb-output-dir> -o <strategies-dir>
    uv run python scripts/gsb_to_opencloning.py <gsb-output-dir> --assembly 0 --assembly 106
"""

import argparse
import sys
from pathlib import Path

from opencloning.batch_cloning.gsb.gsb_build import (
    MIN_ORF_AA,
    GSBError,
    build_all,
    describe_clash,
    read_gsb_output,
    strategy_filename,
    strategy_json,
)


def read_one(folder: Path, pattern: str) -> str:
    matches = sorted(folder.glob(pattern))
    if len(matches) != 1:
        raise GSBError(f'Expected exactly one {pattern} in {folder}, found {len(matches)}')
    return matches[0].read_text(encoding='utf-8-sig')


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('folder', type=Path, help='Folder with the three GSB output CSV files')
    parser.add_argument('-o', '--output', type=Path, help='Folder to write one strategy JSON per assembly')
    parser.add_argument(
        '--min-orf-aa',
        type=int,
        default=MIN_ORF_AA,
        help='Annotate the ORFs (ATG to stop codon, either strand) of at least this many amino acids '
        '(default: %(default)s)',
    )
    parser.add_argument(
        '--assembly',
        action='append',
        dest='assemblies',
        metavar='ID',
        help='Only build this assembly_id (can be repeated). Default: all of them',
    )
    args = parser.parse_args()

    try:
        overview, oligos, primers = read_gsb_output(
            read_one(args.folder, 'GSB_Overview*.csv'),
            read_one(args.folder, 'GSB_Oligopool*.csv'),
            read_one(args.folder, 'GSB_Primers*.csv'),
        )
    except GSBError as e:
        print(e, file=sys.stderr)
        return 1
    if args.assemblies is not None:
        known = {row['assembly_id'] for row in overview}
        unknown = [assembly_id for assembly_id in args.assemblies if assembly_id not in known]
        if unknown:
            print(f'No assembly with id {", ".join(unknown)} in the overview file', file=sys.stderr)
            return 1
        overview = [row for row in overview if row['assembly_id'] in args.assemblies]
    if args.output:
        args.output.mkdir(parents=True, exist_ok=True)

    failed = []
    warned = []
    for outcome in build_all(overview, oligos, primers, args.min_orf_aa):
        assembly_id, name, built = outcome.assembly_id, outcome.name, outcome.built
        if outcome.error is not None:
            failed.append((assembly_id, name, outcome.error))
        if built is None:
            print(f'{assembly_id:>4}  {name:<14} FAILED  {outcome.error}')
            continue

        ambiguous = f'  ({built.candidates} possible products)' if built.candidates > 1 else ''
        print(
            f'{assembly_id:>4}  {name:<14} {outcome.oligo_count:>2} oligos  {len(built.product):>5} bp  '
            f'ORFs: {built.orfs:<2}  {"matches GSB" if outcome.error is None else "DIFFERS FROM GSB"}{ambiguous}'
        )
        for clash in built.clashes:
            warned.append((assembly_id, name, describe_clash(clash, outcome.oligo_count)))
            print(f'{"":>4}  {"":<14} WARNING  {warned[-1][2]}')
        if args.output:
            (args.output / strategy_filename(name)).write_text(strategy_json(built), encoding='utf-8')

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
        for assembly_id, name, description in warned:
            print(f'  {assembly_id:>4}  {name:<14} {description}')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
