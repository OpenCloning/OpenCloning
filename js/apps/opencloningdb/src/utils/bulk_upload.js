import { extractFilesFromZip } from '@opencloning/utils/readNwrite';
import { SEQUENCE_TYPE_LABELS } from './query_utils';

export const VALID_TEMPLATE_SEQUENCE_TYPE_KEYS = Object.keys(SEQUENCE_TYPE_LABELS);

export function normalizeTemplateSequenceSubmission(row) {
  return {
    name: String(row.name ?? '').trim(),
    sequence_type: String(row.sequence_type ?? '').trim(),
  };
}

export function parseTemplateSequenceTypes(rows) {
  const invalidTypes = new Set();
  const items = rows.map((row) => {
    const normalized = normalizeTemplateSequenceSubmission(row);
    if (!VALID_TEMPLATE_SEQUENCE_TYPE_KEYS.includes(normalized.sequence_type)) {
      if (normalized.sequence_type) {
        invalidTypes.add(normalized.sequence_type);
      } else {
        invalidTypes.add('(empty)');
      }
    }
    return normalized;
  });
  return { items, invalidTypes: [...invalidTypes] };
}

export function prepareTemplateSequenceRowsForValidation(rows) {
  if (!Array.isArray(rows) || rows.length < 1) {
    throw new Error('File does not contain template sequence rows');
  }

  const { items, invalidTypes } = parseTemplateSequenceTypes(rows);
  if (invalidTypes.length > 0) {
    throw new Error(
      `Invalid sequence_type value(s): ${invalidTypes.join(', ')}. Valid values: ${VALID_TEMPLATE_SEQUENCE_TYPE_KEYS.join(', ')}`,
    );
  }

  const normalizedItems = items.filter((item) => item.name.length > 0);
  if (normalizedItems.length < 1) {
    throw new Error('File does not contain template sequence rows with names');
  }

  return normalizedItems;
}

export function templateSequenceRowIssues(row) {
  const issues = [];
  if (row.sequence_type_invalid) issues.push('Invalid sequence_type');
  if (row.name_exists) issues.push('Name already exists in workspace');
  if (row.name_duplicated) issues.push('Name duplicated in uploaded file');
  return issues;
}

export function templateSequenceRowStatus(row) {
  return templateSequenceRowIssues(row).length > 0 ? 'error' : 'clear';
}

export function splitSpaceSeparatedField(value) {
  return String(value ?? '').trim().split(/\s+/).filter(Boolean);
}

export function normalizeLineSubmission(row) {
  return {
    uid: String(row.uid ?? '').trim(),
    genotype: splitSpaceSeparatedField(row.genotype),
    plasmids: splitSpaceSeparatedField(row.plasmids),
    parent_uids: splitSpaceSeparatedField(row.parent_uids),
  };
}

export function prepareLineRowsForValidation(rows) {
  if (!Array.isArray(rows) || rows.length < 1) {
    throw new Error('File does not contain line rows');
  }

  const items = rows.map(normalizeLineSubmission);
  const rowsWithMissingUid = items.filter((item) => item.uid.length < 1);
  if (rowsWithMissingUid.length > 0) {
    throw new Error('File contains line rows without a UID');
  }

  const tooManyParents = items.find((item) => item.parent_uids.length > 2);
  if (tooManyParents) {
    throw new Error(`Line "${tooManyParents.uid}" has more than two parent UIDs`);
  }

  return items;
}

function lineBulkSequenceNameFlagIssues(flags, label) {
  const issues = [];
  (flags ?? []).forEach((flag) => {
    if (flag.not_found) issues.push(`${label} "${flag.name}" not found`);
    if (flag.ambiguous) issues.push(`${label} "${flag.name}" is ambiguous`);
    if (flag.duplicated) issues.push(`${label} "${flag.name}" duplicated in uploaded file`);
  });
  return issues;
}

export function lineBulkRowIssues(row) {
  const issues = [];
  if (row.uid_exists) issues.push('UID already exists in workspace');
  if (row.uid_duplicated) issues.push('UID duplicated in uploaded file');
  issues.push(...lineBulkSequenceNameFlagIssues(row.genotype_flags, 'Genotype'));
  issues.push(...lineBulkSequenceNameFlagIssues(row.plasmid_flags, 'Plasmid'));
  (row.parent_flags ?? []).forEach((flag) => {
    if (flag.line_id == null) {
      issues.push(`Parent UID "${flag.uid}" not found`);
    }
  });
  return issues;
}

