import { describe, expect, it } from 'vitest';
import { convertToTeselaJson } from './readNwrite';
import { jsonToGenbank } from '@opencloning/tg-oss-bio-parsers';
import { getPrimerMappingSites, removePrimerMappingFeatures } from './primerMapping';

const genbankSequence = (features) => convertToTeselaJson({
  id: 1,
  type: 'TextFileSequence',
  sequence_file_format: 'genbank',
  file_content: `LOCUS       seq                       30 bp    DNA     circular UNK 01-JAN-1980
FEATURES             Location/Qualifiers
${features}ORIGIN
        1 cccgtaaaaa cgtttttggg ggacgtaaaa
//`,
});

// As the backend writes them
const mappedSequence = genbankSequence(`     primer_bind     complement(join(23..26,1..5))
                     /label="origin_spanner"
                     /note="sequence: TTTACGGGACGT"
                     /annotator="OpenCloning primer mapping"
                     /mismatches="1"
                     /tm="30.2"
                     /primer_tm="40.5"
                     /gc_content="66.7"
     primer_bind     3..17
                     /label="internal"
                     /note="sequence: CGTAAAAACGTTTTT"
                     /annotator="OpenCloning primer mapping"
                     /mismatches="2"
                     /primer_tm="45.1"
                     /gc_content="26.7"
     primer_bind     6..10
                     /label="not_mapped"
     misc_feature    1..4
                     /label="other"
                     /annotator="pLannotate"
`);

describe('getPrimerMappingSites', () => {
  it('returns only the features added by the primer mapping, sorted by position', () => {
    const sites = getPrimerMappingSites(mappedSequence);
    expect(sites.map((s) => s.name)).toEqual(['internal', 'origin_spanner']);
  });
  it('reads the location, strand and lengths of each site', () => {
    const [internal, originSpanner] = getPrimerMappingSites(mappedSequence);
    expect(internal).toMatchObject({
      location: '3..17',
      forward: true,
      annealingLength: 15,
      primerLength: 15,
      mismatches: 2,
      tm: null,
      primerTm: 45.1,
      gcContent: 26.7,
    });
    expect(originSpanner).toMatchObject({
      location: 'complement(join(23..26,1..5))',
      forward: false,
      annealingLength: 9,
      primerLength: 12,
      mismatches: 1,
      tm: 30.2,
      primerTm: 40.5,
      gcContent: 66.7,
    });
  });
  it('returns nothing for sequences without mapped primers', () => {
    expect(getPrimerMappingSites(genbankSequence(`     misc_feature    1..4
                     /label="other"
`))).toEqual([]);
    expect(getPrimerMappingSites(undefined)).toEqual([]);
  });
});

describe('removePrimerMappingFeatures', () => {
  const names = (teselaJson) => [...Object.values(teselaJson.primers), ...Object.values(teselaJson.features)]
    .map((f) => f.name).sort();

  it('removes only the features added by the primer mapping', () => {
    const output = removePrimerMappingFeatures(mappedSequence);
    expect(getPrimerMappingSites(output)).toEqual([]);
    expect(names(output)).toEqual(['not_mapped', 'other']);
    expect(output.sequence).toBe(mappedSequence.sequence);
  });
  it('keeps the rest of the sequence when written back to GenBank', () => {
    const fileContent = jsonToGenbank(removePrimerMappingFeatures(mappedSequence));
    const output = convertToTeselaJson({ id: 1, sequence_file_format: 'genbank', file_content: fileContent });
    expect(names(output)).toEqual(['not_mapped', 'other']);
    expect(output.sequence).toBe(mappedSequence.sequence);
    expect(output.circular).toBe(true);
    expect(fileContent).not.toContain('OpenCloning primer mapping');
    expect(fileContent).toContain('/annotator="pLannotate"');
  });
});
