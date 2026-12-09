import { describe, expect, it } from 'vitest';
import { convertToTeselaJson } from './readNwrite';
import { getPrimerMappingSites, parsePrimerMapping } from './primerMapping';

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

// As the backend writes them: the value of the qualifier wrapped after a separator
const mappedSequence = genbankSequence(`     primer_bind     complement(join(23..26,1..5))
                     /label="origin_spanner"
                     /note="sequence: TTTACGGGACGT"
                     /opencloning_primer_mapping="mismatches:1; tm:30.2;
                     primer_tm:40.5; gc_content:66.7"
     primer_bind     3..17
                     /label="internal"
                     /note="sequence: CGTAAAAACGTTTTT"
                     /opencloning_primer_mapping="mismatches:2; primer_tm:45.1;
                     gc_content:26.7"
     primer_bind     6..10
                     /label="not_mapped"
     misc_feature    1..4
                     /label="other"
`);

describe('parsePrimerMapping', () => {
  it('parses all the properties', () => {
    expect(parsePrimerMapping('mismatches:0; tm:62.0; primer_tm:62.5; gc_content:45.8')).toEqual({
      mismatches: 0, tm: 62, primerTm: 62.5, gcContent: 45.8,
    });
  });
  it('ignores whitespace, wherever the value was wrapped', () => {
    const expected = { mismatches: 0, tm: 62, primerTm: 62.5, gcContent: 45.8 };
    expect(parsePrimerMapping('mismatches:0;tm:62.0;primer_tm:62.5;gc_content:45.8')).toEqual(expected);
    expect(parsePrimerMapping('mismatches:0; tm:62.0; primer_tm :62.5; gc_content:45.8')).toEqual(expected);
  });
  it('gives null for the properties that are missing', () => {
    expect(parsePrimerMapping('mismatches:2; primer_tm:62.5; gc_content:45.8').tm).toBeNull();
  });
});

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
