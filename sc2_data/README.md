Written for: you, as a plain-language summary of what [design_chunks.py](design_chunks.py) does.

**What it does overall**
You give it a stretch of a yeast chromosome (here about 30 kb of chrXI), a target chunk size, a vector and a marker. It designs the DNA pieces you would order from a synthesis company, then simulates the whole path in pydna:

1. order the pieces
2. clone each piece into a plasmid
3. release the pieces and ligate them into a megachunk
4. integrate the megachunk into the chromosome by homologous recombination

At the end it checks the results and writes a cloning strategy you can open in OpenCloning.

**Step 1: the starting sequence**
- The script downloads the chromosome region from NCBI. It takes the 30 kb bit plus 5 kb on each side, so 40 kb in all. This 40 kb is also the integration target at the end.
- The synthetic sequence is the bit, then the LEU2 marker cassette, then 1000 bp of native chromosome that follows the bit. Everything in it is synthesised, including the marker and the right homology.

**Step 2: choosing the enzyme and removing its sites**
- The pool is five type IIS enzymes: BsmBI, AarI, BtgZI, BsaI and BbsI. All of them leave a 4-base overhang.
- The script counts the sites of each enzyme in the synthetic sequence and uses the one with the fewest.
- The sites of that enzyme must not appear inside the chunks, or the enzyme would cut them up. Since we design the synthetic sequence, we remove each site with a single-base change.
- A change is only allowed if every protein-coding sequence (CDS) still gives the same protein. The first change that works is used. It is greedy: it doesn't consider codon usage or regulatory regions.

**Step 3: choosing where to cut**
- The number of chunks is the sequence length divided by the target size, rounded. For the 32.7 kb construct and 8 kb that gives 4 chunks.
- For each junction the script starts from an evenly spaced position and picks the nearest one that meets these rules:
  - It is at least 100 bp away from any CDS. The whole CDS span counts, so introns are included.
  - Its 4-base overhang is not a palindrome. Palindromic overhangs could ligate to themselves.
  - Its overhang differs in at least 2 bases from every other overhang, and from their reverse complements. This is my own rule, to avoid mix-ups between the junctions.

**Step 4: what you would order**
- Each piece is a slice of the designed sequence, so the annotations come along.
- Neighbouring pieces overlap by the 4-base junction overhang.
- Each piece has an arm on both ends: a short filler, then the enzyme site, then a spacer. The site is outside the piece, so the enzyme cuts right at the start of the piece and the overhang is native sequence. No scar is left.

**Step 5: cloning, release and ligation**
- Each ordered piece is cloned into the vector at its SmaI site (blunt), as the vendors did. This gives four chunk plasmids.
- The enzyme releases each chunk from its plasmid. The script keeps the fragment that has the length of the chunk.
- The four released chunks are ligated in order. The unique overhangs make the order unambiguous. The result is the megachunk.

**Step 6: checks on the megachunk**
The script stops with an error unless all of these hold:
- the megachunk is identical to the designed sequence
- it differs from the native sequence only at the recoded bases
- it has no sites of the enzyme
- it carries the same CDS annotation and the same protein translations

**Step 7: integration**
- The megachunk is integrated into the native 40 kb region by homologous recombination.
- The recoded bases break the homology into stretches, so the script finds several possible products. It keeps the one with the whole megachunk and checks that it equals the chromosome up to the bit, the megachunk, then the chromosome after the right homology.
- The minimum homology is 100 bp.

**Outputs**
- `chunks_to_order.gb`: the sequences to order.
- `chunk_plasmids.gb`: the chunks cloned into the vector.
- `assembled.gb`: the megachunk.
- `integrant.gb`: the chromosome region after integration.
- `strategy.json`: the whole path as an OpenCloning strategy.

**What's simplified or chosen by me**
- The vendor plasmid, the cloning method, the marker, the 1000 bp homology and the 2-base overhang rule are my choices, not what the synXI paper did.
- The previous round's marker and the left homology to the previous megachunk are not modelled. The left end is just native sequence up to the first recoded base.
- The recoding does not consider codon usage or regulatory regions.
- I haven't opened `strategy.json` in the OpenCloning app.
