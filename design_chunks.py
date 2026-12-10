"""One-off proof of concept: split a chromosome bit into synthesis chunks joined scarlessly by a type IIS
enzyme, and simulate the cloning with pydna.

The synthetic sequence is ours to design, so the sites of the junction enzyme are removed from it by
single-base changes that leave every CDS translation unchanged (as Sc2.0 did with recoded sites). The
enzyme of POOL with the fewest sites in the bit is used, to keep the recoding minimal.
Junctions: the enzyme site goes in an arm outside the chunk, so the 4 nt overhang is sequence of the
chromosome. Each junction is at least PADDING bp away from any CDS, and its overhang is non-palindromic and
differs from the other overhangs (and their reverse complements) in at least 2 bases.
What synthesis would deliver (a slice of the designed sequence, keeping annotations, with an arm on each
side) is cloned into a vector (blunt, at the SmaI site), as the vendors did. The chunks are then released
from their plasmids with the enzyme and ligated, and the product is compared with the designed sequence and
the native one.
Finally, the ligated megachunk is integrated into the native chromosome by homologous recombination (the
SwAP-In step): the recoded sequence is flanked by native sequence on the left, and the marker is followed by the
right homology.

    python design_chunks.py NC_001143.9 8000 vector.gb marker.gb start end

The bit is followed by a marker cassette (e.g. LEU2) and HOMOLOGY bp of the chromosome right after the bit, so
that the megachunk can be integrated in the next SwAP-In step: the left end is homologous to the previous
megachunk, and the marker and the right homology replace the marker of the previous round.
"""

import asyncio
import sys

from Bio.Restriction import AarI, BbsI, BsaI, BsmBI, BtgZI, SmaI
from Bio.Seq import Seq, reverse_complement
from Bio.SeqFeature import SeqFeature, SimpleLocation
from pydna.assembly2 import homologous_recombination_integration, ligation_assembly
from pydna.dseqrecord import Dseqrecord
from opencloning.ncbi_requests import get_genbank_sequence
from pydna.opencloning_models import CloningStrategy, GenomeCoordinatesSource
from pydna.readers import read

POOL = [BsmBI, AarI, BtgZI, BsaI, BbsI]  # All leave 4 nt 5' overhangs
OVERHANG = 4
FLANK = 5000  # Native chromosome loaded on each side of the bit (the integration target)
HOMOLOGY = 1000  # Native chromosome after the bit, to integrate the megachunk
PADDING = 100  # Min. distance between a junction and a CDS
CHUNK_SIZE = int(sys.argv[2])

vector = read(sys.argv[3])  # Circular, with a single SmaI site
marker = read(sys.argv[4])
start, end = int(sys.argv[5]), int(sys.argv[6])  # 0-based, in the chromosome
# The native chromosome, the integration target: a genome region (bit + FLANK on each side) from NCBI, as
# OpenCloning's genome region import does. Coordinates are 1-based inclusive in NCBI.
genome = asyncio.run(get_genbank_sequence(sys.argv[1], start - FLANK + 1, end + FLANK, 1))
genome.name = 'chrXI_region'
genome.source = GenomeCoordinatesSource(
    repository_id=sys.argv[1], assembly_accession='GCF_000146045.2', coordinates=genome.source.coordinates
)
start, end = FLANK, FLANK + end - start  # Now in the genome region
# Slicing keeps the annotation. Bit + marker + right homology, all of it is synthesised
target = genome[start:end] + marker + genome[end : end + HOMOLOGY]
native = str(target.seq).upper()
cds_features = [f for f in target.features if f.type == 'CDS']


def n_sites(enzyme, seq):
    return len(list(enzyme.compsite.finditer(seq)))  # Both strands


def translations(seq):
    return [str(f.location.extract(Seq(seq)).translate()) for f in cds_features]  # Introns are skipped


# The enzyme with the fewest sites
for e in POOL:
    print(f'{e}: {n_sites(e, native)} sites in {len(native)} bp')
enzyme = min(POOL, key=lambda e: n_sites(e, native))

# Remove its sites with a change that keeps all the CDS translations
seq = native
original_translations = translations(seq)
for m in list(enzyme.compsite.finditer(native)):
    if n_sites(enzyme, seq[m.start() : m.start() + len(enzyme.site)]) == 0:
        continue  # Already gone, with a neighbouring site
    candidates = [
        seq[:i] + base + seq[i + 1 :]
        for i in range(m.start(), m.start() + len(enzyme.site))
        for base in 'ACGT'
        if base != seq[i]
    ]
    seq = next(
        c
        for c in candidates
        if n_sites(enzyme, c) == n_sites(enzyme, seq) - 1 and translations(c) == original_translations
    )
edits = [i for i, (a, b) in enumerate(zip(native, seq)) if a != b]
print(
    f'Using {enzyme}. Sites removed with {len(edits)} base changes (1-based): {[(i + 1, native[i], seq[i]) for i in edits]}'
)

designed = Dseqrecord(seq)
designed.features = target.features  # Substitutions only, so the coordinates are the same
# Mark the recoded bases, so they show in the annotation of every sequence made from the designed one
designed.features += [
    SeqFeature(
        SimpleLocation(i, i + 1, 1),
        type='misc_difference',
        qualifiers={
            'label': f'{native[i]}>{seq[i]}',
            'note': f'recoded {native[i]}>{seq[i]} to remove a {enzyme} site',
        },
    )
    for i in edits
]

