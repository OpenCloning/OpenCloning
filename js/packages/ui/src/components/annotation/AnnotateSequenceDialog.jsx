import React from 'react';
import {
  Alert, FormControlLabel, InputAdornment, MenuItem, Radio, RadioGroup, Stack, TextField, Typography,
} from '@mui/material';
import { useDispatch, useSelector, useStore } from 'react-redux';
import { cloningActions } from '@opencloning/store/cloning';
import error2String from '@opencloning/utils/error2String';
import { getPrimerMappingSites } from '@opencloning/utils/primerMapping';
import useBackendHttpClient from '../../hooks/useBackendHttpClient';
import useCloningAlerts from '../../hooks/useCloningAlerts';
import useLoadingTask from '../../hooks/useLoadingTask';
import useStoreEditor from '../../hooks/useStoreEditor';
import { useConfig } from '../../hooks/useConfig';
import FormDialog from '../common/FormDialog';
import ExternalLink from '../common/ExternalLink';
import { AllowedMismatchesField, MinimalAnnealingField } from '../form/AnnealingFields';

const { updateSequence } = cloningActions;

function PlannotateOptions({ keepFeatures, setKeepFeatures }) {
  return (
    <>
      <Typography>
        {'Find the features of the sequence with '}
        <ExternalLink href="https://github.com/mmcguffi/pLannotate">pLannotate</ExternalLink>
        .
      </Typography>
      <RadioGroup
        sx={{ mt: 1 }}
        value={keepFeatures ? 'add' : 'replace'}
        onChange={(e) => setKeepFeatures(e.target.value === 'add')}
      >
        <FormControlLabel
          value="replace"
          control={<Radio />}
          label={(
            <>
              <Typography>Replace the current features</Typography>
              <Typography variant="body2" color="text.secondary">
                The current features of the sequence will be replaced by those found by pLannotate.
              </Typography>
            </>
          )}
        />
        <FormControlLabel
          sx={{ mt: 1 }}
          value="add"
          control={<Radio />}
          label={(
            <>
              <Typography>Keep the current features</Typography>
              <Typography variant="body2" color="text.secondary">
                The features found by pLannotate will be added to the current ones (those with the same type and
                location as a current feature are skipped).
              </Typography>
            </>
          )}
        />
      </RadioGroup>
    </>
  );
}

// Each field is { value, valid }, where valid comes from the constraints of its input (required, min, step)
const initialMappingFields = {
  minimalAnnealing: { value: '14', valid: true },
  allowedMismatches: { value: '0', valid: true },
  minimalTm: { value: '', valid: true },
};

/** The parameters of the primer mapping, or null if one is not valid. minimal_tm is left out if empty. */
function primerMappingParams({ minimalAnnealing, allowedMismatches, minimalTm }) {
  if (![minimalAnnealing, allowedMismatches, minimalTm].every((field) => field.valid)) {
    return null;
  }
  const params = { minimal_annealing: Number(minimalAnnealing.value), allowed_mismatches: Number(allowedMismatches.value) };
  if (minimalTm.value !== '') {
    params.minimal_tm = Number(minimalTm.value);
  }
  return params;
}

function MapPrimersOptions({ numberOfPrimers, values, setValues }) {
  const onChange = (key) => (e) => setValues({ ...values, [key]: { value: e.target.value, valid: e.target.validity.valid } });
  if (numberOfPrimers === 0) {
    return <Alert severity="info">Add primers in the Primers tab to map them onto this sequence.</Alert>;
  }
  return (
    <>
      <Typography>
        {`Annotate the sites where the ${numberOfPrimers} primer${numberOfPrimers === 1 ? '' : 's'} of the Primers tab bind. `}
        The melting temperatures use the primer settings of the Settings tab.
      </Typography>
      <Stack spacing={2} sx={{ mt: 2 }}>
        <MinimalAnnealingField
          required
          value={values.minimalAnnealing.value}
          onChange={onChange('minimalAnnealing')}
          error={!values.minimalAnnealing.valid}
        />
        <AllowedMismatchesField
          required
          value={values.allowedMismatches.value}
          onChange={onChange('allowedMismatches')}
          error={!values.allowedMismatches.valid}
        />
        <TextField
          label="Minimal Tm"
          type="number"
          value={values.minimalTm.value}
          onChange={onChange('minimalTm')}
          error={!values.minimalTm.valid}
          helperText="Leave empty to keep every binding site"
          slotProps={{
            input: { endAdornment: <InputAdornment position="end">°C</InputAdornment> },
            // Otherwise the browser only accepts whole numbers
            htmlInput: { step: 'any' },
          }}
        />
      </Stack>
    </>
  );
}

