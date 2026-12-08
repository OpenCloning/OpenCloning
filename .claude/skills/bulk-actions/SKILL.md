---
name: bulk-actions
description: How bulk actions work in OpenCloningDB (upload a .csv/.tsv or files, validate every row on the server, preview the rows with their errors and warnings, then submit). Use when adding or changing a bulk upload, bulk import, bulk rename or other bulk action, a validate-upload endpoint, a bulk preview table, or a bulk submission template, in python/packages/opencloning-db or js/apps/opencloningdb.
---

# Bulk actions in OpenCloningDB

Every bulk action works the same way. Build a new one from the existing pieces below, and copy
the closest existing action, not a blank file. Primers are the simplest complete example.

1. The user picks a file. The frontend parses and normalizes it, but doesn't validate it.
2. `POST /<resource>/validate-upload` returns one row per item, made of the submitted values and
   boolean flags (`name_exists`, `uid_duplicated`, ...). Nothing is written.
3. The preview shows the rows by status (error, warning, clear), each with its issues.
4. `POST /<resource>/bulk` validates again and writes nothing if any row has an error. In that case
   it returns 409 with the validation rows, and the preview shows them again.

## Backend (`python/packages/opencloning-db/src/opencloning_db/`)

- **Models** (`apimodels.py`): a `<X>BulkSubmission` model for the input row, and a `<X>BulkRow`
  model that extends it with one bool per flag. See `PrimerBulkSubmission` and `PrimerBulkRow`.
- **Flags**: one function per resource builds the rows (`_primer_bulk_rows_with_flags` in
  `routers/primers.py`). It runs one query per kind of check for the whole file, not one per row.
  The validate endpoint and the submit endpoint both call it, so their checks are the same.
- **Shared helpers** (`bulk_validation.py`): `frequency_duplicates` (values repeated in the file),
  `bulk_conflict_response` (the 409 with rows), and `bulk_commit_or_conflict` (commit all rows in one
  transaction, and answer the 409 if a concurrent write breaks a unique constraint).
- **Permissions**: validate uses `get_viewer_workspace_ctx`, submit uses `get_editor_workspace_ctx`.
- **Warnings**: when some flags are warnings and not errors, submit takes a `strict` query parameter.
  With `strict=true` (the default), warnings also block the import. See `_has_any_conflict` in
  `routers/primers.py`.
- **Tests** go in `tests/test_<resource>.py`, next to the other tests of the resource.

## Frontend

- **Endpoints**: `js/packages/opencloningdb/src/endpoints.js` (`primersValidateUpload`,
  `primersBulk`).
- **Flow**: `useBulkUploadFlow` (`js/apps/opencloningdb/src/components/bulk_upload/`) holds the modal
  state, the validate and submit mutations, the handling of 409 rows, the success alert and the
  viewer check. Every bulk button uses it.
- **Parsing**: `delimitedFileToJson(file, requiredHeaders, true)` from `@opencloning/utils/fileParsers`,
  then a `normalize<X>Submission` per row from `js/apps/opencloningdb/src/utils/bulk_upload.js`.
- **Issues and status**: also in `utils/bulk_upload.js`: one function turns a row's flags into issue
  messages, one gives its status from them, and one groups the rows by status for the preview.
- **Preview** (from `@opencloning/opencloningdb`): `BulkUploadModal`, `BulkUploadPreview` (pass it the
  grouping function and a `renderTable`), `PreviewTable` and `CommonTableRow`. The `importMode` prop
  of `BulkUploadPreview` decides the import buttons: the default `clearAndWarnings` offers "import
  clear rows" and "import with warnings too" (sent as `strict`), and `allClearRequired` imports only
  when every row is clear.
- **Button**: `BulkUploadMenuButton` (upload and download-template menu). Templates are `.tsv` files in
  `js/apps/opencloningdb/public/bulk_submission_templates/`, listed in `bulkSubmissionTemplates.js`.
- **Tests**: unit tests in `utils/bulk_upload.test.js`, and e2e tests in
  `js/cypress/e2e/group-opencloningdb*/<resource>_edit.cy.js`.

## Duplicates not to extend

Some of this code was copied for each resource instead of shared. A new action must not add one more
copy. Extract a shared helper, move the existing copies onto it in the same change, and use it.

- The grouping functions (`getPrimerRowsInfo`, `getSequenceRowsInfo`, `getLineBulkRowsInfo`,
  `getTemplateSequenceRowsInfo` in `utils/bulk_upload.js`, and `getCloningStrategyRowsInfo` in
  `js/packages/opencloningdb/src/bulk_upload/bulk_upload_utils.js`) differ only in their status
  function. A shared `rowsInfoByStatus(rows, statusOf)` belongs in the `opencloningdb` package, next to
  `BulkUploadPreview`, which uses its result.
- The `_has_any_*_conflict` functions in the routers each list a resource's error flags. The flags
  of a row model could live in one place, e.g. a `has_error` property on the row model.

## Bulk actions with their own flow

Two actions don't use `useBulkUploadFlow`, so read them before you change them:

- Cloning strategies (`/sequences/cloning_strategy/bulk`) go through
  `SubmitCloningStrategiesInBulkComponent` in the `opencloningdb` package, which the Assembler of the
  cloning UI also uses, through the database interface. Its preview still uses `BulkUploadPreview`.
- Linking sequencing files (`/sequence_samples/sequencing_files/bulk`, in
  `BulkLinkSequencingFilesButton`) reads a zip and matches files to samples on the client.
