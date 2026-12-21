import React from 'react';
import SelectFromListDialog from './SelectFromListDialog';

const examples = [
  {
    title: 'Arabidopsis CRISPR-HDR genome editing',
    link: 'arabidopsis_CRISPR_HDR.zip',
    subtitle: 'CRISPR-HDR edit of an Arabidopsis locus, with mock sequencing files to verify it',
  },
  {
    title: 'Gibson assembly',
    link: 'gibson_assembly.json',
    subtitle: 'The S. pombe ase1 gene into the pREP42-MCS+ vector',
  },
  {
    title: 'Golden gate assembly',
    link: 'golden_gate.json',
    subtitle: 'The S. pombe pkl1 CDS with an N-terminal Venus tag, using the MoClo YTK kit',
  },
  {
    title: 'Integration of cassette by homologous recombination',
    link: 'homologous_recombination.json',
    subtitle: 'Deletion of the ase1 ORF in S. pombe',
  },
  {
    title: 'Restriction + ligation assembly (v1)',
    link: 'restriction_ligation_assembly.json',
    subtitle: 'A PCR product into a plasmid with AscI and SalI, in a single step',
  },
  {
    title: 'Restriction + ligation assembly (v2)',
    link: 'restriction_then_ligation.json',
    subtitle: 'The same cloning, as two digestions and a ligation',
  },
  {
    title: 'Templateless PCR',
    link: 'templateless_PCR.json',
    subtitle: 'Two oligos hybridized, then extended by a polymerase',
  },
  {
    title: 'CRISPR HDR',
    link: 'crispr_hdr.json',
    subtitle: 'Replacing part of the S. pombe ase1 ORF with a 3xHA tag',
  },
  {
    title: 'Gateway cloning',
    link: 'gateway.json',
    subtitle: 'E. coli lacZ into an entry clone, then into an expression clone',
  },
  {
    title: 'Annotate features with pLannotate',
    link: 'plannotate.json',
    subtitle: 'Find the features of a plasmid with pLannotate',
  },
  {
    title: 'Cre/Lox recombination',
    link: 'cre_lox_recombination.json',
    subtitle: 'Recombination between lox sites',
  },
].sort((a, b) => a.title.localeCompare(b.title)).map((example) => ({ ...example, key: example.link }));

function SelectExampleDialog({ onClose, open }) {
  return (
    <SelectFromListDialog
      open={open}
      onClose={(example) => onClose(example ? `${import.meta.env.BASE_URL}examples/${example.link}` : '')}
      title="Load an example"
      items={examples}
      className="load-example-dialog"
      itemClassName="load-example-item"
    />
  );
}

export default SelectExampleDialog;
