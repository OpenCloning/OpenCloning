import React from 'react';
import { Button, Stack, Typography } from '@mui/material';
import { Delete as DeleteIcon } from '@mui/icons-material';

import ConfirmMutationDialog from './ConfirmMutationDialog';

function DeleteResourceButton({
  mutation,
  disabledReason,
  buttonLabel,
  confirmTitle,
  confirmContent,
  confirmButtonText = 'Confirm delete',
  dataTestId,
}) {
  const [isOpen, setIsOpen] = React.useState(false);
  const isDisabled = Boolean(disabledReason);
  const reasonId = React.useId();

  return (
    <>
      {/* The reason is shown next to the button, not in a tooltip: a disabled button gets no hover or focus */}
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <Button
          variant="outlined"
          color="error"
          startIcon={<DeleteIcon />}
          onClick={() => setIsOpen(true)}
          disabled={isDisabled}
          aria-describedby={isDisabled ? reasonId : undefined}
          data-testid={dataTestId}
        >
          {buttonLabel}
        </Button>
        {isDisabled && (
          <Typography id={reasonId} variant="body2" color="text.secondary" data-testid={`${dataTestId}-reason`}>
            {disabledReason}
          </Typography>
        )}
      </Stack>
      <ConfirmMutationDialog
        open={isOpen}
        onClose={() => setIsOpen(false)}
        mutation={mutation}
        title={confirmTitle}
        content={confirmContent}
        confirmButtonText={confirmButtonText}
      />
    </>
  );
}

export default DeleteResourceButton;