export function lineBulkRowStatus(row) {
  return lineBulkRowIssues(row).length > 0 ? 'error' : 'clear';
}

export function getLineBulkRowsInfo(rows) {
  const errorRows = rows.filter((row) => lineBulkRowStatus(row) === 'error');
  const clearRows = rows.filter((row) => lineBulkRowStatus(row) === 'clear');
  const orderedRows = [...errorRows, ...clearRows];
  return {
    errorRows,
    warningRows: [],
    clearRows,
    orderedRows,
    clearAndWarningRows: clearRows,
    clearRowsCount: clearRows.length,
    warningRowsCount: 0,
    errorRowsCount: errorRows.length,
    totalRowsCount: rows.length,
  };
}

export function formatLineBulkList(values) {
  return (values ?? []).join(' ') || '—';
}

export function getTemplateSequenceRowsInfo(rows) {
  const errorRows = rows.filter((row) => templateSequenceRowStatus(row) === 'error');
  const clearRows = rows.filter((row) => templateSequenceRowStatus(row) === 'clear');
  const orderedRows = [...errorRows, ...clearRows];
  return {
    errorRows,
    warningRows: [],
    clearRows,
    orderedRows,
    clearAndWarningRows: clearRows,
    clearRowsCount: clearRows.length,
    warningRowsCount: 0,
    errorRowsCount: errorRows.length,
    totalRowsCount: rows.length,
  };
}

export function rowIssues(row) {
  const issues = [];
  if (row.sequence_invalid) issues.push('Invalid DNA sequence');
  if (row.name_exists) issues.push('Name already exists in workspace');
  if (row.sequence_exists) issues.push('Sequence already exists in workspace');
  if (row.uid_exists) issues.push('UID already exists in workspace');
  if (row.name_duplicated) issues.push('Name duplicated in uploaded file');
  if (row.sequence_duplicated) issues.push('Sequence duplicated in uploaded file');
  if (row.uid_duplicated) issues.push('UID duplicated in uploaded file');
  return issues;
}

export function primerRowStatus(row) {
  if (row.uid_exists || row.uid_duplicated || row.sequence_invalid) {
    return 'error';
  }
  if (rowIssues(row).length > 0) {
    return 'warning';
  }
  return 'clear';
}

export function normalizePrimerSubmission(primer) {
  const name = String(primer.name ?? '').trim();
  const sequence = String(primer.sequence ?? '').trim().replace(/[^a-zA-Z0-9]/g, '');
  const uid = String(primer.uid ?? '').trim();
  return {
    name,
    sequence,
    uid: uid.length > 0 ? uid : null,
  };
}

export function getPrimerRowsInfo(rows) {
  const errorRows = rows.filter((row) => primerRowStatus(row) === 'error');
  const warningRows = rows.filter((row) => primerRowStatus(row) === 'warning');
  const clearRows = rows.filter((row) => primerRowStatus(row) === 'clear');
  const orderedRows = [...errorRows, ...warningRows, ...clearRows];
  const clearAndWarningRows = [...warningRows, ...clearRows];
  const clearRowsCount = clearRows.length;
  const warningRowsCount = warningRows.length;
  const errorRowsCount = errorRows.length;
  const totalRowsCount = rows.length;
  return { errorRows, warningRows, clearRows, orderedRows, clearRowsCount, warningRowsCount, errorRowsCount, totalRowsCount, clearAndWarningRows };
}

export function sequenceRowIssues(row) {
  const issues = [];
  if (row.reading_error) issues.push('Unable to parse sequence file');
  if (row.name_exists) issues.push('Name already exists in workspace');
  if (row.sequence_exists) issues.push('Sequence already exists in workspace');
  if (row.sequence_circularised_exists) issues.push('Circularized sequence already exists in workspace');
  if (row.duplicated_name) issues.push('Name duplicated in uploaded files');
  if (row.duplicated_seguid) issues.push('Sequence duplicated in uploaded files');
  return issues;
}

export function sequenceRowStatus(row) {
  if (row.reading_error) {
    return 'error';
  }
  return sequenceRowIssues(row).length > 0 ? 'warning' : 'clear';
}

