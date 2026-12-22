import React from 'react';
import { shallowEqual, useDispatch, useSelector } from 'react-redux';
import { InputLabel, MenuItem, FormControl, Select } from '@mui/material';
import { AutoFixHigh as AnnotateIcon } from '@mui/icons-material';
import { getInputSequencesFromSourceId } from '@opencloning/store/cloning_utils';
import { cloningActions } from '@opencloning/store/cloning';
import useDatabase from '../../hooks/useDatabase';
import { useConfig } from '../../hooks/useConfig';
import SourceTitle from './SourceTitle';
import { sourceTypeLabels } from './sourceTypeLabels';

const { replaceSource } = cloningActions;

const sourceOption = (type) => <MenuItem key={type} value={type}>{sourceTypeLabels[type]}</MenuItem>;

function SourceTypeSelector({ source }) {
  const { id: sourceId, type: sourceType } = source;
  const dispatch = useDispatch();
  const database = useDatabase();
  const sourceIsPrimerDesign = useSelector((state) => Boolean(state.cloning.sequences.find((e) => e.id === source.id)?.primer_design));
  const { noExternalRequests, enablePlannotate, staticContentPath } = useConfig();

  const onChange = (event) => {
    // Clear the source other than these fields
    dispatch(replaceSource({
      id: sourceId,
      type: event.target.value,
      input: source.input
    }));
  };
  const inputSequences = useSelector((state) => getInputSequencesFromSourceId(state, sourceId), shallowEqual);
  const sequencesExist = useSelector((state) => state.cloning.sequences.length > 0, shallowEqual);
  const options = [];
  if (inputSequences.length === 0) {
    options.push(sourceOption('UploadedFileSource'));
    if (staticContentPath) {
      options.push(sourceOption('LocalFileSource'));
    }
    if (!noExternalRequests) {
      options.push(sourceOption('RepositoryIdSource'));
      options.push(sourceOption('GenomeCoordinatesSource'));
    }
    options.push(sourceOption('ManuallyTypedSource'));
    options.push(sourceOption('OligoHybridizationSource'));
    if (database) {
      options.push(<MenuItem key="DatabaseSource" value="DatabaseSource">{`Import from ${database.name}`}</MenuItem>);
    }
    if (sequencesExist) {
      options.push(sourceOption('CopySequence'));
    }
  } else {
    // See https://github.com/OpenCloning/OpenCloning_frontend/issues/101
    if (inputSequences.length < 2) {
      options.push(sourceOption('RestrictionEnzymeDigestionSource'));
      options.push(sourceOption('PCRSource'));
      options.push(sourceOption('PolymeraseExtensionSource'));
      options.push(sourceOption('ReverseComplementSource'));
      if (enablePlannotate) {
        // Annotation used to be a source type: tell users where it is now (it cannot be selected)
        options.push(
          <MenuItem key="AnnotationMoved" value="AnnotationMoved" data-label="Annotate features" disabled>
            {'Annotate features (moved to the '}
            <AnnotateIcon fontSize="small" sx={{ mx: 0.5 }} />
            {' icon on the sequence)'}
          </MenuItem>,
        );
      }
    }
    options.push(sourceOption('LigationSource'));
    options.push(sourceOption('GibsonAssemblySource'));
    options.push(sourceOption('HomologousRecombinationSource'));
    options.push(sourceOption('CRISPRSource'));
    options.push(sourceOption('RestrictionAndLigationSource'));
    options.push(sourceOption('OverlapExtensionPCRLigationSource'));
    options.push(sourceOption('InFusionSource'));
    options.push(sourceOption('InVivoAssemblySource'));
    options.push(sourceOption('GatewaySource'));
    options.push(sourceOption('CreLoxRecombinationSource'));
    options.push(sourceOption('RecombinaseSource'));
  }

  // Sort options by text content
  // data-label: for options whose children are not only text
  const optionLabel = (option) => option.props['data-label'] ?? option.props.children;
  options.sort((a, b) => optionLabel(a).localeCompare(optionLabel(b)));

  return (
    <>
      {!sourceType && (<SourceTitle className="empty-source-title">{inputSequences.length === 0 ? 'Import a sequence' : 'Use this sequence'}</SourceTitle>)}
      <FormControl fullWidth data-tour="source-type-select">
        <InputLabel id={`select-source-${sourceId}-label`}>Source type</InputLabel>
        <Select
          value={sourceType || ''}
          onChange={onChange}
          labelId={`select-source-${sourceId}-label`}
          // Note how you have to set the label in two places
          // see https://stackoverflow.com/questions/67064682/material-ui-outlined-select-label-is-not-rendering-properly
          label="Source type"
          disabled={sourceIsPrimerDesign}
        >
          {options}
        </Select>
      </FormControl>
    </>

  );
}

export default SourceTypeSelector;
