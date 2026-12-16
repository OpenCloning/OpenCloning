---
description: Guide to In-Fusion Cloning in OpenCloning. Learn how to join DNA fragments with short terminal homologies using overlap-based assembly similar to Gibson Assembly.
---

# In-Fusion Cloning

## What is In-Fusion Cloning?

In-Fusion is an overlap-based assembly method that joins DNA fragments sharing short terminal homologies of at least 15bp. The principle is similar to [Gibson Assembly](./gibson.md):

- A 3'→5' exonuclease exposes single-stranded overhangs at the ends of the fragments
- Complementary overhangs anneal
- The product is transformed into bacteria that anneal and repair the fragments, producing a circular plasmid.

## How to plan In-Fusion using OpenCloning

Like any other cloning method, click on the plus icon below a sequence in the `Cloning` tab and select `In-Fusion`. Then, select the sequences to combine in the `Assembly inputs` field. The `Minimal homology length` is 20 bp by default: lower it to 15 if your overlaps are 15 bp long. OpenCloning evaluates adjacent fragments for sufficient homologous overlaps in the intended orientation and proposes valid assemblies.

<!-- TODO: capture an animation of the In-Fusion Cloning workflow (methods/in_fusion.gif) -->

If you need to add overlaps by PCR before assembly, see [Primer design for Gibson assembly](../primer_design.md#primer-design-for-gibson-assembly). The same style of terminal overlaps is used for In‑Fusion.
