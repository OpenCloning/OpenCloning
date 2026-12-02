// Sequences annotated with pLannotate (https://github.com/mmcguffi/pLannotate) have a GenBank COMMENT
// "Annotated with pLannotate vX.Y.Z". Their features have the qualifiers database, identity, match_length,
// fragment and, for hits with public ids (swissprot, Rfam), db_xref. pLannotate 2 marks them with
// annotator="pLannotate" and puts the description of the hit in note; pLannotate 1 (and sequences migrated
// from it) used note="pLannotate" as the marker, and had no description.

import { getRangeLength } from '@opencloning/tg-oss-range-utils';
import { featureToGenbankLocationString } from './dnaUtils';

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

const isPlannotateV2Feature = (feature) => (feature.notes?.annotator || []).includes('pLannotate');
const isPlannotateV1Feature = (feature) => (feature.notes?.note || []).includes('pLannotate');

/** Length of a feature in bases: of all its parts if it is a join, across the origin if it wraps. */
const featureLength = (feature, sequenceLength) => (feature.locations?.length > 1 ? feature.locations : [feature])
  .reduce((total, location) => total + getRangeLength(location, sequenceLength), 0);

/** The features of a sequence (teselaJson) found by pLannotate, sorted by position. */
export function getPlannotateHits(teselaJson) {
  const sequenceLength = teselaJson?.sequence?.length;
  return Object.values(teselaJson?.features || {})
    .filter((feature) => isPlannotateV2Feature(feature) || isPlannotateV1Feature(feature))
    .map((feature) => {
      const { id, name, type, start, notes } = feature;
      return {
        id,
        name,
        type,
        location: featureToGenbankLocationString(feature),
        length: featureLength(feature, sequenceLength),
        database: firstValue(notes, 'database'),
        identity: Number(firstValue(notes, 'identity')),
        matchLength: Number(firstValue(notes, 'match_length')),
        fragment: firstValue(notes, 'fragment') === 'True',
        dbXrefs: notes?.db_xref || [],
        // Only pLannotate 2 writes the description of the hit (in note)
        description: isPlannotateV2Feature(feature) ? (notes?.note || []).join(' ') : '',
        start,
      };
    })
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
