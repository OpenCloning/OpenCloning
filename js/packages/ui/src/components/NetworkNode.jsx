import React, { useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Box } from '@mui/material';
import { VisibilityOff as VisibilityOffIcon, Visibility as VisibilityIcon, AddCircle as AddCircleIcon } from '@mui/icons-material';
import { isEqual } from 'lodash-es';
import Source from './sources/Source';
import './NetworkTree.css';
import SequenceEditor from './SequenceEditor';
import FinishedSource from './sources/FinishedSource';
import MainSequenceCheckBox from './MainSequenceCheckBox';
import TemplateSequence from './TemplateSequence';
import { getSourceDatabaseId, isSourceATemplate } from '@opencloning/store/cloning_utils';
import { cloningActions } from '@opencloning/store/cloning';
import SourceBox from './sources/SourceBox';
import { getSortedSourceIds } from '@opencloning/utils/network';
import useDatabase from '../hooks/useDatabase';
import { TreeNodeContent, TreeNodeId } from './TreeNode';
import TooltipIconButton from './common/TooltipIconButton';

const { addToSourcesWithHiddenAncestors, removeFromSourcesWithHiddenAncestors, addSequenceInBetween } = cloningActions;

function SequenceContent({ sequenceId, sequenceIsTemplate, isSavedToDatabase }) {
  return (
    <TreeNodeContent isSavedToDatabase={isSavedToDatabase}>
      {sequenceIsTemplate ? (
        <TemplateSequence sequenceId={sequenceId} />
      ) : (
        <>
          <SequenceEditor {...{ sequenceId }} />
          <MainSequenceCheckBox {...{ id: sequenceId }} />
        </>
      )}
      <TreeNodeId isSavedToDatabase={isSavedToDatabase}>{sequenceId}</TreeNodeId>
    </TreeNodeContent>
  );
};

const MemoizedSequenceContent = React.memo(SequenceContent);

function SequenceWrapper({ children, sequenceId, sequenceIsTemplate, isSavedToDatabase }) {
  if (sequenceId === null) {
    return children;
  }
  // in-database is a test hook
  const className = 'sequence-node' + (isSavedToDatabase ? ' in-database' : '');
  return (
    <li key={sequenceId} id={`sequence-${sequenceId}`} className={className}>
      <MemoizedSequenceContent {...{ sequenceId, sequenceIsTemplate, isSavedToDatabase }} />
      <ul>
        {children}
      </ul>
    </li>
  );
}

// A component that renders the ancestry tree
function NetWorkNode({ sourceId }) {
  const tooltipRef = useRef(null);
  const info = useSelector((state) => {
    const s = state.cloning.sources.find((source) => source.id === sourceId);
    const sequenceId = state.cloning.sequences.map((sequence) => sequence.id).includes(s.id) ? s.id : null;
    return {
      sequenceId,
      sourceInput: s.input,
      hasDatabaseId: Boolean(getSourceDatabaseId(state.cloning.sources, s.id)),
      sequenceIsTemplate: sequenceId && state.cloning.sequences.find((sequence) => sequence.id === sequenceId).type === 'TemplateSequence',
      sourceIsTemplate: isSourceATemplate(state.cloning, sourceId),
    };
  }, isEqual);
  const { sequenceId, sourceInput, hasDatabaseId, sequenceIsTemplate, sourceIsTemplate } = info;
  const ancestorsHidden = useSelector((state) => state.cloning.sourcesWithHiddenAncestors.includes(sourceId));
  const parentSourceIds = useSelector((state) => {
    const parentSources = state.cloning.sources.filter((source) => sourceInput.some(({sequence}) => sequence === source.id));
    return getSortedSourceIds(parentSources, state.cloning.sources);
  }, isEqual);

  const dispatch = useDispatch();
  const database = useDatabase();

  const onVisibilityClick = React.useCallback(() => {
    if (ancestorsHidden) {
      dispatch(removeFromSourcesWithHiddenAncestors(sourceId));
      // Give it a bit of time to render the ancestors
      setTimeout(() => {
        // If it has children sequence align to the children
        if (sequenceId) {
          document.getElementById(`sequence-${sequenceId}`)?.scrollIntoView({ alignToTop: false, block: 'end' });
        } else {
          document.getElementById(`source-${sourceId}`)?.scrollIntoView({ alignToTop: false, block: 'end' });
        }
      }, 100);
    } else {
      dispatch(addToSourcesWithHiddenAncestors(sourceId));
    }

    if (tooltipRef.current) {
      tooltipRef.current.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    }
  }, [ancestorsHidden, sourceId, sequenceId, dispatch]);

  const Icon = ancestorsHidden ? VisibilityIcon : VisibilityOffIcon;
  const visibilityIconToolTip = ancestorsHidden ? 'Show ancestors' : 'Hide ancestors';
  const isSavedToDatabase = database && hasDatabaseId;
  // in-database is a test hook
  const className = 'source-node' + (isSavedToDatabase ? ' in-database' : '');

  return (
    <SequenceWrapper {...{ sequenceId, sequenceIsTemplate, isSavedToDatabase }}>
      <Box component="li" id={`source-${sourceId}`} className={className} sx={{ mb: ancestorsHidden ? '30px' : undefined }}>
        <TreeNodeContent isSavedToDatabase={isSavedToDatabase}>
          <SourceBox {...{ sourceId }}>
            {(sequenceId !== null && !sourceIsTemplate) ? (
              <FinishedSource {...{ sourceId }} />
            ) : (
              <Source {...{ sourceId }} />
            )}
          </SourceBox>
          <TreeNodeId isSavedToDatabase={isSavedToDatabase}>
            {sourceId}
          </TreeNodeId>
          { (!sourceIsTemplate && sourceInput.length > 0 && sequenceId) && (
            <div className="before-node before-node-visibility">
              <TooltipIconButton ref={tooltipRef} title={visibilityIconToolTip} placement="left" plain onClick={onVisibilityClick}>
                <Icon color="action" />
              </TooltipIconButton>
            </div>
          )}
          { (sourceIsTemplate && sourceInput.length > 0)
          && (
            <div className="before-node before-node-sequence-in-between">
              <TooltipIconButton
                title="Add sequence in between"
                placement={sourceInput.length > 1 ? 'top' : 'left'}
                plain
                onClick={() => { dispatch(addSequenceInBetween(sourceId)); }}
              >
                <AddCircleIcon color="success" />
              </TooltipIconButton>
            </div>
          )}
        </TreeNodeContent>
        {parentSourceIds.length > 0 && (
          <Box component="ul" sx={ancestorsHidden ? { visibility: 'hidden', height: 0, overflow: 'hidden' } : undefined}>
            {parentSourceIds.map((id) => (
              <MemoizedNetWorkNode sourceId={id} key={`node-${id}`} />
            ))}
          </Box>
        )}
      </Box>
    </SequenceWrapper>
  );
}

const MemoizedNetWorkNode = React.memo(NetWorkNode);

export default React.memo(NetWorkNode);