export function getSequenceRowsInfo(rows) {
  const errorRows = rows.filter((row) => sequenceRowStatus(row) === 'error');
  const warningRows = rows.filter((row) => sequenceRowStatus(row) === 'warning');
  const clearRows = rows.filter((row) => sequenceRowStatus(row) === 'clear');
  const orderedRows = [...errorRows, ...warningRows, ...clearRows];
  const clearAndWarningRows = [...warningRows, ...clearRows];
  const clearRowsCount = clearRows.length;
  const warningRowsCount = warningRows.length;
  const errorRowsCount = errorRows.length;
  const totalRowsCount = rows.length;
  return {
    errorRows,
    warningRows,
    clearRows,
    orderedRows,
    clearAndWarningRows,
    clearRowsCount,
    warningRowsCount,
    errorRowsCount,
    totalRowsCount,
  };
}

const FINAL_FASTQ_SUFFIX = '.final.fastq';

/** Sample name of a sequencing run file, e.g. 'A1-P1' for 'A1-P1.final.fastq'. */
export const fastqSampleName = (file) => file.name.slice(0, -FINAL_FASTQ_SUFFIX.length);

/** The *.final.fastq files of a zipped sequencing run, with one folder per sample. */
export async function finalFastqFilesFromZip(zipFile) {
  const files = await extractFilesFromZip(zipFile, (path) => path.toLowerCase().endsWith(FINAL_FASTQ_SUFFIX));
  const names = files.map((file) => file.name);
  const repeated = [...new Set(names.filter((name, i) => names.indexOf(name) !== i))];
  if (repeated.length > 0) {
    throw new Error(`Several files with the same name in the zip file: ${repeated.join(', ')}`);
  }
  return files;
}

/**
 * A row of the table to link a sequencing file to a sample:
 * - uid: UID of the sample the file goes to, null if not chosen yet
 * - sample: the existing sample with that UID (with its sequence), null for a new sample
 * - sequence: the sequence of the sample: that of the existing sample, or the one chosen for the new sample (null
 *   if not chosen yet)
 * - matchedByRead: the sequence was found by "Find exact matches" (the read is that sequence)
 * - candidates: sequences found by "Find exact matches" when there were several, for the user to choose
 * - skip: the file is not linked
 */
export const linkRow = (file, sample = null) => ({
  sampleName: fastqSampleName(file),
  file,
  uid: sample?.uid ?? null,
  sample,
  sequence: sample?.sequence ?? null,
  matchedByRead: false,
  candidates: [],
  skip: false,
});

/**
 * The row with another sample, target ({ uid, sample }, sample null for a new sample, see SampleTargetSelect), or
 * without sample if target is null. A new sample keeps the sequence of the previous sample (existing or new).
 */
export function withTarget(row, target) {
  if (!target) {
    return { ...row, uid: null, sample: null, sequence: null, matchedByRead: false };
  }
  if (target.sample) {
    return { ...row, uid: target.uid, sample: target.sample, sequence: target.sample.sequence, matchedByRead: false };
  }
  // The sequence of an existing sample was not matched by read
  return { ...row, uid: target.uid, sample: null, matchedByRead: !row.sample && row.matchedByRead };
}

/**
 * The row with the sequences that are exactly its read (see "Find exact matches"), null if the file could not be
 * read: a new sample named as the file with the sequence if there is one, the candidates to choose from if there
 * are several. Rows with a sample, skipped, or without matches are not changed.
 */
export function withMatches(row, matches) {
  if (!matches?.length || row.skip || row.uid) {
    return row;
  }
  const single = matches.length === 1;
  return {
    ...row,
    uid: row.sampleName,
    sample: null,
    sequence: single ? matches[0] : null,
    matchedByRead: single,
    candidates: single ? [] : matches,
  };
}

/** The existing sample of the row already has a sequencing file with the name of the file. */
export const isAlreadyLinked = (row) => Boolean(row.sample?.sequencing_files?.some(({ original_name: name }) => name === row.file.name));

/** The file of the row is to be linked: not skipped, and not already linked to its sample. */
const isLinked = (row) => !row.skip && !isAlreadyLinked(row);

