import React from 'react';
import { Button } from '@mui/material';
import { openCloningDBHttpClient, BulkUploadModal } from '@opencloning/opencloningdb';
import { delimitedFileToJson } from '@opencloning/utils/fileParsers';
import { error2String } from '@opencloning/utils';
import useBulkUploadFlow from './useBulkUploadFlow';

/**
 * A bulk action from a .csv or .tsv file: the file is read (requiredHeaders, case-insensitive) and its rows
 * prepared with prepareRows (which throws to reject the file), then validated by the server at validateEndpoint
 * and shown in the preview (renderPreview gets the props of a bulk preview table). The rows the user submits
 * are sent to submitEndpoint, as toItem(row).
 */
export default function DelimitedFileBulkActionButton({
  label,
  dataTestId,
  modalTitle,
  modalDataTestId,
  requiredHeaders,
  prepareRows,
  validateEndpoint,
  submitEndpoint,
  toItem,
  renderPreview,
  getSuccessMessage,
  invalidateQueryKeys,
}) {
  const {
    addAlert,
    closeModal,
    handleUploadClick,
    hiddenFileInput,
    isSubmitting,
    isValidating,
    isViewer,
    openModal,
    submitRows,
    validationRows,
    validateSubmission,
  } = useBulkUploadFlow({
    validateMutationFn: async (items) => {
      const { data } = await openCloningDBHttpClient.post(validateEndpoint, items);
      return data;
    },
    submitMutationFn: async (items) => {
      const { data } = await openCloningDBHttpClient.post(submitEndpoint, items);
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

  const handleSubmit = (rows) => {
    if (rows.length > 0) {
      submitRows(rows.map(toItem));
    }
  };

  return (
    <>
      <Button variant="outlined" onClick={handleUploadClick} data-testid={dataTestId}>
        {label}
      </Button>
      <input
        hidden
        type="file"
        accept=".csv,.tsv"
        ref={hiddenFileInput}
        onChange={handleFileUpload}
        data-testid={`${dataTestId}-input`}
      />
      <BulkUploadModal open={openModal} onClose={closeModal} dataTestId={modalDataTestId} title={modalTitle}>
        {renderPreview({
          rows: validationRows,
          handleSubmit,
          handleCancel: closeModal,
          isSubmitting,
          isValidating,
        })}
      </BulkUploadModal>
    </>
  );
}
