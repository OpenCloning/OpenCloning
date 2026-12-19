import React from 'react';
import { useSelector } from 'react-redux';
import { Alert, Box } from '@mui/material';
import { Visibility as VisibilityIcon } from '@mui/icons-material';
import MainSequenceEditor from './MainSequenceEditor';
import PrimerDesigner from './primers/primer_design/SequenceTabComponents/PrimerDesigner';
import { hiddenKeepMountedSx } from './navigation/TabPanel';

function SequenceTab() {
  const hasMainSequence = useSelector((state) => state.cloning.mainSequenceId !== null);
  return (
    <>
      {!hasMainSequence && (
        <Alert severity="info" sx={{ maxWidth: 600, mx: 'auto', my: 2, textAlign: 'left', alignItems: 'center' }}>
          No sequence selected. In the Cloning tab, click the
          <VisibilityIcon fontSize="small" sx={{ mx: 0.5, verticalAlign: 'middle' }} />
          icon of a sequence to see it here.
        </Alert>
      )}
      <PrimerDesigner />
      {/* Hidden rather than unmounted, so the editor keeps its view settings (an empty editor would show an
      "Untitled Sequence" that cannot be used) */}
      <Box sx={hasMainSequence ? undefined : hiddenKeepMountedSx}>
        <MainSequenceEditor />
      </Box>
    </>
  );
}

export default SequenceTab;
