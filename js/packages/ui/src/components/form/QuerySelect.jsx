import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Autocomplete, TextField, FormControl, FormHelperText, InputLabel, ListItemButton, MenuItem, Select, Button, Box } from '@mui/material';
import QueryStatusWrapper from './QueryStatusWrapper';
import { AddCircle as AddCircleIcon } from '@mui/icons-material';

export default function QuerySelect({
  query,
  label,
  loadingMessage = 'Loading...',
  errorMessage = 'Could not load options',
  onChange = () => {},
  value,
  multiple = true,
  autoComplete = true,
  getOptionLabel,
  getOptionKey = getOptionLabel,
  autocompleteProps = {},
  inputProps = {},
  onClear = () => {},
  // { label: string, onClick: (inputValue) => any }. The typed text is cleared once onClick
  // resolves, unless it resolves to false (e.g. the action failed and the user may retry).
  noOptionsAction = null,
  ...rest
}) {
  const queryResult = useQuery(query);
  const { data: options = [] } = queryResult;
  const [inputValue, setInputValue] = React.useState('');
  const [internalValue, setInternalValue] = React.useState(() => (multiple ? [] : null));

  const isControlled = value !== undefined;
  const effectiveValue = isControlled ? value : internalValue;

  const isOptionEqualToValue = React.useCallback((option, val) => getOptionKey(option) === getOptionKey(val), [getOptionKey]);

  // Selected + query options so selected items stay visible when typing
  const displayOptions = React.useMemo(() => {
    const selected = multiple ? (effectiveValue || []) : effectiveValue ? [effectiveValue] : [];
    const allOptions = [...selected, ...options];
    return allOptions.filter((obj, index, self) =>
      index === self.findIndex((t) => getOptionKey(t) === getOptionKey(obj))
    );
  }, [effectiveValue, multiple, options, getOptionKey]);

  const handleAutocompleteChange = React.useCallback(
    (event, newValue) => {
      if (!isControlled) setInternalValue(newValue);
      onChange(newValue);
      setInputValue('');
      onClear();
    },
    [onChange, isControlled, onClear],
  );

  const autocompleteValue = effectiveValue !== undefined ? effectiveValue : (multiple ? [] : null);

  const handleNoOptionsAction = React.useCallback(async () => {
    const result = await noOptionsAction.onClick(inputValue);
    if (result === false) return;
    setInputValue('');
    onClear();
  }, [noOptionsAction, inputValue, onClear]);

  const noOptionsText = React.useMemo(() => {
    if (noOptionsAction) {
      return <ListItemButton onClick={handleNoOptionsAction}>
        <AddCircleIcon color="success" />
        <Box component="em" sx={{ ml: 1 }}>{noOptionsAction.label}</Box>
      </ListItemButton>
    }
    return undefined;
  }, [noOptionsAction, handleNoOptionsAction]);

  return (
    <QueryStatusWrapper renderIfLoading={autoComplete} queryResult={queryResult} loadingMessage={loadingMessage} errorMessage={errorMessage}>
      <FormControl {...rest}>
        {autoComplete ? (
          <Autocomplete
            multiple={multiple}
            onChange={handleAutocompleteChange}
            options={displayOptions}
            noOptionsText={noOptionsText}
            getOptionLabel={getOptionLabel}
            getOptionKey={getOptionKey}
            value={autocompleteValue}
            forcePopupIcon
            isOptionEqualToValue={isOptionEqualToValue}
            inputValue={inputValue}
            onInputChange={(event, newInputValue, reason) => {
              if (reason === 'reset') return;
              setInputValue(newInputValue);
            }}
            {...autocompleteProps}
            renderInput={(params) => (
              <TextField
                {...params}
                label={label}
                {...inputProps}
              />
            )}
          />
        ) : (
          <>
            <InputLabel id={`select-${label.replaceAll(' ', '-')}`}>{label}</InputLabel>
            <Select
              multiple={multiple}
              onChange={(event) => {
                const keys = event.target.value;
                const keyList = multiple ? (Array.isArray(keys) ? keys : [keys]) : [keys];
                const nextValue = multiple
                  ? keyList.map((k) => options.find((o) => getOptionKey(o) === k)).filter(Boolean)
                  : options.find((o) => getOptionKey(o) === keys) ?? null;
                if (!isControlled) setInternalValue(nextValue);
                onChange?.(nextValue);
              }}
              value={
                multiple
                  ? (effectiveValue || []).map((o) => getOptionKey(o))
                  : effectiveValue ? getOptionKey(effectiveValue) : ''
              }
              label={label}
              error={options.length === 0}
              inputProps={inputProps}
            >
              {options.map((option) => (
                <MenuItem key={getOptionKey(option)} value={getOptionKey(option)}>
                  {getOptionLabel(option)}
                </MenuItem>
              ))}
            </Select>
            <FormHelperText>{options.length === 0 ? autocompleteProps?.noOptionsText : ''}</FormHelperText>
          </>
        )}
      </FormControl>
    </QueryStatusWrapper>
  );
}
