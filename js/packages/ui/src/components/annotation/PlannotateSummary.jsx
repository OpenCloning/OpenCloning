import React from 'react';
import {
  Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Table, TableBody, TableCell, TableHead, TableRow,
  Typography,
} from '@mui/material';
import { AutoFixHigh as AutoFixHighIcon } from '@mui/icons-material';
import { useSelector } from 'react-redux';
import { dbXrefLink, getPlannotateHits, getPlannotateVersion } from '@opencloning/utils/plannotate';
import ExternalLink from '../common/ExternalLink';

function DbXref({ dbXref }) {
  const link = dbXrefLink(dbXref);
  return link ? <ExternalLink href={link}>{dbXref}</ExternalLink> : dbXref;
}

function PlannotateSummaryDialog({ sequenceId, open, onClose }) {
  const sequence = useSelector((state) => state.cloning.teselaJsonCache[sequenceId]);
  const hits = React.useMemo(() => getPlannotateHits(sequence), [sequence]);
  return (
    <Dialog fullWidth maxWidth="lg" open={open} onClose={onClose} className="plannotate-summary-dialog">
      <DialogTitle>Features found by pLannotate</DialogTitle>
      <DialogContent>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Feature</TableCell>
              <TableCell>Type</TableCell>
              <TableCell>Location</TableCell>
              <TableCell align="right">Length (bp)</TableCell>
              <TableCell align="right">Identity (%)</TableCell>
              <TableCell align="right">Match length (%)</TableCell>
              <TableCell>Database</TableCell>
              <TableCell>Links</TableCell>
              <TableCell>Description</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {hits.map((hit) => (
              <TableRow key={hit.id}>
                <TableCell>{hit.name}</TableCell>
                <TableCell>{hit.type}</TableCell>
                <TableCell>{hit.location}</TableCell>
                <TableCell align="right">{hit.length}</TableCell>
                <TableCell align="right">{Number.isNaN(hit.identity) ? '' : hit.identity.toFixed(0)}</TableCell>
                <TableCell align="right">{Number.isNaN(hit.matchLength) ? '' : hit.matchLength.toFixed(0)}</TableCell>
                <TableCell>{hit.database}</TableCell>
                <TableCell>
                  {hit.dbXrefs.map((dbXref) => <Box key={dbXref}><DbXref dbXref={dbXref} /></Box>)}
                </TableCell>
                <TableCell>{hit.description}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

/**
 * For sequences annotated with pLannotate (GenBank COMMENT), a button to see the features it found. Shown as a
 * tinted footer of the source, to set it apart from the text that says how the sequence was made.
 */
function PlannotateSummary({ sequenceId }) {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const version = useSelector((state) => getPlannotateVersion(state.cloning.teselaJsonCache[sequenceId]));
  if (version === null) {
    return null;
  }
  return (
    <Box className="plannotate-summary" sx={{ mt: 1, px: 1, py: 0.5, borderRadius: 1, bgcolor: 'action.hover' }}>
      <Typography variant="body2" color="text.secondary">
        <AutoFixHighIcon fontSize="inherit" sx={{ verticalAlign: 'middle', mr: 0.5 }} />
        {'Annotated with '}
        <ExternalLink href="https://github.com/mmcguffi/pLannotate">pLannotate</ExternalLink>
        {version && ` v${version}`}
      </Typography>
      <Button size="small" onClick={() => setDialogOpen(true)}>See summary</Button>
      {dialogOpen && <PlannotateSummaryDialog sequenceId={sequenceId} open={dialogOpen} onClose={() => setDialogOpen(false)} />}
    </Box>
  );
}

export default PlannotateSummary;