/**
 * Annotate a sequence, replacing its content (the bases do not change): find its features with pLannotate, or
 * map the primers onto it.
 */
function AnnotateSequenceDialog({ id, dialogOpen, setDialogOpen }) {
  const { enablePlannotate } = useConfig();
  const [tool, setTool] = React.useState(enablePlannotate ? 'plannotate' : 'primers');
  const [error, setError] = React.useState(null);
  const [loading, setLoading] = React.useState(false);
  const [keepFeatures, setKeepFeatures] = React.useState(false);
  const [mappingValues, setMappingValues] = React.useState(initialMappingFields);
  const numberOfPrimers = useSelector((state) => state.cloning.primers.length);
  const store = useStore();
  const dispatch = useDispatch();
  const httpClient = useBackendHttpClient();
  const { addAlert } = useCloningAlerts();
  const { updateStoreEditor } = useStoreEditor();
  const withLoading = useLoadingTask();

  const mappingParams = primerMappingParams(mappingValues);
  const submitDisabled = loading || (tool === 'primers' && (numberOfPrimers === 0 || mappingParams === null));

  const request = (sequence) => {
    if (tool === 'plannotate') {
      return withLoading(
        () => httpClient.post('annotate/plannotate', sequence, { params: { keep_features: keepFeatures } }),
        'Annotating with pLannotate...',
      );
    }
    const { primers, globalPrimerSettings } = store.getState().cloning;
    return withLoading(
      () => httpClient.post(
        'annotate/primer_binding_sites',
        { sequence, primers, settings: globalPrimerSettings },
        { params: mappingParams },
      ),
      'Mapping primers...',
    );
  };

  const successAlert = () => {
    if (tool === 'plannotate') {
      return { message: 'Sequence annotated with pLannotate', severity: 'success' };
    }
    const numberOfSites = getPrimerMappingSites(store.getState().cloning.teselaJsonCache[id]).length;
    if (numberOfSites === 0) {
      return { message: 'No primer binds this sequence', severity: 'info' };
    }
    return { message: `Mapped ${numberOfSites} primer binding site${numberOfSites === 1 ? '' : 's'}`, severity: 'success' };
  };

  const annotate = async () => {
    const sequence = store.getState().cloning.sequences.find((s) => s.id === id);
    setError(null);
    setLoading(true);
    try {
      // The response replaces the sequence, so block the UI: it cannot be edited (or the selection changed) meanwhile
      const { data: newSequence } = await request(sequence);
      dispatch(updateSequence(newSequence));
      if (store.getState().cloning.mainSequenceId === id) {
        updateStoreEditor('mainEditor', id);
      }
      addAlert(successAlert());
      setDialogOpen(false);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <FormDialog
      open={dialogOpen}
      onClose={() => setDialogOpen(false)}
      title="Annotate sequence"
      submitLabel={loading ? 'Annotating...' : 'Annotate'}
      submitDisabled={submitDisabled}
      onSubmit={annotate}
      className="annotate-sequence-dialog"
    >
      {enablePlannotate && (
        <TextField
          select
          fullWidth
          label="Annotation tool"
          value={tool}
          onChange={(e) => { setTool(e.target.value); setError(null); }}
          sx={{ mt: 1, mb: 2 }}
          className="annotation-tool-select"
        >
          <MenuItem value="plannotate">pLannotate</MenuItem>
          <MenuItem value="primers">Map primers</MenuItem>
        </TextField>
      )}
      {tool === 'plannotate'
        ? <PlannotateOptions keepFeatures={keepFeatures} setKeepFeatures={setKeepFeatures} />
        : <MapPrimersOptions numberOfPrimers={numberOfPrimers} values={mappingValues} setValues={setMappingValues} />}
      {error && <Alert severity="error" sx={{ mt: 2 }}>{error2String(error)}</Alert>}
    </FormDialog>
  );
}

export default AnnotateSequenceDialog;
