import React from 'react';
import { Paper, TableContainer, TablePagination, Typography } from '@mui/material';

/**
 * The table of a list page (sequences, primers, lines...), with the pagination of the results under it, and a
 * message when there are none. itemsName is the plural name of the rows (e.g. 'primers'), and filters the filters
 * of the request: the message says whether nothing matches them or there is nothing at all.
 * onPaginationChange runs when the page or the number of rows per page changes.
 */
function ListTableContainer({
  children, total, page, setPage, rowsPerPage, setRowsPerPage, onPaginationChange, itemsName, filters = {},
}) {
  const isFiltered = Object.values(filters).some((value) => value !== undefined);
  return (
    <TableContainer component={Paper}>
      {children}
      {total === 0 && (
        <Typography color="text.secondary" sx={{ p: 4, textAlign: 'center' }} data-testid="list-table-empty-message">
          {isFiltered ? `No ${itemsName} match the search.` : `No ${itemsName} yet.`}
        </Typography>
      )}
      <TablePagination
        component="div"
        count={total}
        page={page}
        onPageChange={(_, newPage) => {
          setPage(newPage);
          onPaginationChange?.();
        }}
        rowsPerPage={rowsPerPage}
        onRowsPerPageChange={(e) => {
          setRowsPerPage(parseInt(e.target.value, 10));
          setPage(0);
          onPaginationChange?.();
        }}
        rowsPerPageOptions={[10, 25, 50]}
      />
    </TableContainer>
  );
}

export default ListTableContainer;
