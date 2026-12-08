/**
 * The rows info that BulkUploadPreviewTableWrapper (common.jsx) displays, from the status of each row: 'error',
 * 'warning', 'info' (shown, not submitted, e.g. already in the database) or 'clear'. Rows are ordered by status in
 * that order, and the rows that can be submitted are the clear ones, or the clear and warning ones.
 */
export function rowsInfoByStatus(rows, statusOf) {
  const byStatus = { error: [], warning: [], info: [], clear: [] };
  rows.forEach((row) => byStatus[statusOf(row)].push(row));
  const { error: errorRows, warning: warningRows, info: infoRows, clear: clearRows } = byStatus;
  return {
    errorRows,
    warningRows,
    infoRows,
    clearRows,
    orderedRows: [...errorRows, ...warningRows, ...infoRows, ...clearRows],
    clearAndWarningRows: [...warningRows, ...clearRows],
    errorRowsCount: errorRows.length,
    warningRowsCount: warningRows.length,
    infoRowsCount: infoRows.length,
    clearRowsCount: clearRows.length,
    totalRowsCount: rows.length,
  };
}

/* Helpers to display the validation rows returned by the cloning strategy bulk validate endpoint. */

function formatMismatchKind(kind) {
  return String(kind ?? '').replaceAll('_', ' ');
}

export function cloningStrategyRowIssues(row) {
  const issues = [];
  (row.parsing_errors ?? []).forEach((error) => issues.push(error));
  (row.parsing_warnings ?? []).forEach((warning) => issues.push(warning));
  (row.primer_database_id_mismatches ?? []).forEach((mismatch) => {
    issues.push(
      `Primer ${mismatch.primer_id} database_id mismatch: ${formatMismatchKind(mismatch.kind)} (provided ${mismatch.provided_database_id})`,
    );
  });
  (row.sequence_database_id_mismatches ?? []).forEach((mismatch) => {
    issues.push(
      `Sequence ${mismatch.sequence_id} database_id mismatch: ${formatMismatchKind(mismatch.kind)} (provided ${mismatch.provided_database_id})`,
    );
  });
  if (row.already_synced) {
    issues.push('Already synced to this workspace');
  }
  return issues;
}

export function cloningStrategyRowStatus(row) {
  if ((row.parsing_errors ?? []).length > 0) {
    return 'error';
  }
  if (row.already_synced) {
    return 'info';
  }
  if ((row.parsing_warnings ?? []).length > 0) {
    return 'warning';
  }
  if ((row.primer_database_id_mismatches ?? []).length > 0) {
    return 'warning';
  }
  if ((row.sequence_database_id_mismatches ?? []).length > 0) {
    return 'warning';
  }
  return 'clear';
}

export function getCloningStrategyRowsInfo(rows) {
  return rowsInfoByStatus(rows, cloningStrategyRowStatus);
}

/** The rows that can be submitted (not already synced, with a cloning strategy), in the format of the submit endpoint. */
export function rowsToCloningStrategySyncResults(rows) {
  return rows
    .filter((row) => !row.already_synced && row.cloning_strategy)
    .map(({ file_name: fileName, cloning_strategy: cloningStrategy }) => ({
      ['file_name']: fileName,
      ['cloning_strategy']: cloningStrategy,
    }));
}