/**
 * Status of each row: { status, duplicates, conflict, waitingFor, blocking }
 * - status: 'skip', 'already_linked' (the existing sample already has the file, not linked again), 'existing'
 *   (existing sample), 'new' (new sample with its sequence), 'no_sample' (no sample chosen), 'no_sequence' (new
 *   sample without sequence)
 * - duplicates: sample names of the other rows that link a file to the same sample (allowed, e.g. two reads of
 *   the same colony, but flagged in case it is a mistake)
 * - conflict: the rows that create this new sample give it different sequences
 * - waitingFor: sample names of the other rows that create this new sample without a sequence. A new sample is
 *   created with all its files at once, otherwise the rows left would create a sample that already exists
 * - blocking: the file is not linked until this is fixed (the other files can be)
 */
export function linkRowStatuses(rows) {
  // A Map, as a UID can be any string (e.g. 'constructor', which a plain object already has)
  const byUid = new Map();
  rows.forEach((row) => {
    if (isLinked(row) && row.uid) {
      const key = row.uid.toLowerCase();
      byUid.set(key, [...(byUid.get(key) ?? []), row]);
    }
  });
  return rows.map((row) => {
    if (row.skip) {
      return { status: 'skip', duplicates: [], conflict: false, waitingFor: [], blocking: false };
    }
    if (isAlreadyLinked(row)) {
      return { status: 'already_linked', duplicates: [], conflict: false, waitingFor: [], blocking: false };
    }
    if (!row.uid) {
      return { status: 'no_sample', duplicates: [], conflict: false, waitingFor: [], blocking: true };
    }
    const sameUid = byUid.get(row.uid.toLowerCase());
    const duplicates = sameUid.filter((other) => other !== row).map((other) => other.sampleName);
    if (row.sample) {
      return { status: 'existing', duplicates, conflict: false, waitingFor: [], blocking: false };
    }
    const sequenceIds = new Set(sameUid.filter((other) => !other.sample && other.sequence).map((other) => other.sequence.id));
    const conflict = sequenceIds.size > 1;
    const status = row.sequence ? 'new' : 'no_sequence';
    const waitingFor = sameUid.filter((other) => other !== row && !other.sequence).map((other) => other.sampleName);
    return { status, duplicates, conflict, waitingFor, blocking: conflict || status === 'no_sequence' || waitingFor.length > 0 };
  });
}

/** The rows that are linked when submitting: with a sample (and the sequence of a new one), and nothing to fix. */
export function readyRows(rows) {
  const statuses = linkRowStatuses(rows);
  return rows.filter((_row, i) => ['existing', 'new'].includes(statuses[i].status) && !statuses[i].blocking);
}

/** The rows that are linked, as [{ sampleUid, sequenceId, file }], sequenceId '' for existing samples. */
export function linkEntries(rows) {
  return readyRows(rows)
    .map((row) => ({ sampleUid: row.uid, sequenceId: row.sample ? '' : String(row.sequence.id), file: row.file }));
}

/** Number of samples that linking the rows creates. */
export function newSampleCount(rows) {
  return new Set(readyRows(rows).filter((row) => !row.sample).map((row) => row.uid.toLowerCase())).size;
}

/**
 * The rows as they are first shown: the ones without sample (to fill in) first, then the ones with a sample, then
 * the ones already linked, by sample name. They are not sorted again, so that rows do not move while filling them.
 */
export function sortLinkRows(rows) {
  const statuses = linkRowStatuses(rows);
  const rank = { no_sample: 0, already_linked: 2 };
  return rows
    .map((row, i) => ({ row, rank: rank[statuses[i].status] ?? 1 }))
    .sort((a, b) => a.rank - b.rank || a.row.sampleName.localeCompare(b.row.sampleName))
    .map(({ row }) => row);
}

/** Rows info of a bulk preview (see BulkUploadPreviewTableWrapper), from the status of each row. */
function rowsInfoByStatus(rows, statusOf) {
  const errorRows = rows.filter((row) => statusOf(row) === 'error');
  const warningRows = rows.filter((row) => statusOf(row) === 'warning');
  const clearRows = rows.filter((row) => statusOf(row) === 'clear');
  return {
    errorRows,
    warningRows,
    clearRows,
    orderedRows: [...errorRows, ...warningRows, ...clearRows],
    clearAndWarningRows: [...warningRows, ...clearRows],
    clearRowsCount: clearRows.length,
    warningRowsCount: warningRows.length,
    errorRowsCount: errorRows.length,
    totalRowsCount: rows.length,
  };
}

