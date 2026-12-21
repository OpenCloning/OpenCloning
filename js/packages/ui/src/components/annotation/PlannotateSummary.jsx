import React from 'react';
import { Box, Table, TableBody, TableCell, TableHead, TableRow } from '@mui/material';
import { useSelector } from 'react-redux';
import { dbXrefLink, getPlannotateHits, getPlannotateVersion } from '@opencloning/utils/plannotate';
import ExternalLink from '../common/ExternalLink';
import AnnotationSummary from './AnnotationSummary';
import InfoDialog from '../common/InfoDialog';

function DbXref({ dbXref }) {
  const link = dbXrefLink(dbXref);
  return link ? <ExternalLink href={link}>{dbXref}</ExternalLink> : dbXref;
}

function PlannotateSummaryDialog({ sequenceId, open, onClose }) {
  const sequence = useSelector((state) => state.cloning.teselaJsonCache[sequenceId]);
  const hits = React.useMemo(() => getPlannotateHits(sequence), [sequence]);
  return (
    <InfoDialog title="Features found by pLannotate" fullWidth maxWidth="lg" open={open} onClose={onClose} className="plannotate-summary-dialog">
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
    </InfoDialog>
  );
}

/** For sequences annotated with pLannotate (GenBank COMMENT), a button to see the features it found. */
function PlannotateSummary({ sequenceId }) {
  const version = useSelector((state) => getPlannotateVersion(state.cloning.teselaJsonCache[sequenceId]));
  if (version === null) {
    return null;
  }
  return (
    <AnnotationSummary
      className="plannotate-summary"
      renderDialog={(dialogProps) => <PlannotateSummaryDialog sequenceId={sequenceId} {...dialogProps} />}
    >
      {'Annotated with '}
      <ExternalLink href="https://github.com/mmcguffi/pLannotate">pLannotate</ExternalLink>
      {version && ` v${version}`}
    </AnnotationSummary>
  );
}

export default PlannotateSummary;
