// Sequences whose primers were mapped with the annotate/primer_binding_sites endpoint have a primer_bind
// feature for every binding site, with the whole sequence of the primer in /note="sequence: ..." (which the
// parser puts in bases) and the properties of the site in the qualifier opencloning_primer_mapping, e.g.
// "mismatches:0; tm:62.0; primer_tm:62.0; gc_content:45.8". tm (of the stretch that is bound) is left out
// where it cannot be computed. The value can be wrapped in the GenBank file, so whitespace is not reliable.

import { getRangeLength } from '@opencloning/tg-oss-range-utils';
import { featureToGenbankLocationString } from './dnaUtils';

export const PRIMER_MAPPING_QUALIFIER = 'opencloning_primer_mapping';

const toNumber = (value) => (value === undefined ? null : Number(value));

/** The properties of a binding site, from the value of its opencloning_primer_mapping qualifier. */
export function parsePrimerMapping(value) {
  const properties = Object.fromEntries(String(value).split(';')
    .map((item) => item.replace(/\s/g, '').split(':'))
    .filter(([key]) => key));
  return {
    mismatches: toNumber(properties.mismatches),
    tm: toNumber(properties.tm),
    primerTm: toNumber(properties.primer_tm),
    gcContent: toNumber(properties.gc_content),
  };
}

const isPrimerMappingFeature = (feature) => Boolean(feature.notes?.[PRIMER_MAPPING_QUALIFIER]?.length);

/** Length of a feature in bases: of all its parts if it is a join, across the origin if it wraps. */
const featureLength = (feature, sequenceLength) => (feature.locations?.length > 1 ? feature.locations : [feature])
  .reduce((total, location) => total + getRangeLength(location, sequenceLength), 0);

/** The binding sites of a sequence (teselaJson) found by mapping primers, sorted by position. */
export function getPrimerMappingSites(teselaJson) {
  const sequenceLength = teselaJson?.sequence?.length;
  // The parser puts primer_bind features in primers, other parsers may leave them in features
  const features = [...Object.values(teselaJson?.primers || {}), ...Object.values(teselaJson?.features || {})];
  return features
    .filter(isPrimerMappingFeature)
    .map((feature) => {
      const { id, name, start, notes, bases } = feature;
      return {
        id,
        name,
        location: featureToGenbankLocationString(feature),
        forward: feature.strand !== -1,
        annealingLength: featureLength(feature, sequenceLength),
        primerLength: bases ? bases.length : null,
        ...parsePrimerMapping(notes[PRIMER_MAPPING_QUALIFIER][0]),
        start,
      };
    })
    .sort((a, b) => a.start - b.start);
}
