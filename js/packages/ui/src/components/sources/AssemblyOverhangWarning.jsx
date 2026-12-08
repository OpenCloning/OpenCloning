import React from 'react';
import { useSelector } from 'react-redux';
import { Alert } from '@mui/material';
import { isEqual } from 'lodash-es';
import { getInputsWithTrimmedOverhangs } from '@opencloning/store/cloning_utils';

// Warns that the overhangs of some of the assembly inputs will be chewed back by the
// assembly algorithm (5' overhangs in Gibson assembly, 3' overhangs in In-Fusion), so the
// user is not surprised by a product that does not contain them.
function AssemblyOverhangWarning({ sourceId }) {
  const trimmedInputs = useSelector((state) => getInputsWithTrimmedOverhangs(state, sourceId), isEqual);

  if (trimmedInputs.length === 0) { return null; }

  return (
    <Alert severity="warning" className="overhang-warning">
      {trimmedInputs.map(({ id, name, overhangType, nbOverhangs }) => (
        <div key={id}>
          {`The ${overhangType} ${nbOverhangs > 1 ? 'overhangs' : 'overhang'} of sequence ${id} (${name}) will be trimmed.`}
        </div>
      ))}
    </Alert>
  );
}

export default AssemblyOverhangWarning;
