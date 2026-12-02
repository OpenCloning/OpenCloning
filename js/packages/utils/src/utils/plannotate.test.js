import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { convertToTeselaJson } from './readNwrite';
import { dbXrefLink, getPlannotateHits, getPlannotateVersion } from './plannotate';

const examplePath = path.resolve(__dirname, '../../../../apps/opencloning/public/examples/plannotate.json');
const annotatedSequence = convertToTeselaJson(JSON.parse(fs.readFileSync(examplePath, 'utf8')).sequences[0]);

const plainSequence = convertToTeselaJson({
  id: 1,
  type: 'TextFileSequence',
  sequence_file_format: 'genbank',
  file_content: `LOCUS       seq                        8 bp    DNA     linear   UNK 01-JAN-1980
FEATURES             Location/Qualifiers
     misc_feature    1..4
                     /label="not_plannotate"
ORIGIN
        1 acgtacgt
//`,
});

// pLannotate 2: features marked with annotator, the description of the hit in note, and db_xref
const plannotateV2Sequence = convertToTeselaJson({
  id: 2,
  type: 'TextFileSequence',
  sequence_file_format: 'genbank',
  file_content: `LOCUS       plasmid                   20 bp    DNA     linear   SYN 01-DEC-2026
COMMENT     Annotated with pLannotate v2.0.0
FEATURES             Location/Qualifiers
     ncRNA           complement(2..10)
                     /note="RNAI"
                     /label="RNAI"
                     /annotator="pLannotate"
                     /database="Rfam"
                     /identity="100.0"
                     /match_length="102.9"
                     /fragment="False"
                     /other="ncRNA"
                     /db_xref="RFAM:RF00106"
     misc_feature    12..15
                     /note="added by hand"
                     /label="not_plannotate"
ORIGIN
        1 acgtacgtac gtacgtacgt
//`,
});

describe('getPlannotateVersion', () => {
  it('reads the version from the comment', () => {
    expect(getPlannotateVersion(annotatedSequence)).toBe('1.2.2');
  });
  it('returns null for sequences not annotated with pLannotate', () => {
    expect(getPlannotateVersion(plainSequence)).toBeNull();
    expect(getPlannotateVersion({})).toBeNull();
  });
  it('returns an empty string if the version is not in the comment', () => {
    expect(getPlannotateVersion({ comments: ['Annotated with pLannotate'] })).toBe('');
  });
});

describe('getPlannotateHits', () => {
  it('lists the features found by pLannotate, sorted by position', () => {
    const hits = getPlannotateHits(annotatedSequence);
    expect(hits).toHaveLength(15);
    expect(hits.map((h) => h.start)).toEqual([...hits.map((h) => h.start)].sort((a, b) => a - b));

    const kanR = hits.find((h) => h.name === 'KanR');
    expect(kanR).toMatchObject({
      type: 'CDS', location: '2751..3560', length: 810, database: 'snapgene', identity: 100, matchLength: 100,
      fragment: false, dbXrefs: [],
    });
    expect(hits.find((h) => h.name === 'MRL1 (fragment)')).toMatchObject({
      database: 'swissprot', fragment: true, dbXrefs: ['UniProtKB/Swiss-Prot:Q75BD5'],
    });
    expect(hits.find((h) => h.name === 'RNAI').dbXrefs).toEqual(['RFAM:RF00106']);
  });
  it('finds the features of pLannotate 2 by annotator, with their description', () => {
    expect(getPlannotateVersion(plannotateV2Sequence)).toBe('2.0.0');
    expect(getPlannotateHits(plannotateV2Sequence)).toEqual([
      expect.objectContaining({
        name: 'RNAI', location: 'complement(2..10)', length: 9, database: 'Rfam', identity: 100, matchLength: 102.9,
        fragment: false, dbXrefs: ['RFAM:RF00106'], description: 'RNAI',
      }),
    ]);
  });
  it('has no description for pLannotate 1 features (note="pLannotate")', () => {
    const hits = getPlannotateHits(annotatedSequence);
    expect(hits.every((h) => h.description === '')).toBe(true);
  });
  it('gives the length of features that cross the origin', () => {
    const circular = {
      sequence: 'acgtacgtac',
      circular: true,
      features: { f: { id: 'f', name: 'f', start: 8, end: 1, notes: { annotator: ['pLannotate'] } } },
    };
    expect(getPlannotateHits(circular)[0]).toMatchObject({ location: '9..2', length: 4 });
  });
  it('ignores features not found by pLannotate', () => {
    expect(getPlannotateHits(plainSequence)).toEqual([]);
    expect(getPlannotateHits({})).toEqual([]);
  });
});

describe('dbXrefLink', () => {
  it('links UniProt and Rfam ids', () => {
    expect(dbXrefLink('UniProtKB/Swiss-Prot:Q75BD5')).toBe('https://www.uniprot.org/uniprotkb/Q75BD5');
    expect(dbXrefLink('RFAM:RF00106')).toBe('https://rfam.org/family/RF00106');
  });
  it('encodes the id and returns null for other databases', () => {
    expect(dbXrefLink('UniProtKB/Swiss-Prot:../x')).toBe('https://www.uniprot.org/uniprotkb/..%2Fx');
    expect(dbXrefLink('GeneID:2543372')).toBeNull();
  });
});
