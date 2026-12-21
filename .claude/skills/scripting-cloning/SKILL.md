---
name: scripting-cloning
description: How to script or automate cloning (assemblies, digests, PCR, batch conversion of design files into cloning strategies) with OpenCloning. Use when asked for a script, pipeline or automation that builds sequences or cloning strategies; call pydna and opencloning functions directly, not the FastAPI endpoints.
---

# Scripting cloning: use pydna, not the endpoints

For a script, a pipeline or a batch conversion, call **pydna** (and the helpers in `opencloning`) directly.
Do not call the functions in `opencloning.endpoints.*`: they are FastAPI handlers, so using them means
faking a `Response()`, passing `Query` defaults by hand, and wrapping every sequence and primer in
`TextFileSequence` / `PrimerModel` / `*Source` JSON models, and then unwrapping the results. That is
what makes such a script long and hard to read.

## The idiom

Work with `Dseqrecord` objects (and `pydna.primer.Primer`), name them, run the pydna function, and let
pydna record the history in the product's `source` attribute:

```python
from Bio.Restriction import BsaI
from pydna.assembly2 import golden_gate_assembly   # also: gibson_assembly, ligation_assembly, ...
from pydna.dseqrecord import Dseqrecord
from pydna.opencloning_models import CloningStrategy

product, *_ = golden_gate_assembly([insert1, insert2, vector], [BsaI], circular_only=True)
product.name = 'my_plasmid'
print(product.history())                              # tree of sources and their inputs

cs = CloningStrategy.from_dseqrecords([product])       # the OpenCloning JSON model
Path('my_plasmid.json').write_text(cs.model_dump_json())   # opens in the web app
```

- Digests: `record.cut(EcoRI, SalI)` (the enzymes are `Bio.Restriction` objects; to get one from its name,
  use `Bio.Restriction.AllEnzymes.get('BsaI')`, which raises `ValueError` if there is none. Not
  `parse_restriction_enzymes` in `endpoint_utils`: it raises `HTTPException`).
- PCR: `pydna.amplify.pcr(fwd, rvs, template)` and `pydna.assembly2.pcr_assembly` take `Primer` objects.
- Assembly functions return a list of products: unpack, filter or pick the one you want, and say how
  (for example by comparing with an expected sequence).
- Set `.name` on inputs and products before printing or exporting: the names are what the history shows.
- Helpers for reading and writing files that are not endpoints live in `opencloning.dna_functions`
  (`parse`, `format_sequence_genbank`, `read_dsrecord_from_json`, ...): reuse them instead of rewriting them.
- In the installed pydna the assembly functions are in `pydna.assembly2`; the notebook on master imports
  them from `pydna.assembly`. Check the installed module.

## Where to look for examples

Start with the history notebook, which shows every assembly type followed by `history()` and the
`CloningStrategy` export:
<https://github.com/pydna-group/pydna/blob/master/docs/notebooks/history.ipynb>

The rest of the pydna docs (<https://pydna-group.github.io/pydna/>, sources in `docs/notebooks/` of
<https://github.com/pydna-group/pydna>) have notebooks with worked examples:

- `Restrict_Ligate_Cloning`: restriction digests and ligation
- `PCR`, `primer_design`: amplification and primer design
- `Gibson`: Gibson assembly
- `CRISPR`: CRISPR-Cas9 edits
- `Dseq`, `Dseq_Features`, `Importing_Seqs`: the basics (sequences with overhangs, features, reading files)
- `hackathon_copenhagen_2025`: a tour of `cut`, `pcr`, Gibson and restriction-ligation assembly
- `new_assemblies`: how the assembly functions work (read this when one returns nothing or too much)
- `Example_Restriction`, `Example_Gibson`, `Example_CRISPR`: complete examples

The notebooks that use assembly functions (`history` included) import them from the module
`pydna.assembly`, which is deprecated in the installed pydna: take the idea from them, but import the function from
`pydna.assembly2`, and check its signature first.

Installed pydna source for the API: `python -c "import pydna; print(pydna.__file__)"`; read the
docstrings of the assembly functions in `assembly2.py`.
