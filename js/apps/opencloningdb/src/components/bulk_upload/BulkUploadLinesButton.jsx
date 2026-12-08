import React from 'react';
import { endpoints } from '@opencloning/opencloningdb';
import LineBulkUploadPreviewTable from './LineBulkUploadPreviewTable';
import { prepareLineRowsForValidation } from '../../utils/bulk_upload';
import plural from '../../utils/plural';
import { BULK_SUBMISSION_TEMPLATES } from './bulkSubmissionTemplates';
import DelimitedFileBulkActionButton from './DelimitedFileBulkActionButton';

export default function BulkUploadLinesButton() {
  return (
    <DelimitedFileBulkActionButton
      label="Bulk Upload Lines"
      tooltip="Upload a .csv or .tsv file with headers uid, plasmids, genotype, parent_uids (case-insensitive). Plasmids, genotype, and parent_uids are space-separated lists. At most two parent UIDs per line."
      dataTestId="bulk-upload-lines-button"
      templatePath={BULK_SUBMISSION_TEMPLATES.lines}
      modalTitle="Bulk Upload Lines Preview"
      modalDataTestId="bulk-upload-lines-modal"
      requiredHeaders={['uid', 'plasmids', 'genotype', 'parent_uids']}
      prepareRows={prepareLineRowsForValidation}
      validateEndpoint={endpoints.linesValidateUpload}
      submitEndpoint={endpoints.linesBulk}
      toItem={({ uid, genotype, plasmids, parent_uids: parentUids }) => ({ uid, genotype, plasmids, parent_uids: parentUids })}
      Preview={LineBulkUploadPreviewTable}
      supportsTags
      getSuccessMessage={(created) => `Imported ${plural(created.length, 'line')} successfully`}
      invalidateQueryKeys={['lines']}
    />
  );
}