# Junctions: positions closest to evenly spaced ones, away from the CDS, with distinct overhangs
blocked = [False] * len(seq)  # Positions within PADDING of a CDS (whole span, so introns too)
for f in cds_features:
    for i in range(max(0, int(f.location.start) - PADDING), min(len(seq), int(f.location.end) + PADDING)):
        blocked[i] = True


def overhang_ok(position, used):
    overhang = seq[position : position + OVERHANG]
    return all(
        sum(a != b for a, b in zip(overhang, o)) >= 2
        for o in used + [reverse_complement(u) for u in used] + [reverse_complement(overhang)]
    )


n = round(len(seq) / CHUNK_SIZE)
cuts = [0, len(seq) - OVERHANG]
for k in range(1, n):
    used = [seq[c : c + OVERHANG] for c in cuts]
    cuts.append(
        min(
            (p for p in range(len(seq) - OVERHANG) if not any(blocked[p : p + OVERHANG]) and overhang_ok(p, used)),
            key=lambda p: abs(p - k * len(seq) // n),
        )
    )
cuts.sort()
# Each chunk includes the overhang of its right junction, which is also the start of the next chunk
chunks = [(a, b + OVERHANG) for a, b in zip(cuts, cuts[1:])]
overhangs = [seq[p : p + OVERHANG] for p in cuts]

# What synthesis would deliver: a slice of the designed sequence with an arm on each side.
# The enzyme cuts right after the spacer of the arm, where the chunk starts.
arm = 'ATATAT' + enzyme.site + 'A' * (enzyme.fst5 - enzyme.size)
orders = [Dseqrecord(arm) + designed[a:b] + Dseqrecord(reverse_complement(arm)) for a, b in chunks]
for i, (order, (a, b)) in enumerate(zip(orders, chunks)):
    order.name = f'chunk_{i + 1:02d}'
    order.description = f'target {a + 1}..{b}'
    print(f'{order.name}  {a + 1}..{b} ({b - a} bp)  overhangs {overhangs[i]} -> {overhangs[i + 1]}')

# Clone each ordered sequence into the vector (blunt, at the SmaI site). The insert goes in both orientations,
# we keep the one that has it forward.
linear_vector = vector.cut(SmaI)[0]
linear_vector.name = f'{vector.name}_SmaI'
plasmids = []
for order in orders:
    products = ligation_assembly([linear_vector, order], allow_blunt=True, circular_only=True)
    plasmid = next(p for p in products if str(order.seq).upper() in str(p.seq).upper() * 2)
    plasmid.name = order.name.replace('chunk', 'pChunk')
    plasmids.append(plasmid)

# Release each chunk from its plasmid with the enzyme (the backbone may be cut too, if the vector has sites
# of it), keeping the fragment that has the length of the chunk, and ligate them
released = [next(f for f in plasmid.cut(enzyme) if len(f) == b - a) for plasmid, (a, b) in zip(plasmids, chunks)]
for fragment, order in zip(released, orders):
    fragment.name = f'{order.name}_released'
product = ligation_assembly(released)[0]
product.name = 'megachunk'

# Validate against the designed sequence (same sequence and CDS annotation), and against the native one
# (the only differences must be the base changes)
assert str(product.seq).upper() == seq, 'assembled sequence differs from the designed one'
cds = lambda record: {  # noqa: E731
    (int(f.location.start), int(f.location.end), f.location.strand) for f in record.features if f.type == 'CDS'
}
assert cds(product) == cds(target), 'CDS annotation differs from the target'
assert n_sites(enzyme, str(product.seq)) == 0, 'the product has sites of the enzyme'
assert [i for i, (a, b) in enumerate(zip(native, str(product.seq).upper())) if a != b] == edits
assert translations(str(product.seq).upper()) == original_translations
print(
    f'OK: the assembled product ({len(product)} bp) is identical to the designed sequence, differs from the native one '
    f'only at the {len(edits)} recoded bases, has no {enzyme} sites and the same {len(cds(target))} CDS and translations'
)

# SwAP-In: the megachunk replaces the native sequence between its two ends (homologous to the chromosome).
# The recoded bases split the homology in stretches, and a crossover in any of them is possible: we keep the
# product that has the whole megachunk.
integrants = homologous_recombination_integration(genome, [product], 100)
integrant = next(p for p in integrants if seq in str(p.seq).upper())
integrant.name = 'integrant'
expected = str(genome.seq).upper()[:start] + seq + str(genome.seq).upper()[end + HOMOLOGY :]
assert str(integrant.seq).upper() == expected, 'integrated chromosome is not as expected'
print(
    f'OK: integrated into the chromosome: {len(genome)} bp -> {len(integrant)} bp, {len(integrants)} possible products'
)

open('chunks_to_order.gb', 'w').write(''.join(order.format('gb') for order in orders))
open('chunk_plasmids.gb', 'w').write(''.join(plasmid.format('gb') for plasmid in plasmids))
open('assembled.gb', 'w').write(product.format('gb'))
open('integrant.gb', 'w').write(integrant.format('gb'))
open('strategy.json', 'w').write(CloningStrategy.from_dseqrecords([integrant]).model_dump_json(indent=2))
