import React from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';
import { AutoFixHigh as AutoFixHighIcon } from '@mui/icons-material';

/** A dialog with the summary of an annotation of a sequence, usually a table. */
export function AnnotationSummaryDialog({ title, open, onClose, className, children }) {
  return (
    <Dialog fullWidth maxWidth="lg" open={open} onClose={onClose} className={className}>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>{children}</DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

/**
 * A tinted footer of a source, to set the annotation of its output apart from the text that says how the
 * sequence was made: a line that describes it (children), a button to see its summary and any other actions.
 * renderDialog gets { open, onClose } and is only called while the dialog is open.
 */
function AnnotationSummary({ className, renderDialog, actions = null, children }) {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  return (
    <Box className={className} sx={{ mt: 1, px: 1, py: 0.5, borderRadius: 1, bgcolor: 'action.hover' }}>
      <Typography variant="body2" color="text.secondary">
        <AutoFixHighIcon fontSize="inherit" sx={{ verticalAlign: 'middle', mr: 0.5 }} />
        {children}
      </Typography>
      <Button size="small" onClick={() => setDialogOpen(true)}>See summary</Button>
      {actions}
      {dialogOpen && renderDialog({ open: dialogOpen, onClose: () => setDialogOpen(false) })}
    </Box>
  );
}

export default AnnotationSummary;
