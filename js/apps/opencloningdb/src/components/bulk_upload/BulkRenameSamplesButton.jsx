import React from 'react';
import { TableCell } from '@mui/material';
import { endpoints, BulkUploadPreview, CommonTableRow, PreviewTable } from '@opencloning/opencloningdb';
import {
  getSampleRenameRowsInfo,
  prepareSampleRenameRowsForValidation,
  sampleRenameRowIssues,
  sampleRenameRowStatus,
} from '../../utils/bulk_upload';
import DelimitedFileBulkActionButton from './DelimitedFileBulkActionButton';

const COLUMNS = [
  { label: 'Current UID', width: '30%' },
  { label: 'New UID', width: '30%' },
  { label: 'Issues', width: '40%' },
];

function SampleRenamePreview(props) {
  return (
    <BulkUploadPreview
      {...props}
      getRowsInfo={getSampleRenameRowsInfo}
      renderTable={(rows) => (
        <PreviewTable columns={COLUMNS}>
          {rows.map((row, index) => (
            <CommonTableRow
              key={`${row.uid}-${index}`}
              status={sampleRenameRowStatus(row)}
              issues={sampleRenameRowIssues(row)}
            >
              <TableCell>{row.uid}</TableCell>
              <TableCell>{row.new_uid}</TableCell>
            </CommonTableRow>
          ))}
        </PreviewTable>
      )}
    />
  );
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Rename samples from a .csv or .tsv file with columns uid (current UID) and new_uid. */
export default function BulkRenameSamplesButton() {
  return (
    <DelimitedFileBulkActionButton
      label="Upload file"
      dataTestId="bulk-rename-samples-button"
      modalTitle="Bulk Rename Samples Preview"
      modalDataTestId="bulk-rename-samples-modal"
      requiredHeaders={['uid', 'new_uid']}
      prepareRows={prepareSampleRenameRowsForValidation}
      validateEndpoint={endpoints.sequenceSamplesBulkRenameValidate}
      submitEndpoint={endpoints.sequenceSamplesBulkRename}
      toItem={({ uid, new_uid: newUid }) => ({ uid, new_uid: newUid })}
      renderPreview={(props) => <SampleRenamePreview {...props} />}
      getSuccessMessage={({ renamed }) => `Renamed ${plural(renamed, 'sample')} successfully`}
      invalidateQueryKeys={['sequences', 'sequence_samples', 'sequence_sample']}
    />
  );
}
