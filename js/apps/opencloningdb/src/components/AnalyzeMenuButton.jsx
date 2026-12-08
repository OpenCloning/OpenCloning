import React from 'react';
import { Button, ListItemText, Menu, MenuItem } from '@mui/material';
import { ArrowDropDown as ArrowDropDownIcon } from '@mui/icons-material';
import { SequencingCheckModal } from '@opencloning/opencloningdb';
import { SequenceLink } from './EntityLinks';

const renderSequenceName = (sequence) => <SequenceLink id={sequence.databaseId} name={sequence.name} newTab />;

const menuId = 'analyze-menu';

/** Menu of the analyses of the sequences page, which do not change the database. */
export default function AnalyzeMenuButton() {
  const [anchorEl, setAnchorEl] = React.useState(null);
  const [checkSequencingOpen, setCheckSequencingOpen] = React.useState(false);
  const menuOpen = Boolean(anchorEl);

  return (
    <>
      <Button
        variant="outlined"
        onClick={(event) => setAnchorEl(event.currentTarget)}
        endIcon={<ArrowDropDownIcon />}
        aria-haspopup="true"
        aria-expanded={menuOpen ? 'true' : undefined}
        aria-controls={menuOpen ? menuId : undefined}
        data-testid="analyze-button"
      >
        Analyze
      </Button>
      <Menu id={menuId} anchorEl={anchorEl} open={menuOpen} onClose={() => setAnchorEl(null)}>
        <MenuItem
          onClick={() => {
            setAnchorEl(null);
            setCheckSequencingOpen(true);
          }}
          data-testid="check-sequencing-button"
        >
          <ListItemText
            primary="Check sequencing"
            secondary="Compare sequences in bulk to their sequencing files"
          />
        </MenuItem>
      </Menu>
      <SequencingCheckModal
        open={checkSequencingOpen}
        onClose={() => setCheckSequencingOpen(false)}
        renderSequenceName={renderSequenceName}
      />
    </>
  );
}
