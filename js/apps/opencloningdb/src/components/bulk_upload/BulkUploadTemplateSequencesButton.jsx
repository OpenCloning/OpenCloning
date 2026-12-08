import React from 'react';
import { endpoints } from '@opencloning/opencloningdb';
import TemplateSequenceBulkUploadPreviewTable from './TemplateSequenceBulkUploadPreviewTable';
import {
  prepareTemplateSequenceRowsForValidation,
  VALID_TEMPLATE_SEQUENCE_TYPE_KEYS,
} from '../../utils/bulk_upload';
import plural from '../../utils/plural';
import DelimitedFileBulkActionButton from './DelimitedFileBulkActionButton';

/** Create template sequences from a .csv or .tsv file with columns name and sequence_type. */
export default function BulkUploadTemplateSequencesButton() {
  return (
    <DelimitedFileBulkActionButton
      label="Upload file"
      tooltip={`Valid sequence_type values: ${VALID_TEMPLATE_SEQUENCE_TYPE_KEYS.join(', ')}`}
      dataTestId="bulk-upload-template-sequences-button"
      modalTitle="Bulk Upload Template Sequences Preview"
      modalDataTestId="bulk-upload-template-sequences-modal"
      requiredHeaders={['name', 'sequence_type']}
      prepareRows={prepareTemplateSequenceRowsForValidation}
      validateEndpoint={endpoints.templateSequencesValidateUpload}
      submitEndpoint={endpoints.templateSequencesBulk}
      toItem={({ name, sequence_type: sequenceType }) => ({ name, sequence_type: sequenceType })}
      Preview={TemplateSequenceBulkUploadPreviewTable}
      supportsTags
      getSuccessMessage={(created) => `Imported ${plural(created.length, 'template sequence')} successfully`}
      invalidateQueryKeys={['sequences']}
    />
  );
}
