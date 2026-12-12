import React from 'react';
import { Box, Button, Stack, Tooltip, Typography } from '@mui/material';
import { HelpOutlined as HelpOutlinedIcon } from '@mui/icons-material';
import error2String from '@opencloning/utils/error2String';
import useCloningAlerts from '../../hooks/useCloningAlerts';
import { tours, startTour } from '../../tours';
import SelectFromListDialog from './SelectFromListDialog';

// Set in localStorage when the user has opened the tours, or asked not to see the hint again. It stays in
// the browser: it is not a cookie, and it is never sent to a server.
export const TOURS_HINT_DISMISSED_KEY = 'opencloning-tours-hint-dismissed';

// localStorage throws when the browser blocks it: then the hint is not shown, rather than on every visit
function hintDismissed() {
  try {
    return window.localStorage.getItem(TOURS_HINT_DISMISSED_KEY) !== null;
  } catch {
    return true;
  }
}

function dismissHint() {
  try {
    window.localStorage.setItem(TOURS_HINT_DISMISSED_KEY, 'true');
  } catch {
    // The hint is hidden until the page is reloaded
  }
}

// Pixels of the tab that are off screen until the user hovers it (or focuses it with the keyboard)
const HIDDEN_WIDTH = 16;

const tabSx = (theme) => ({
  position: 'fixed',
  left: 0,
  top: '50%',
  zIndex: theme.zIndex.speedDial,
  minWidth: 0,
  // The icon and the label are in the part that is on screen
  pl: `${HIDDEN_WIDTH + 4}px`,
  pr: 0.5,
  py: 1.5,
  borderRadius: `0 ${theme.shape.borderRadius * 2}px ${theme.shape.borderRadius * 2}px 0`,
  boxShadow: theme.shadows[3],
  transform: `translate(-${HIDDEN_WIDTH}px, -50%)`,
  transition: theme.transitions.create(['transform', 'box-shadow']),
  '&:hover, &.Mui-focusVisible': {
    transform: 'translate(0, -50%)',
    boxShadow: theme.shadows[6],
  },
});

/**
 * A tab on the left edge of the page that opens the list of guided tours. On a first visit, a hint next to it
 * invites the user to take a tour, until they open the tours or dismiss the hint.
 */
function ToursSideTab() {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [showHint, setShowHint] = React.useState(() => !hintDismissed());
  const { addAlert } = useCloningAlerts();

  const hideHint = () => {
    dismissHint();
    setShowHint(false);
  };

  const openDialog = () => {
    hideHint();
    setDialogOpen(true);
  };

  const onDialogClose = async (tour) => {
    setDialogOpen(false);
    if (!tour) {
      return;
    }
    try {
      await startTour(tour);
    } catch (e) {
      console.error(e);
      addAlert({ message: `Could not start the tour: ${error2String(e)}`, severity: 'error' });
    }
  };

  const hint = (
    <Box className="tours-hint" sx={{ p: 0.5 }}>
      <Typography>First time here? Take a guided tour of OpenCloning.</Typography>
      <Stack direction="row" spacing={1} sx={{ mt: 1, justifyContent: 'flex-end' }}>
        <Button size="small" color="inherit" onClick={hideHint}>Don&apos;t show again</Button>
        <Button size="small" variant="contained" onClick={openDialog}>Show tours</Button>
      </Stack>
    </Box>
  );

  return (
    <>
      <Tooltip
        title={hint}
        open={showHint && !dialogOpen}
        placement="right"
        disableHoverListener
        disableFocusListener
        disableTouchListener
      >
        <Button
          className="tours-side-tab"
          variant="contained"
          aria-label="Guided tours"
          onClick={openDialog}
          sx={tabSx}
        >
          <Stack spacing={1} sx={{ alignItems: 'center' }}>
            <HelpOutlinedIcon fontSize="small" />
            <Box component="span" sx={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)', textTransform: 'none' }}>
              Guided tours
            </Box>
          </Stack>
        </Button>
      </Tooltip>
      <SelectFromListDialog
        open={dialogOpen}
        onClose={onDialogClose}
        title="Guided tours"
        items={tours.map((tour) => ({ ...tour, key: tour.id }))}
        className="tours-dialog"
        itemClassName="tours-dialog-item"
      />
    </>
  );
}

export default ToursSideTab;
