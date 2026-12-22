import React from 'react';
import { Box, Button, Table, TableBody, TableCell, TableHead, TableRow, Tooltip } from '@mui/material';
import { useDispatch, useSelector, useStore } from 'react-redux';
import { jsonToGenbank } from '@opencloning/tg-oss-bio-parsers';
import { cloningActions } from '@opencloning/store/cloning';
import { getPrimerMappingSites, removePrimerMappingFeatures } from '@opencloning/utils/primerMapping';
import useCloningAlerts from '../../hooks/useCloningAlerts';
import useStoreEditor from '../../hooks/useStoreEditor';
import AnnotationSummary from './AnnotationSummary';
import InfoDialog from '../common/InfoDialog';

const { updateSequence } = cloningActions;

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

function PrimerMappingSummaryDialog({ sequenceId, open, onClose }) {
  const sequence = useSelector((state) => state.cloning.teselaJsonCache[sequenceId]);
  const sites = React.useMemo(() => getPrimerMappingSites(sequence), [sequence]);
  return (
    <InfoDialog title="Primer binding sites" fullWidth maxWidth="lg" open={open} onClose={onClose} className="primer-mapping-summary-dialog">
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
    </InfoDialog>
  );
}

/** Removes the features added by mapping primers from a sequence, keeping the other ones. */
function useRemovePrimerMapping(sequenceId) {
  const store = useStore();
  const dispatch = useDispatch();
  const { addAlert } = useCloningAlerts();
  const { updateStoreEditor } = useStoreEditor();
  return () => {
    const { sequences, teselaJsonCache, mainSequenceId } = store.getState().cloning;
    const sequence = sequences.find((s) => s.id === sequenceId);
    const sequenceData = removePrimerMappingFeatures(teselaJsonCache[sequenceId]);
    dispatch(updateSequence({ ...sequence, file_content: jsonToGenbank(sequenceData) }));
    if (mainSequenceId === sequenceId) {
      updateStoreEditor('mainEditor', sequenceId);
    }
    addAlert({ message: 'Primer binding sites removed', severity: 'success' });
  };
}

/** For sequences with primers mapped onto them, buttons to see the binding sites and to remove them. */
function PrimerMappingSummary({ sequenceId }) {
  const numberOfSites = useSelector((state) => getPrimerMappingSites(state.cloning.teselaJsonCache[sequenceId]).length);
  const removePrimerMapping = useRemovePrimerMapping(sequenceId);
  if (numberOfSites === 0) {
    return null;
  }
  return (
    <AnnotationSummary
      className="primer-mapping-summary"
      renderDialog={(dialogProps) => <PrimerMappingSummaryDialog sequenceId={sequenceId} {...dialogProps} />}
      actions={<Button size="small" color="error" onClick={removePrimerMapping}>Remove</Button>}
    >
      {`${numberOfSites} primer binding site${numberOfSites === 1 ? '' : 's'} mapped`}
    </AnnotationSummary>
  );
}

export default PrimerMappingSummary;
