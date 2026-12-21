import React from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';

/**
 * A dialog that only shows information: a title, its content and a Close button. For a dialog where the user
 * fills in or confirms something, use FormDialog.
 *
 * @param {Function} onClose - called by the Close button, Escape and clicks outside the dialog
 * @param {Object} [contentSx] - sx of the DialogContent
 * Other props (className, maxWidth, fullWidth, data-testid...) go to the Dialog.
 */
export default function InfoDialog({ open, onClose, title, contentSx, children, ...dialogProps }) {
  return (
    <Dialog open={open} onClose={onClose} {...dialogProps}>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent sx={contentSx}>{children}</DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}
