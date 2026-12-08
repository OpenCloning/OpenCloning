import circularSeguid from './seguid';

const RANDOM_60 = 'GCTAAAGACAATTACATAACATACACGTCAGCACGAAACTTGTTGGCCCAGTGTGAATCG';
const reverseComplement = (sequence) => [...sequence].reverse()
  .map((base) => ({ A: 'T', T: 'A', G: 'C', C: 'G' })[base]).join('');

describe('circularSeguid', () => {
  // Expected values from pydna: Dseq(sequence, circular=True).seguid()
  it('is the cdseguid that pydna computes', async () => {
    const cases = {
      ACGT: 'cdseguid=FPz6SYzrWB7axUL7dA0IsDBE-do',
      acgtTTGAC: 'cdseguid=U-FUORm8sEZ7eYEf_IeNbPyQQ3I',
      ATGNNNRYKMSWBDHVGCA: 'cdseguid=vyz34jfRIt3ItRoGoKWiFsSBwwM',
      A: 'cdseguid=ydezQsYTZgUCcb3-adxMaq_Xf8g',
      GGATCCAAAGGATCC: 'cdseguid=-ZdumNBhrPyHujbNl-wHuf3QhKY',
      // Gaps are accepted, as in pydna
      'ACG-T': 'cdseguid=Mi0vr4zCoa9bMGytNgDqFAUikOA',
      [RANDOM_60]: 'cdseguid=LgHXfFOI8IuqRv-545xPKTJ8wk8',
    };
    await Promise.all(Object.entries(cases).map(async ([sequence, expected]) => {
      expect(await circularSeguid(sequence)).to.equal(expected);
    }));
  });

  it('is the same for any rotation and for the reverse complement', async () => {
    const expected = 'cdseguid=LgHXfFOI8IuqRv-545xPKTJ8wk8';
    expect(await circularSeguid(RANDOM_60.slice(17) + RANDOM_60.slice(0, 17))).to.equal(expected);
    expect(await circularSeguid(reverseComplement(RANDOM_60))).to.equal(expected);
    expect(await circularSeguid(RANDOM_60.toLowerCase())).to.equal(expected);
  });

  it('rejects empty sequences and other symbols', async () => {
    await expect(circularSeguid('')).rejects.toThrow('Invalid sequences');
    await expect(circularSeguid('ACGU')).rejects.toThrow('Invalid sequences');
  });
});