const trimmed = (value) => String(value ?? '').trim();

/** Line numbers (as in the file, with the header in line 1) of the rows without a value in column. */
function linesWithout(rows, column) {
  return rows.map((row, i) => (row[column] ? null : i + 2)).filter((line) => line !== null);
}

// --- Bulk rename of samples (columns uid, new_uid) ---

export function prepareSampleRenameRowsForValidation(rows) {
  const items = (rows ?? [])
    .map((row) => ({ uid: trimmed(row.uid), new_uid: trimmed(row.new_uid) }))
    .filter((item) => item.uid || item.new_uid);
  if (items.length < 1) {
    throw new Error('File does not contain samples to rename');
  }
  const missingUid = linesWithout(items, 'uid');
  if (missingUid.length > 0) {
    throw new Error(`Rows without uid (lines ${missingUid.join(', ')})`);
  }
  const missingNewUid = linesWithout(items, 'new_uid');
  if (missingNewUid.length > 0) {
    throw new Error(`Rows without new_uid (lines ${missingNewUid.join(', ')})`);
  }
  return items;
}

export function sampleRenameRowIssues(row) {
  const issues = [];
  if (row.not_found) issues.push('Sample not found');
  if (row.uid_duplicated) issues.push('Sample renamed in several rows');
  if (row.unchanged) issues.push('New UID is the current UID');
  if (row.new_uid_invalid) issues.push("Invalid new UID: it cannot be '.' or '..', or contain '/', '\\' or control characters");
  if (row.new_uid_exists) issues.push('New UID already used by another sample');
  if (row.new_uid_duplicated) issues.push('New UID duplicated in uploaded file');
  return issues;
}

export function sampleRenameRowStatus(row) {
  return sampleRenameRowIssues(row).length > 0 ? 'error' : 'clear';
}

export function getSampleRenameRowsInfo(rows) {
  return rowsInfoByStatus(rows, sampleRenameRowStatus);
}

// --- Bulk update of sequences (columns name, new_name, new_sample_uid) ---

export function prepareSequenceUpdateRowsForValidation(rows) {
  const items = (rows ?? [])
    .map((row) => ({ name: trimmed(row.name), new_name: trimmed(row.new_name), new_sample_uid: trimmed(row.new_sample_uid) }))
    .filter((item) => item.name || item.new_name || item.new_sample_uid);
  if (items.length < 1) {
    throw new Error('File does not contain sequences to update');
  }
  const missingName = linesWithout(items, 'name');
  if (missingName.length > 0) {
    throw new Error(`Rows without name (lines ${missingName.join(', ')})`);
  }
  return items;
}

/** The errors (the row cannot be submitted) and warnings of a row. */
export function sequenceUpdateRowIssues(row) {
  const errors = [];
  const warnings = [];
  if (row.not_found) errors.push('Sequence not found');
  if (row.ambiguous) errors.push('Several sequences with this name');
  if (row.name_duplicated) errors.push('Sequence updated in several rows');
  if (row.nothing_to_do) errors.push('No new name or new sample UID');
  // Template sequence names are unique, other sequences can share a name
  const nameIssues = row.is_template ? errors : warnings;
  if (row.new_name_exists) nameIssues.push(row.is_template ? 'New name already used by another template sequence' : 'New name already used by another sequence');
  if (row.new_name_duplicated) nameIssues.push('New name duplicated in uploaded file');
  if (row.sample_uid_invalid) errors.push("Invalid sample UID: it cannot be '.' or '..', or contain '/', '\\' or control characters");
  if (row.sample_uid_exists) errors.push('Sample UID already exists in workspace');
  if (row.sample_uid_duplicated) errors.push('Sample UID duplicated in uploaded file');
  return { errors, warnings };
}

export function sequenceUpdateRowStatus(row) {
  const { errors, warnings } = sequenceUpdateRowIssues(row);
  if (errors.length > 0) return 'error';
  return warnings.length > 0 ? 'warning' : 'clear';
}

export function getSequenceUpdateRowsInfo(rows) {
  return rowsInfoByStatus(rows, sequenceUpdateRowStatus);
}
