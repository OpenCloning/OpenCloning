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
      type: 'CDS', location: '2751..3560', strand: 1, database: 'snapgene', identity: 100, matchLength: 100,
      fragment: false, dbXrefs: [],
    });
    expect(hits.find((h) => h.name === 'MRL1 (fragment)')).toMatchObject({
      database: 'swissprot', fragment: true, dbXrefs: ['UniProtKB/Swiss-Prot:Q75BD5'],
    });
    expect(hits.find((h) => h.name === 'RNAI').dbXrefs).toEqual(['RFAM:RF00106']);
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
