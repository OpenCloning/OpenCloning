import React from 'react';
import { Checkbox, TableCell } from '@mui/material';

/** The cell with the checkbox that selects a row of a table (see useRowSelection). name says which row it is. */
function SelectRowCheckboxCell({ id, name, selectedIds, toggleRow }) {
  return (
    <TableCell padding="checkbox">
      <Checkbox
        size="small"
        checked={selectedIds.has(id)}
        onChange={(e) => toggleRow(id, e)}
        slotProps={{ input: { 'aria-label': `Select ${name}` } }}
      />
    </TableCell>
  );
}

export default SelectRowCheckboxCell;
