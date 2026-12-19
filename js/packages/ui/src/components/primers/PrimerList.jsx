import React from 'react';
import { shallowEqual, useDispatch, useSelector } from 'react-redux';
import { Box, Button, ButtonGroup, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import PrimerForm from './PrimerForm';
import PrimerTableRow from './PrimerTableRow';
import { cloningActions } from '@opencloning/store/cloning';
import ImportPrimersButton from './import_primers/ImportPrimersButton';
import PrimerDatabaseImportForm from './import_primers/PrimerDatabaseImportForm';
import { getUsedPrimerIds, isCompleteOligoHybridizationSource, isCompletePCRSource } from '@opencloning/store/cloning_utils';
import useDatabase from '../../hooks/useDatabase';
import DownloadPrimersButton from './DownloadPrimersButton';
import useMultiplePrimerDetails from './primer_details/useMultiplePrimerDetails';
import { usePCRDetails } from './primer_details/usePCRDetails';
import RequestStatusWrapper from '../form/RequestStatusWrapper';

// The primer table and the forms below it share this width
const containerSx = { width: '60%', mx: 'auto', mb: 1 };

function PrimerList() {
  const primers = useSelector((state) => state.cloning.primers, shallowEqual);
  const { deletePrimer: deleteAction, addPrimer: addAction, editPrimer: editAction } = cloningActions;
  const database = useDatabase();
  const dispatch = useDispatch();
  const deletePrimer = (id) => dispatch(deleteAction(id));
  const addPrimer = (newPrimer) => dispatch(addAction(newPrimer));
  const editPrimer = (editedPrimer) => dispatch(editAction(editedPrimer));
  const [addingPrimer, setAddingPrimer] = React.useState(false);
  const [editingPrimerId, setEditingPrimerId] = React.useState(null);
  const [importingPrimer, setImportingPrimer] = React.useState(false);
  const onEditClick = (id) => {
    setEditingPrimerId(id);
    setAddingPrimer(false);
  };
  const editingPrimer = primers.find((p) => p.id === editingPrimerId);
  // The primer was removed while the user edited it (e.g. a cloning strategy was loaded, or a tour cleared it):
  // close the form, or it would open again for a new primer that gets the same id
  React.useEffect(() => {
    if (editingPrimerId !== null && !editingPrimer) {
      setEditingPrimerId(null);
    }
  }, [editingPrimerId, editingPrimer]);
  const switchAddingPrimer = () => setAddingPrimer(!addingPrimer);
  // We don't allow used primers to be deleted
  const primerIdsInUse = useSelector(
    (state) => getUsedPrimerIds(state.cloning.sources),
    shallowEqual,
  );
  const pcrSourceIds = useSelector((state) => state.cloning.sources
    .filter((source) => isCompletePCRSource(source) || isCompleteOligoHybridizationSource(source))
    .map((source) => source.id));
  const { primerDetails, retryGetPrimerDetails, requestStatus: primerDetailsRequestStatus } = useMultiplePrimerDetails(primers);
  const { pcrDetails, retryGetPCRDetails, requestStatus: pcrDetailsRequestStatus } = usePCRDetails(pcrSourceIds);

  const details = primerDetails.length > 0 ? primerDetails : primers.map((p) => ({ ...p, length: p.sequence.length }));
  return (
    <>
      <Box className="primer-table-container" sx={[containerSx, { overflowX: 'auto' }]}>
        <RequestStatusWrapper requestStatus={primerDetailsRequestStatus} retry={() => { retryGetPrimerDetails(); retryGetPCRDetails(); }}>
          <RequestStatusWrapper requestStatus={pcrDetailsRequestStatus} retry={retryGetPCRDetails} />
        </RequestStatusWrapper>
        <Table size="small" data-tour="primer-table">
          <TableHead>
            <TableRow sx={{ whiteSpace: 'nowrap' }}>
              <TableCell sx={{ width: '15%' }} />
              <TableCell>Name</TableCell>
              <TableCell>Length</TableCell>
              <TableCell>Tm</TableCell>
              <TableCell>GC%</TableCell>
              <TableCell>Sequence</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {details.filter((primer) => primer.id !== editingPrimerId).map((primer) => (
              <PrimerTableRow
                key={primer.id}
                primerDetails={primer}
                pcrDetails={pcrDetails}
                deletePrimer={deletePrimer}
                canBeDeleted={!primerIdsInUse.includes(primer.id)}
                onEditClick={onEditClick}
              />
            ))}
          </TableBody>
        </Table>
        {/* See PrimerDetailsTds */}
        {pcrDetails.length > 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1, textAlign: 'left' }} data-testid="primer-table-pcr-note">
            For primers used in a PCR or an oligo hybridization, Length, Tm and GC% are those of the part that binds,
            followed by those of the whole primer in brackets.
          </Typography>
        )}
      </Box>
      <Box className="primer-form-container" sx={containerSx}>
        {(editingPrimer && (
          <PrimerForm
            key="primer-edit"
            submitPrimer={editPrimer}
            cancelForm={() => setEditingPrimerId(null)}
            existingNames={primers.filter((p) => p.name !== editingPrimer.name).map((p) => p.name)}
            disabledSequenceText={primerIdsInUse.includes(editingPrimerId) ? 'Cannot edit sequence in use' : ''}
            primer={editingPrimer}
          />
        )) || (addingPrimer && (
          <PrimerForm
            key="primer-add"
            submitPrimer={addPrimer}
            cancelForm={switchAddingPrimer}
            existingNames={primers.map((p) => p.name)}
          />
        )) || (importingPrimer && (
          <PrimerDatabaseImportForm
            submitPrimer={addPrimer}
            cancelForm={() => setImportingPrimer(false)}
            existingNames={primers.map((p) => p.name)}
          />
        )) || (
            <Box className="primer-add-container" sx={{ display: 'flex', justifyContent: 'center' }}>
              <ButtonGroup>
              <Button
                onClick={switchAddingPrimer}
                data-tour="add-primer"
              >
                Add Primer
              </Button>
              <ImportPrimersButton addPrimer={addPrimer} />
              <DownloadPrimersButton primers={primers} />
              {database && (
                <Button
                  onClick={() => setImportingPrimer(true)}
                >
                  {`Import from ${database.name}`}
                </Button>

              )}
              </ButtonGroup>
            </Box>
          )}
      </Box>

    </>
  );
}

export default PrimerList;
