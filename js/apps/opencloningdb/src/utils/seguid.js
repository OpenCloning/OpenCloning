import seguid from 'seguid';

// Complement of each base, IUPAC codes included (the "{DNA-extended}" alphabet of seguid)
const COMPLEMENT = {
  A: 'T', T: 'A', G: 'C', C: 'G', R: 'Y', Y: 'R', S: 'S', W: 'W', K: 'M', M: 'K', B: 'V', V: 'B', D: 'H', H: 'D', N: 'N',
};

/**
 * The SEGUID of a sequence as a circular blunt double-stranded DNA (cdseguid), the same as pydna computes for the
 * sequences in OpenCloningDB: case-insensitive, with IUPAC codes. Rejects if the sequence is empty or has other
 * symbols.
 */
export default async function circularSeguid(sequence) {
  const watson = sequence.toUpperCase();
  const crick = [...watson].reverse().map((base) => COMPLEMENT[base] ?? base).join('');
  // seguid rejects empty sequences and those with other symbols ("Invalid sequences")
  return seguid.cdseguid(watson, crick, '{DNA-extended}');
}
