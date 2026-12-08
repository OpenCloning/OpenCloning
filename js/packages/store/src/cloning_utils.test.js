import { it, describe } from 'vitest';
import { getInputsWithTrimmedOverhangs, pcrPrimerPositionsInInput } from './cloning_utils';

// Template sequence fwd
const source1 = {
  type: 'PCRSource',
  input: [
    {
      sequence: 1,
      left_location: null,
      right_location: '1..6',
      reverse_complemented: false,
    },
    {
      sequence: 2,
      left_location: 'join(21..23,1..3)',
      right_location: '10..15',
      reverse_complemented: false,
    },
    {
      sequence: 1,
      left_location: '1..6',
      right_location: null,
      reverse_complemented: true,
    },
  ],
};

// Template sequence rvs
const source2 = {
  type: 'PCRSource',
  input: [
    {
      sequence: 1,
      left_location: null,
      right_location: '1..7',
      reverse_complemented: false,
    },
    {
      sequence: 4,
      left_location: 'join(21..23,1..4)',
      right_location: '10..15',
      reverse_complemented: true,
    },
    {
      sequence: 2,
      left_location: '1..6',
      right_location: null,
      reverse_complemented: true,
    },
  ],
};

describe('test pcrPrimerPositionsInInput', () => {
  it('test normal case', () => {
    const primerPos1 = pcrPrimerPositionsInInput(source1, { size: 23 });
    expect(primerPos1).toEqual([{ start: 20, end: 2, strand: 1 }, { start: 9, end: 14, strand: -1 }]);

    const primerPos2 = pcrPrimerPositionsInInput(source2, { size: 23 });
    expect(primerPos2).toEqual([{ end: 2, start: 19, strand: -1 }, { end: 13, start: 8, strand: 1 }]);
  });
  it('raises error if source is not a PCRSource', () => {
    const source = { type: 'dummy' };
    expect(() => pcrPrimerPositionsInInput(source, { size: 23 })).toThrow('Source is not a PCRSource');
  });
});

describe('test getInputsWithTrimmedOverhangs', () => {
  // Sequence 1 has a 5' overhang on one end, sequence 2 two 3' overhangs, sequence 3 is blunt
  const makeState = (sourceType) => ({
    cloning: {
      sources: [{ id: 4, type: sourceType, input: [{ sequence: 1 }, { sequence: 2 }, { sequence: 3 }] }],
      sequences: [
        { id: 1, overhang_crick_3prime: -4, overhang_watson_3prime: 0 },
        { id: 2, overhang_crick_3prime: 2, overhang_watson_3prime: 3 },
        { id: 3, overhang_crick_3prime: 0, overhang_watson_3prime: 0 },
      ],
      teselaJsonCache: { 1: { name: 'seq1' }, 2: { name: 'seq2' }, 3: { name: 'seq3' } },
    },
  });

  it('returns the inputs with 5\' overhangs for Gibson assembly', () => {
    expect(getInputsWithTrimmedOverhangs(makeState('GibsonAssemblySource'), 4)).toEqual([
      { id: 1, name: 'seq1', overhangType: "5'", nbOverhangs: 1 },
    ]);
  });
  it('returns the inputs with 3\' overhangs for In-Fusion', () => {
    expect(getInputsWithTrimmedOverhangs(makeState('InFusionSource'), 4)).toEqual([
      { id: 2, name: 'seq2', overhangType: "3'", nbOverhangs: 2 },
    ]);
  });
  it('returns nothing for assemblies that do not trim overhangs', () => {
    ['OverlapExtensionPCRLigationSource', 'InVivoAssemblySource', 'LigationSource'].forEach((sourceType) => {
      expect(getInputsWithTrimmedOverhangs(makeState(sourceType), 4)).toEqual([]);
    });
  });
  it('ignores sequences without overhang info (e.g. templates)', () => {
    const state = makeState('GibsonAssemblySource');
    state.cloning.sequences = [{ id: 1, type: 'TemplateSequence' }];
    state.cloning.sources[0].input = [{ sequence: 1 }];
    expect(getInputsWithTrimmedOverhangs(state, 4)).toEqual([]);
  });
});
