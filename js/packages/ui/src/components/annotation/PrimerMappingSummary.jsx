import React from 'react';
import {
  Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Table, TableBody, TableCell, TableHead, TableRow,
  Tooltip, Typography,
} from '@mui/material';
import { AutoFixHigh as AutoFixHighIcon } from '@mui/icons-material';
import { useSelector } from 'react-redux';
import { getPrimerMappingSites } from '@opencloning/utils/primerMapping';

const formatNumber = (value) => (value === null ? '—' : value.toFixed(1));

/** Of the bound stretch: an estimate if the site has mismatches, and missing if it cannot be computed. */
function BoundMeltingTemperature({ site }) {
  if (!site.mismatches) {
    return formatNumber(site.tm);
  }
  // The nearest-neighbour model has no parameters for two adjacent mismatches, and the backend
  // writes no temperature rather than one it knows to be wrong
  const explanation = site.tm === null
    ? 'Cannot be estimated: the nearest-neighbour model has no parameters for adjacent mismatches'
    : 'Estimate: lowered to account for the mismatches of this site';
  return (
    <Tooltip title={explanation}>
      <Box component="span" sx={{ borderBottom: '1px dotted', cursor: 'help' }}>{formatNumber(site.tm)}</Box>
    </Tooltip>
  );
}

export function PrimerMappingSummaryDialog({ sequenceId, open, onClose }) {
  const sequence = useSelector((state) => state.cloning.teselaJsonCache[sequenceId]);
  const sites = React.useMemo(() => getPrimerMappingSites(sequence), [sequence]);
  return (
    <Dialog fullWidth maxWidth="lg" open={open} onClose={onClose} className="primer-mapping-summary-dialog">
      <DialogTitle>Primer binding sites</DialogTitle>
      <DialogContent>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Primer</TableCell>
              <TableCell>Location</TableCell>
              <TableCell>Strand</TableCell>
              <TableCell align="right">Annealing length</TableCell>
              <TableCell align="right">Mismatches</TableCell>
              {/* The two only differ where the primer does not anneal over its full length */}
              <TableCell align="right">Tm bound (°C)</TableCell>
              <TableCell align="right">Tm primer (°C)</TableCell>
              {/* Of the bound stretch as well, so it goes with Tm bound */}
              <TableCell align="right">GC (%)</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {sites.map((site) => (
              <TableRow key={site.id}>
                <TableCell>{site.name}</TableCell>
                <TableCell>{site.location}</TableCell>
                <TableCell>{site.forward ? 'forward' : 'reverse'}</TableCell>
                <TableCell align="right">
                  {site.primerLength === null ? `${site.annealingLength} bp` : `${site.annealingLength} / ${site.primerLength} bp`}
                </TableCell>
                <TableCell align="right">{site.mismatches}</TableCell>
                <TableCell align="right"><BoundMeltingTemperature site={site} /></TableCell>
                <TableCell align="right">{formatNumber(site.primerTm)}</TableCell>
                <TableCell align="right">{formatNumber(site.gcContent)}</TableCell>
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
 * For sequences with primers mapped onto them, a button to see the binding sites. Shown as a tinted footer of
 * the source, like the summary of pLannotate.
 */
function PrimerMappingSummary({ sequenceId }) {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const numberOfSites = useSelector((state) => getPrimerMappingSites(state.cloning.teselaJsonCache[sequenceId]).length);
  if (numberOfSites === 0) {
    return null;
  }
  return (
    <Box className="primer-mapping-summary" sx={{ mt: 1, px: 1, py: 0.5, borderRadius: 1, bgcolor: 'action.hover' }}>
      <Typography variant="body2" color="text.secondary">
        <AutoFixHighIcon fontSize="inherit" sx={{ verticalAlign: 'middle', mr: 0.5 }} />
        {`${numberOfSites} primer binding site${numberOfSites === 1 ? '' : 's'} mapped`}
      </Typography>
      <Button size="small" onClick={() => setDialogOpen(true)}>See summary</Button>
      {dialogOpen && <PrimerMappingSummaryDialog sequenceId={sequenceId} open={dialogOpen} onClose={() => setDialogOpen(false)} />}
    </Box>
  );
}

export default PrimerMappingSummary;
