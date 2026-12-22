import { TableCell, TableRow } from '@mui/material';
import React, { useState } from 'react';
import { Delete as DeleteIcon, Edit as EditIcon, Clear as ClearIcon } from '@mui/icons-material';
import SubmitToDatabaseDialog from '../form/SubmitToDatabaseDialog';
import useDatabase from '../../hooks/useDatabase';
import PrimerDetailsTds from './primer_details/PrimerDetailsTds';
import PrimerInfoIcon from './primer_details/PrimerInfoIcon';
import SequenceText from '../common/SequenceText';
import TooltipIconButton from '../common/TooltipIconButton';

function PrimerTableRow({ primerDetails, deletePrimer, canBeDeleted, onEditClick, pcrDetails }) {
  const [saveToDatabaseDialogOpen, setSaveToDatabaseDialogOpen] = useState(false);

  const database = useDatabase();

  React.useEffect(() => {
    if (!primerDetails.database_id) {
      setSaveToDatabaseDialogOpen(false);
    }
  }, [primerDetails.database_id]);

  const isSavedToDatabase = database && Boolean(primerDetails.database_id);

  let deleteMessage;
  if (!canBeDeleted) {
    deleteMessage = isSavedToDatabase ? 'Cannot remove primer in use from session' : 'Cannot delete primer in use';
  } else {
    deleteMessage = isSavedToDatabase ? 'Remove from session' : 'Delete';
  }

  return (
    <TableRow>
      <TableCell className="icons" sx={{ width: '15%', whiteSpace: 'nowrap' }}>
        <TooltipIconButton title={deleteMessage} onClick={() => (canBeDeleted && deletePrimer(primerDetails.id))}>
          {isSavedToDatabase ? <ClearIcon /> : <DeleteIcon />}
        </TooltipIconButton>
        {isSavedToDatabase ? (
          <TooltipIconButton
            title={`Stored in ${database.name}`}
            href={database.getPrimerLink(primerDetails.database_id)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <database.DatabaseIcon color="success" />
          </TooltipIconButton>
        ) : (
          <TooltipIconButton title="Edit" onClick={() => (onEditClick(primerDetails.id))}>
            <EditIcon />
          </TooltipIconButton>
        )}
        <PrimerInfoIcon primerDetails={primerDetails} pcrDetails={pcrDetails} />
        {database && !primerDetails.database_id && (
          <>
            <TooltipIconButton title={`Save to ${database.name}`} onClick={() => setSaveToDatabaseDialogOpen(true)}>
              <database.SubmitIcon />
            </TooltipIconButton>
            {saveToDatabaseDialogOpen && (
              <SubmitToDatabaseDialog
                id={primerDetails.id}
                dialogOpen={saveToDatabaseDialogOpen}
                setDialogOpen={setSaveToDatabaseDialogOpen}
                resourceType="primer"
              />
            )}
          </>
        )}
      </TableCell>
      <TableCell className="name">{primerDetails.name}</TableCell>
      <PrimerDetailsTds
        primerId={primerDetails.id}
        primerDetails={primerDetails}
        pcrDetails={pcrDetails}
      />
      <TableCell className="sequence"><SequenceText>{primerDetails.sequence}</SequenceText></TableCell>
    </TableRow>
  );
}

export default PrimerTableRow;
