import React from 'react';
import { Box, Checkbox, FormControlLabel, Tooltip } from '@mui/material';
import { usePrimerDesign } from './PrimerDesignContext';

/**
 * Tickboxes shown for fragments that are not amplified and come from a restriction
 * enzyme digestion: ticking them pre-populates the spacer of the neighbouring
 * fragments so that the restriction site broken by the digestion is regenerated
 * (see https://github.com/OpenCloning/OpenCloning/issues/86).
 *
 * The fragment must be used in the orientation in which it was digested (which is
 * always the case, since non-amplified fragments are not reverse complemented).
 */
function RestrictionSiteRegenerationControls({ fragmentIndex }) {
  const {
    templateSequenceIds, circularAssembly, setSpacers, restrictionSiteRegeneration,
  } = usePrimerDesign();

  const [regenerate, setRegenerate] = React.useState({ left: false, right: false });
  const options = restrictionSiteRegeneration[fragmentIndex];
  const fragmentCount = templateSequenceIds.length;

  // The spacers of the neighbouring junctions are the ones pre-populated. For linear
  // assemblies, the outermost spacers are added to the non-amplified fragment's own
  // primers, which do not exist, so those sides are not offered.
  const junctions = circularAssembly ? {
    left: (fragmentIndex - 1 + fragmentCount) % fragmentCount,
    right: fragmentIndex,
  } : {
    left: fragmentIndex,
    right: fragmentIndex + 1,
  };
  const sides = {
    left: {
      bases: options.leftSpacer,
      enzyme: options.leftEnzyme,
      offered: options.leftSpacer !== null && (circularAssembly || fragmentIndex > 0),
    },
    right: {
      bases: options.rightSpacer,
      enzyme: options.rightEnzyme,
      offered: options.rightSpacer !== null && (circularAssembly || fragmentIndex < fragmentCount - 1),
    },
  };

  const handleToggle = (side) => (event) => {
    const { checked } = event.target;
    setRegenerate((prev) => ({ ...prev, [side]: checked }));
    setSpacers((current) => current.map(
      (spacer, i) => (i === junctions[side] ? (checked ? sides[side].bases : '') : spacer),
    ));
  };

  return (
    <Box
      sx={{ display: 'flex', flexDirection: 'row', justifyContent: 'center', columnGap: 2, py: 0.25 }}
      className="restriction-site-regeneration"
    >
      {Object.entries(sides).filter(([, { offered }]) => offered).map(([side, { enzyme }]) => (
        <Tooltip
          key={side}
          placement="top"
          title={`The neighbouring primer will add the bases missing to recreate the ${enzyme} site broken by the digestion.`}
        >
          <FormControlLabel
            control={(
              <Checkbox
                data-testid={`regenerate-site-${side}-${fragmentIndex}`}
                checked={regenerate[side]}
                onChange={handleToggle(side)}
                size="small"
              />
            )}
            label={`Regenerate ${side} restriction site (${enzyme})`}
          />
        </Tooltip>
      ))}
    </Box>
  );
}

export default RestrictionSiteRegenerationControls;
