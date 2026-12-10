// Sequences whose primers were mapped with the annotate/primer_binding_sites endpoint have a primer_bind
// feature for every binding site, marked with annotator="OpenCloning primer mapping" (like the features of
// pLannotate), with the whole sequence of the primer in /note="sequence: ..." (which the parser puts in bases)
// and the properties of the site in the qualifiers mismatches, tm, primer_tm and gc_content. tm (of the
// stretch that is bound) is left out where it cannot be computed.

import { featureLength, featureToGenbankLocationString } from './dnaUtils';

export const PRIMER_MAPPING_ANNOTATOR = 'OpenCloning primer mapping';

const firstValue = (notes, key) => (notes?.[key] || [])[0];

const numberOrNull = (notes, key) => {
  const value = firstValue(notes, key);
  return value === undefined ? null : Number(value);
};

const isPrimerMappingFeature = (feature) => (feature.notes?.annotator || []).includes(PRIMER_MAPPING_ANNOTATOR);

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
        mismatches: numberOrNull(notes, 'mismatches'),
        tm: numberOrNull(notes, 'tm'),
        primerTm: numberOrNull(notes, 'primer_tm'),
        gcContent: numberOrNull(notes, 'gc_content'),
        start,
      };
    })
    .sort((a, b) => a.start - b.start);
}

const withoutPrimerMappingFeatures = (features) => Object.fromEntries(
  Object.entries(features || {}).filter(([, feature]) => !isPrimerMappingFeature(feature)),
);

/** The sequence (teselaJson) without the features added by mapping primers. The other features are kept. */
export function removePrimerMappingFeatures(teselaJson) {
  return {
    ...teselaJson,
    primers: withoutPrimerMappingFeatures(teselaJson.primers),
    features: withoutPrimerMappingFeatures(teselaJson.features),
  };
}
