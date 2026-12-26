import React from 'react';
import { useSelector } from 'react-redux';
import { isEqual } from 'lodash-es';
import useBackendHttpClient from '../../../../../hooks/useBackendHttpClient';

/**
 * For fragments that are not amplified and come directly from a restriction enzyme
 * digestion, get the bases that neighbouring fragments' primers must add as spacers
 * to regenerate the restriction sites broken by the digestion (see issue #86).
 *
 * Returns an object keyed by fragment index: `{ [index]: { leftSpacer, rightSpacer,
 * leftEnzyme, rightEnzyme } }`. Fragments for which regeneration does not apply
 * (no digestion parent, type IIS enzymes, intact sites...) are omitted.
 */
export default function useRestrictionSiteRegeneration({ enabled, templateSequenceIds, isAmplified }) {
  const httpClient = useBackendHttpClient();
  const sources = useSelector((state) => state.cloning.sources, isEqual);
  const sequences = useSelector((state) => state.cloning.sequences, isEqual);

  const [regenerationOptions, setRegenerationOptions] = React.useState({});

  React.useEffect(() => {
    let cancelled = false;

    const fetchOptions = async () => {
      const newOptions = {};
      // The source of a sequence has the same id as the sequence
      const digestionFragments = enabled ? templateSequenceIds
        .map((id, index) => {
          const source = sources.find((s) => s.id === id);
          const isDigestion = !isAmplified[index]
            && source?.type === 'RestrictionEnzymeDigestionSource'
            && (source.left_edge !== null || source.right_edge !== null);
          return isDigestion ? { source, index } : null;
        })
        .filter((x) => x !== null) : [];
      for (const { source, index } of digestionFragments) {
        const parentSequence = sequences.find((s) => s.id === source.input[0].sequence);
        if (parentSequence === undefined) continue;
        try {
          // Errors are ignored: the tickboxes are simply not shown
          const resp = await httpClient.post(
            'primer_design/restriction_site_regeneration_spacers',
            { source, sequences: [parentSequence] },
          );
          const { left_spacer: leftSpacer, right_spacer: rightSpacer } = resp.data;
          if (leftSpacer === null && rightSpacer === null) continue;
          newOptions[index] = {
            leftSpacer,
            rightSpacer,
            leftEnzyme: source.left_edge?.restriction_enzyme,
            rightEnzyme: source.right_edge?.restriction_enzyme,
          };
        } catch {
          // Backend errors mean regeneration is not offered for this fragment
        }
      }
      if (!cancelled) {
        setRegenerationOptions(newOptions);
      }
    };
    fetchOptions();
    return () => { cancelled = true; };
  }, [enabled, httpClient, templateSequenceIds, isAmplified, sources, sequences]);

  return regenerationOptions;
}
