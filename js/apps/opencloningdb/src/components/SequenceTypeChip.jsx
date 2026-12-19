import React from 'react';
import { Box, Typography } from '@mui/material';
import { SEQUENCE_TYPE_LABELS } from '../utils/query_utils';

// The type of a sequence: its name, after a dot in the colour of the type (palette.sequenceType in the theme). The
// name keeps the colour of the text, so that it does not look like a link.
function SequenceTypeChip({ sequenceType, sx, ...rest }) {
  if (!sequenceType) return null;

  const label = SEQUENCE_TYPE_LABELS[sequenceType] ?? sequenceType;
  return (
    <Typography
      variant="body2"
      sx={[{ display: 'inline-flex', alignItems: 'center', gap: '0.4em' }, ...(Array.isArray(sx) ? sx : [sx])]}
      {...rest}
    >
      <Box
        component="span"
        aria-hidden
        sx={{ width: '0.6em', height: '0.6em', borderRadius: '50%', flexShrink: 0, bgcolor: `sequenceType.${sequenceType}` }}
      />
      {label}
    </Typography>
  );
}

export default SequenceTypeChip;
