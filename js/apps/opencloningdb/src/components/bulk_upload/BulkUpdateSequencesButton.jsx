import React from 'react';
import { TableCell } from '@mui/material';
import { endpoints, BulkUploadPreview, CommonTableRow, PreviewTable } from '@opencloning/opencloningdb';
import {
  getSequenceUpdateRowsInfo,
  prepareSequenceUpdateRowsForValidation,
  sequenceUpdateRowIssues,
  sequenceUpdateRowStatus,
} from '../../utils/bulk_upload';
import DelimitedFileBulkActionButton from './DelimitedFileBulkActionButton';

const COLUMNS = [
  { label: 'Name', width: '22%' },
  { label: 'New name', width: '22%' },
  { label: 'New sample UID', width: '18%' },
  { label: 'Issues', width: '38%' },
];

const empty = (value) => value || '—';

function SequenceUpdatePreview(props) {
  return (
    <BulkUploadPreview
      {...props}
      getRowsInfo={getSequenceUpdateRowsInfo}
      renderTable={(rows) => (
        <PreviewTable columns={COLUMNS}>
          {rows.map((row, index) => {
            const { errors, warnings } = sequenceUpdateRowIssues(row);
            return (
              <CommonTableRow
                key={`${row.name}-${index}`}
                status={sequenceUpdateRowStatus(row)}
                issues={[...errors, ...warnings]}
              >
                <TableCell>{row.name}</TableCell>
                <TableCell>{empty(row.new_name)}</TableCell>
                <TableCell>{empty(row.new_sample_uid)}</TableCell>
              </CommonTableRow>
            );
          })}
        </PreviewTable>
      )}
    />
  );
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function successMessage({ renamed, created_samples: createdSamples }) {
  const parts = [];
  if (renamed > 0) parts.push(`renamed ${plural(renamed, 'sequence')}`);
  if (createdSamples > 0) parts.push(`created ${plural(createdSamples, 'sample')}`);
  const text = parts.join(' and ') || 'nothing changed';
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

/**
 * Rename sequences and/or create a sample for them from a .csv or .tsv file with columns name (the current name
 * of the sequence), new_name and new_sample_uid (both optional).
 */
export default function BulkUpdateSequencesButton() {
  return (
    <DelimitedFileBulkActionButton
      label="Upload file"
      dataTestId="bulk-update-sequences-button"
      modalTitle="Bulk Rename Sequences / Create Samples Preview"
      modalDataTestId="bulk-update-sequences-modal"
      requiredHeaders={['name']}
      prepareRows={prepareSequenceUpdateRowsForValidation}
      validateEndpoint={endpoints.sequencesBulkUpdateValidate}
      submitEndpoint={endpoints.sequencesBulkUpdate}
      toItem={({ name, new_name: newName, new_sample_uid: newSampleUid }) => ({
        name,
        new_name: newName,
        new_sample_uid: newSampleUid,
      })}
      renderPreview={(props) => <SequenceUpdatePreview {...props} />}
      getSuccessMessage={successMessage}
      invalidateQueryKeys={['sequences', 'sequence_samples', 'sequence']}
    />
  );
}
