import React from 'react';
import { InputAdornment, TextField } from '@mui/material';

// The settings of how primers anneal to a template, shared by the forms that find where primers bind
// (PCR, oligo hybridization, primer mapping). Other props go to the TextField, so they can be controlled
// (value, onChange) or not (inputRef, defaultValue). The input only accepts whole numbers from its minimum,
// so event.target.validity.valid says whether the value is one.

export function MinimalAnnealingField({ slotProps, ...props }) {
  return (
    <TextField
      label="Minimal annealing length"
      type="number"
      {...props}
      slotProps={{
        ...slotProps,
        input: { endAdornment: <InputAdornment position="end">bp</InputAdornment>, ...slotProps?.input },
        htmlInput: { min: 1, step: 1, ...slotProps?.htmlInput },
      }}
    />
  );
}

export function AllowedMismatchesField({ slotProps, ...props }) {
  return (
    <TextField
      label="Mismatches allowed"
      type="number"
      {...props}
      slotProps={{ ...slotProps, htmlInput: { min: 0, step: 1, ...slotProps?.htmlInput } }}
    />
  );
}
