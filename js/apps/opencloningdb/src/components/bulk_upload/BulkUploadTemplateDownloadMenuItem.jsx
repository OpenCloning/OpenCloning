import React from 'react';
import { ListItemIcon, MenuItem } from '@mui/material';
import { Download as DownloadIcon } from '@mui/icons-material';
import { templateFilename } from './bulkSubmissionTemplates';

export default function BulkUploadTemplateDownloadMenuItem({
  templatePath,
  downloadFilename,
  label = 'Download template',
  onClose,
}) {
  const filename = downloadFilename ?? templateFilename(templatePath);

  return (
    <MenuItem
      component="a"
      href={templatePath}
      download={filename}
      data-testid="bulk-upload-download-template"
      onClick={onClose}
    >
      <ListItemIcon>
        <DownloadIcon fontSize="small" />
      </ListItemIcon>
      {label}
    </MenuItem>
  );
}
