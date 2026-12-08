import React from 'react';
import { Button, Tooltip } from '@mui/material';
import { openCloningDBHttpClient, BulkUploadModal } from '@opencloning/opencloningdb';
import { delimitedFileToJson } from '@opencloning/utils/fileParsers';
import { error2String } from '@opencloning/utils';
import BulkUploadMenuButton from './BulkUploadMenuButton';
import useBulkUploadFlow from './useBulkUploadFlow';

/**
 * A bulk action from a .csv or .tsv file: the file is read (requiredHeaders, case-insensitive) and its rows
 * prepared with prepareRows (which throws to reject the file), then validated by the server at validateEndpoint
 * and shown in Preview (a bulk preview table, see BulkUploadPreview). The rows the user submits are sent to
 * submitEndpoint, as toItem(row).
 *
 * - supportsTags: the preview asks for tags to apply, sent as the tags query parameter
 * - strict: sends the strict query parameter, true if the user imports only the rows without warnings
 * - getSuccessMessage(data, { items, mode, tags }): the alert shown after submitting, mode is the one of the
 *   preview button ('clear' or 'with warnings')
 * - templatePath: the button opens a menu to upload the file or download this template, otherwise it uploads
 */
export default function DelimitedFileBulkActionButton({
  label,
  tooltip,
  dataTestId,
  templatePath,
  modalTitle,
  modalDataTestId,
  requiredHeaders,
  prepareRows,
  validateEndpoint,
  submitEndpoint,
  toItem,
  Preview,
  supportsTags = false,
  strict = false,
  getSuccessMessage,
  invalidateQueryKeys,
}) {
  const {
    addAlert,
    addErrorAlert,
    bulkTags,
    closeModal,
    handleUploadClick,
    hiddenFileInput,
    isSubmitting,
    isValidating,
    isViewer,
    openModal,
    setBulkTags,
    submitRows,
    validationRows,
    validateSubmission,
  } = useBulkUploadFlow({
    supportsTags,
    validateMutationFn: async (items) => {
      const { data } = await openCloningDBHttpClient.post(validateEndpoint, items);
      return data;
    },
    submitMutationFn: async ({ items, mode, tags }) => {
      const params = {
        ...(strict ? { strict: mode === 'clear' } : {}),
        ...(tags.length > 0 ? { tags } : {}),
      };
      const { data } = await openCloningDBHttpClient.post(submitEndpoint, items, { params });
      return data;
    },
    getSuccessMessage,
    onSubmitSuccess: (_data, _variables, queryClient) => {
      invalidateQueryKeys.forEach((queryKey) => queryClient.invalidateQueries({ queryKey: [queryKey] }));
    },
  });

  if (isViewer) {
    return null;
  }

  const handleFileUpload = async (event) => {
    const fileUploaded = event.target.files?.[0];
    if (!fileUploaded) {
      return;
    }
    try {
      const parsed = await delimitedFileToJson(fileUploaded, requiredHeaders, true);
      await validateSubmission(prepareRows(parsed));
    } catch (error) {
      addAlert({ message: error2String(error), severity: 'error' });
    } finally {
      event.target.value = null;
    }
  };

  const handleSubmit = (rows, mode) => {
    if (rows.length > 0) {
      submitRows({ items: rows.map(toItem), mode, tags: bulkTags });
    }
  };

  const button = (
    <Button variant="outlined" onClick={handleUploadClick} data-testid={dataTestId}>
      {label}
    </Button>
  );

  return (
    <>
      {templatePath ? (
        <BulkUploadMenuButton
          label={label}
          tooltip={tooltip}
          dataTestId={dataTestId}
          onUploadClick={handleUploadClick}
          templatePath={templatePath}
        />
      ) : (
        tooltip ? <Tooltip title={tooltip}>{button}</Tooltip> : button
      )}
      <input
        hidden
        type="file"
        accept=".csv,.tsv"
        ref={hiddenFileInput}
        onChange={handleFileUpload}
        data-testid={`${dataTestId}-input`}
      />
      <BulkUploadModal open={openModal} onClose={closeModal} dataTestId={modalDataTestId} title={modalTitle}>
        <Preview
          rows={validationRows}
          handleSubmit={handleSubmit}
          handleCancel={closeModal}
          isSubmitting={isSubmitting}
          isValidating={isValidating}
          {...(supportsTags ? { bulkTags, onBulkTagsChange: setBulkTags, onTagCreateError: addErrorAlert } : {})}
        />
      </BulkUploadModal>
    </>
  );
}
