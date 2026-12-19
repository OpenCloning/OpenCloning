import { List, ListItem, ListItemText } from '@mui/material';
import React from 'react';
import { useSelector } from 'react-redux';
import { isEqual } from 'lodash-es';
import InfoDialog from '../common/InfoDialog';

function VersionDialog({ open, setOpen }) {
  const { backendVersion, schemaVersion, frontendVersion } = useSelector(({ cloning }) => cloning.appInfo, isEqual);

  return (
    <InfoDialog
      open={open}
      onClose={() => setOpen(false)}
      title="App version"
      className="version-dialog"
    >
      <List>
        <ListItem>
          <ListItemText primary="Frontend" secondary={frontendVersion || 'N.A.'} />
        </ListItem>
        <ListItem>
          <ListItemText primary="Backend" secondary={backendVersion || 'N.A.'} />
        </ListItem>
        <ListItem>
          <ListItemText primary="Schema" secondary={schemaVersion || 'N.A.'} />
        </ListItem>
      </List>
    </InfoDialog>
  );
}

export default VersionDialog;
