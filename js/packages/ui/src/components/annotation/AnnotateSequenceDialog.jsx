import React from 'react';
import { Alert, FormControlLabel, Radio, RadioGroup, Typography } from '@mui/material';
import { useDispatch, useStore } from 'react-redux';
import { cloningActions } from '@opencloning/store/cloning';
import error2String from '@opencloning/utils/error2String';
import useBackendHttpClient from '../../hooks/useBackendHttpClient';
import useCloningAlerts from '../../hooks/useCloningAlerts';
import useLoadingTask from '../../hooks/useLoadingTask';
import useStoreEditor from '../../hooks/useStoreEditor';
import FormDialog from '../common/FormDialog';
import ExternalLink from '../common/ExternalLink';

const { updateSequence } = cloningActions;

/** Annotate the features of a sequence with pLannotate, replacing its content (the bases do not change). */
function AnnotateSequenceDialog({ id, dialogOpen, setDialogOpen }) {
  const [error, setError] = React.useState(null);
  const [loading, setLoading] = React.useState(false);
  const [keepFeatures, setKeepFeatures] = React.useState(false);
  const store = useStore();
  const dispatch = useDispatch();
  const httpClient = useBackendHttpClient();
  const { addAlert } = useCloningAlerts();
  const { updateStoreEditor } = useStoreEditor();
  const withLoading = useLoadingTask();

  const annotate = async () => {
    const sequence = store.getState().cloning.sequences.find((s) => s.id === id);
    setError(null);
    setLoading(true);
    try {
      // The response replaces the sequence, so block the UI: it cannot be edited (or the selection changed) meanwhile
      const { data: newSequence } = await withLoading(
        () => httpClient.post('annotate/plannotate', sequence, { params: { keep_features: keepFeatures } }),
        'Annotating with pLannotate...',
      );
      dispatch(updateSequence(newSequence));
      if (store.getState().cloning.mainSequenceId === id) {
        updateStoreEditor('mainEditor', id);
      }
      addAlert({ message: 'Sequence annotated with pLannotate', severity: 'success' });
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
      title="Annotate features"
      submitLabel={loading ? 'Annotating...' : 'Annotate'}
      submitDisabled={loading}
      onSubmit={annotate}
      className="annotate-sequence-dialog"
    >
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
      {error && <Alert severity="error" sx={{ mt: 2 }}>{error2String(error)}</Alert>}
    </FormDialog>
  );
}

export default AnnotateSequenceDialog;
