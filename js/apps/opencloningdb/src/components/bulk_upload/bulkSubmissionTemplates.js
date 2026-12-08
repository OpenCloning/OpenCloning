export const BULK_SUBMISSION_TEMPLATES = {
  lines: '/bulk_submission_templates/bulk_submit_lines.tsv',
  primers: '/bulk_submission_templates/bulk_submit_primers.tsv',
  templateSequences: '/bulk_submission_templates/bulk_submit_template_sequence.tsv',
  sequenceUpdates: '/bulk_submission_templates/bulk_update_sequences.tsv',
  sampleRenames: '/bulk_submission_templates/bulk_rename_samples.tsv',
};

/** The name of the downloaded template file, that of the template path. */
export const templateFilename = (templatePath) => templatePath.split('/').pop() || templatePath;
