import React from 'react';
import { Box } from '@mui/material';

// Hides content but keeps it mounted, so it keeps its state. Not display: none, under which the sequence
// editor measures a width of 0 and stays blank once shown again.
export const hiddenKeepMountedSx = {
  visibility: 'hidden',
  position: 'absolute',
  width: '1px',
  height: 0,
  overflow: 'hidden',
};

// Inactive panels are hidden instead of unmounted, so their content keeps its state when switching tabs
function TabPanel({ children, value, index, ...other }) {
  const sx = value === index ? { visibility: 'visible' } : hiddenKeepMountedSx;

  return (
    <Box
      role="tabpanel"
      sx={sx}
      id={`tab-panel-${index}`}
      aria-labelledby={`tab-${index}`}
      {...other}
    >
      {children}
    </Box>
  );
}

export default TabPanel;
