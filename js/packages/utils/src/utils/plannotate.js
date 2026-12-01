// Sequences annotated with pLannotate (https://github.com/mmcguffi/pLannotate) have a GenBank COMMENT
// "Annotated with pLannotate vX.Y.Z", and their features have the qualifiers note="pLannotate", database,
// identity, match_length, fragment and, for hits with public ids (swissprot, Rfam), db_xref.

const PLANNOTATE_COMMENT = /Annotated with pLannotate(?: v(\S+))?/;

/**
 * The pLannotate version if the sequence (teselaJson) was annotated with pLannotate, '' if the version is
 * unknown, and null if it was not annotated with pLannotate.
 */
export function getPlannotateVersion(teselaJson) {
  for (const comment of teselaJson?.comments || []) {
    const match = String(comment).match(PLANNOTATE_COMMENT);
    if (match) {
      return match[1] || '';
    }
  }
  return null;
}

const firstValue = (notes, key) => (notes?.[key] || [])[0];

/** The features of a sequence (teselaJson) found by pLannotate, sorted by position. */
export function getPlannotateHits(teselaJson) {
  return Object.values(teselaJson?.features || {})
    .filter((feature) => (feature.notes?.note || []).includes('pLannotate'))
    .map(({ id, name, type, start, end, strand, notes }) => ({
      id,
      name,
      type,
      // teselaJson positions are 0-based and inclusive, GenBank ones 1-based
      location: `${start + 1}..${end + 1}`,
      strand,
      database: firstValue(notes, 'database'),
      identity: Number(firstValue(notes, 'identity')),
      matchLength: Number(firstValue(notes, 'match_length')),
      fragment: firstValue(notes, 'fragment') === 'True',
      dbXrefs: notes?.db_xref || [],
      start,
    }))
    .sort((a, b) => a.start - b.start);
}

const DB_XREF_LINKS = [
  [/^UniProtKB\/Swiss-Prot:(.+)$/, (id) => `https://www.uniprot.org/uniprotkb/${encodeURIComponent(id)}`],
  [/^RFAM:(.+)$/, (id) => `https://rfam.org/family/${encodeURIComponent(id)}`],
];

/** The url of a db_xref of a pLannotate hit (UniProt or Rfam), or null. */
export function dbXrefLink(dbXref) {
  for (const [pattern, url] of DB_XREF_LINKS) {
    const match = dbXref.match(pattern);
    if (match) {
      return url(match[1]);
    }
  }
  return null;
}
