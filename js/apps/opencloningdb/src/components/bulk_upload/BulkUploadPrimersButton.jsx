import React from 'react';
import { endpoints } from '@opencloning/opencloningdb';
import PrimerBulkUploadPreviewTable from './PrimerBulkUploadPreviewTable';
import { preparePrimerRowsForValidation } from '../../utils/bulk_upload';
import plural from '../../utils/plural';
import { BULK_SUBMISSION_TEMPLATES } from './bulkSubmissionTemplates';
import DelimitedFileBulkActionButton from './DelimitedFileBulkActionButton';

export default function BulkUploadPrimersButton() {
  return (
    <DelimitedFileBulkActionButton
      label="Bulk Upload Primers"
      tooltip="Upload a .csv or .tsv file with headers name, sequence, uid"
      dataTestId="bulk-upload-primers-button"
      templatePath={BULK_SUBMISSION_TEMPLATES.primers}
      modalTitle="Bulk Upload Primers Preview"
      modalDataTestId="bulk-upload-primers-modal"
      requiredHeaders={['name', 'sequence', 'uid']}
      prepareRows={preparePrimerRowsForValidation}
      validateEndpoint={endpoints.primersValidateUpload}
      submitEndpoint={endpoints.primersBulk}
      toItem={({ name, sequence, uid }) => ({ name, sequence, uid })}
      Preview={PrimerBulkUploadPreviewTable}
      supportsTags
      strict
      getSuccessMessage={(created, { mode }) => `Imported ${plural(created.length, `${mode} primer`)} successfully`}
      invalidateQueryKeys={['primers']}
    />
  );
}
