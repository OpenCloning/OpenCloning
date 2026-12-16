import React from 'react';
import { Visibility as VisibilityIcon, Download as DownloadIcon, Edit as EditIcon, Rule as CheckIcon, AutoFixHigh as AnnotateIcon } from '@mui/icons-material';
import { useDispatch, useSelector, useStore } from 'react-redux';
import { Box, Tooltip } from '@mui/material';
import { isEqual } from 'lodash-es';
import { cloningActions } from '@opencloning/store/cloning';
import useStoreEditor from '../hooks/useStoreEditor';
import DownloadSequenceFileDialog from './DownloadSequenceFileDialog';
import EditSequenceNameDialog from './EditSequenceNameDialog';
import VerificationFileDialog from './verification/VerificationFileDialog';
import AnnotateSequenceDialog from './annotation/AnnotateSequenceDialog';
import SubmitToDatabaseDialog from './form/SubmitToDatabaseDialog';
import ExternalLink from './common/ExternalLink';
import { getSourceDatabaseId } from '@opencloning/store/cloning_utils';
import useDatabase from '../hooks/useDatabase';

function MainSequenceCheckBox({ id }) {
  const [downloadDialogOpen, setDownloadDialogOpen] = React.useState(false);
  const [editNameDialogOpen, setEditNameDialogOpen] = React.useState(false);
  const [verificationDialogOpen, setVerificationDialogOpen] = React.useState(false);
  const [eLabDialogOpen, setELabDialogOpen] = React.useState(false);
  const [annotateDialogOpen, setAnnotateDialogOpen] = React.useState(false);
  const dispatch = useDispatch();
  const database = useDatabase();
  const { updateStoreEditor } = useStoreEditor();
  const store = useStore();
  const { setMainSequenceId, setCurrentTab } = cloningActions;
  const mainSequenceId = useSelector((state) => state.cloning.mainSequenceId);
  const hasVerificationFiles = useSelector((state) => state.cloning.files.some((file) => file.sequence_id === id));

  const databaseId = useSelector((state) => getSourceDatabaseId(state.cloning.sources, id), isEqual);
  const hasDatabaseId = Boolean(databaseId);
  const toggleMain = () => {
    const { mainSequenceId } = store.getState().cloning;
    if (mainSequenceId !== id) {
      dispatch(setMainSequenceId(id));
      updateStoreEditor('mainEditor', id);
    }
    dispatch(setCurrentTab(3));
    // TODO: ideally this should be done with a ref
    document.getElementById('opencloning-app-tabs')?.scrollIntoView();
  };
  const tooltipText = <div className="tooltip-text">See sequence in main editor</div>;

  const DatabaseIcon = hasDatabaseId ? database?.DatabaseIcon : database?.SubmitIcon;

  return (
    <Box className="node-corner" sx={{ position: 'absolute', right: '-1px', top: '1px', display: 'flex', gap: '.2em' }}>
      {downloadDialogOpen && <DownloadSequenceFileDialog {...{ id, dialogOpen: downloadDialogOpen, setDialogOpen: setDownloadDialogOpen }} />}
      {editNameDialogOpen && <EditSequenceNameDialog {...{ id, dialogOpen: editNameDialogOpen, setDialogOpen: setEditNameDialogOpen }} />}
      {verificationDialogOpen && <VerificationFileDialog {...{ id, dialogOpen: verificationDialogOpen, setDialogOpen: setVerificationDialogOpen }} />}
      {eLabDialogOpen && <SubmitToDatabaseDialog {...{ id, dialogOpen: eLabDialogOpen, setDialogOpen: setELabDialogOpen, resourceType: 'sequence' }} />}
      {annotateDialogOpen && <AnnotateSequenceDialog {...{ id, dialogOpen: annotateDialogOpen, setDialogOpen: setAnnotateDialogOpen }} />}
      {database && (
        hasDatabaseId ? (
          <Tooltip title={`Stored in ${database.name}`} placement="top">
            <ExternalLink href={database.getSequenceLink(databaseId)} sx={{ display: 'flex' }}>
              <DatabaseIcon className="node-corner-icon" sx={{ color: 'success.main' }} />
            </ExternalLink>
          </Tooltip>
        ) : (
          <Tooltip title={`Submit to ${database.name}`} placement="top">
            <DatabaseIcon
              onClick={() => setELabDialogOpen(true)}
              type="button"
              className="node-corner-icon"
              sx={{ color: 'action.active', cursor: 'pointer' }}
            />
          </Tooltip>
        )
      )}
      <Tooltip title="Verification files" placement="top">
        <CheckIcon onClick={() => setVerificationDialogOpen(true)} type="button" className="node-corner-icon" sx={{ color: hasVerificationFiles ? 'success.main' : 'action.active', cursor: 'pointer', '&:hover': { filter: 'brightness(70%)' } }} />
      </Tooltip>
      {/* Always shown: primers can be mapped without pLannotate */}
      <Tooltip title="Annotate sequence" placement="top">
        <AnnotateIcon onClick={() => setAnnotateDialogOpen(true)} type="button" data-tour="annotate-sequence" className="node-corner-icon" sx={{ color: 'action.active', cursor: 'pointer', '&:hover': { filter: 'brightness(70%)' } }} />
      </Tooltip>
      <Tooltip title="Change name" placement="top">
        <EditIcon onClick={() => setEditNameDialogOpen(true)} type="button" data-tour="rename-sequence" className="node-corner-icon" sx={{ color: 'action.active', cursor: 'pointer', '&:hover': { filter: 'brightness(70%)' } }} />
      </Tooltip>
      <Tooltip title={tooltipText} placement="top">
        <VisibilityIcon onClick={toggleMain} type="button" data-tour="view-sequence" className="node-corner-icon" sx={{ cursor: 'pointer', color: (id === mainSequenceId) ? 'success.main' : 'action.active', '&:hover': { filter: 'brightness(70%)' } }} />
      </Tooltip>
      <Tooltip title="Download sequence" placement="top">
        <DownloadIcon onClick={() => setDownloadDialogOpen(true)} type="button" data-tour="download-sequence" className="node-corner-icon" sx={{ color: 'action.active', cursor: 'pointer', '&:hover': { filter: 'brightness(70%)' } }} />
      </Tooltip>
    </Box>
  );
}

export default MainSequenceCheckBox;
