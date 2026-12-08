import React from 'react';
import { useSelector } from 'react-redux';
import {
  Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Divider, Stack, Typography,
} from '@mui/material';
import { Download as DownloadIcon } from '@mui/icons-material';
import BulkUploadSequencesButton from './BulkUploadSequencesButton';
import BulkUploadCloningStrategiesButton from './BulkUploadCloningStrategiesButton';
import BulkUploadTemplateSequencesButton from './BulkUploadTemplateSequencesButton';
import BulkUpdateSequencesButton from './BulkUpdateSequencesButton';
import BulkRenameSamplesButton from './BulkRenameSamplesButton';
import BulkLinkSequencingFilesButton from './BulkLinkSequencingFilesButton';
import { BULK_SUBMISSION_TEMPLATES } from './bulkSubmissionTemplates';

const templateFilename = (path) => path.split('/').pop();

/**
 * The bulk actions of the sequences page, grouped by what they act on. Each action has a title, a description, the
 * template file to download (if any), and the component that starts it (Component, which renders its own button,
 * file input and preview modal).
 */
const SECTIONS = [
  {
    title: 'Sequences',
    actions: [
      {
        id: 'upload-sequences',
        title: 'Upload sequences',
        description: 'Sequence files (.fasta, .gb, .gbk, .dna, .ape). Only the sequences are imported.',
        Component: BulkUploadSequencesButton,
      },
      {
        id: 'upload-sequences-with-history',
        title: 'Upload sequences with history',
        description: 'OpenCloning JSON files (cloning strategies) or SnapGene (.dna) files, with how the sequences were made.',
        Component: BulkUploadCloningStrategiesButton,
      },
      {
        id: 'upload-template-sequences',
        title: 'Upload template sequences',
        description: 'A .csv or .tsv file with columns name and sequence_type.',
        template: BULK_SUBMISSION_TEMPLATES.templateSequences,
        Component: BulkUploadTemplateSequencesButton,
      },
      {
        id: 'update-sequences',
        title: 'Rename sequences / create samples',
        description: 'A .csv or .tsv file with columns name (current name of the sequence), new_name and '
          + 'new_sample_uid. Leave new_name empty to keep the name, and new_sample_uid empty to create no sample.',
        template: BULK_SUBMISSION_TEMPLATES.sequenceUpdates,
        Component: BulkUpdateSequencesButton,
      },
    ],
  },
  {
    title: 'Samples',
    actions: [
      {
        id: 'rename-samples',
        title: 'Rename samples',
        description: 'A .csv or .tsv file with columns uid (current UID of the sample) and new_uid.',
        template: BULK_SUBMISSION_TEMPLATES.sampleRenames,
        Component: BulkRenameSamplesButton,
      },
      {
        id: 'link-sequencing-files',
        title: 'Link sequencing files',
        description: 'A zip file of a sequencing run, with the .final.fastq file of each sample, to link to existing or new samples.',
        Component: BulkLinkSequencingFilesButton,
      },
    ],
  },
];

function BulkActionRow({ action, onStart }) {
  const { id, title, description, template, Component } = action;
  return (
    <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }} data-testid={`bulk-action-${id}`}>
      <Box sx={{ flex: 1 }}>
        <Typography variant="subtitle2">{title}</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>{description}</Typography>
      </Box>
      {template && (
        <Button
          component="a"
          href={template}
          download={templateFilename(template)}
          startIcon={<DownloadIcon />}
          size="small"
          data-testid={`bulk-action-${id}-template`}
        >
          Template
        </Button>
      )}
      {/* Starting the action closes the dialog: its preview modal is shown on its own */}
      <Box onClickCapture={onStart} sx={{ flexShrink: 0 }}>
        <Component />
      </Box>
    </Stack>
  );
}

export default function BulkActionsButton() {
  const isViewer = useSelector((state) => state.auth.workspace?.role) === 'viewer';
  const [open, setOpen] = React.useState(false);
  const close = () => setOpen(false);

  if (isViewer) {
    return null;
  }

  return (
    <>
      <Button variant="outlined" onClick={() => setOpen(true)} data-testid="bulk-actions-button">
        Bulk actions
      </Button>
      {/* Kept mounted, so that the actions keep their state (file inputs, preview modals) when it closes */}
      <Dialog open={open} onClose={close} keepMounted maxWidth="md" fullWidth data-testid="bulk-actions-dialog">
        <DialogTitle>Bulk actions</DialogTitle>
        <DialogContent>
          <Stack spacing={3}>
            {SECTIONS.map((section) => (
              <Stack key={section.title} spacing={1.5}>
                <Typography variant="h6">{section.title}</Typography>
                <Divider />
                {section.actions.map((action) => <BulkActionRow key={action.id} action={action} onStart={close} />)}
              </Stack>
            ))}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={close}>Close</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
