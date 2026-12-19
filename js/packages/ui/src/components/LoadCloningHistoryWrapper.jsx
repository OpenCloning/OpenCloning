import React from 'react';
import useCloningAlerts from '../hooks/useCloningAlerts';
import useCloningHistoryLoader from '../hooks/useCloningHistoryLoader';
import useApplyCloningStrategyOrAsk from '../hooks/useApplyCloningStrategyOrAsk';
import HistoryLoadedDialog from './HistoryLoadedDialog';
import useLoadingTask from '../hooks/useLoadingTask';

function LoadCloningHistoryWrapper({ fileList, clearFiles, children }) {
  const { addAlert } = useCloningAlerts();
  const { loadHistoryFromFile, loadSequenceFiles, loadSnapgeneHistory } = useCloningHistoryLoader();
  const { applyOrAsk, pendingChoice } = useApplyCloningStrategyOrAsk();
  const withLoading = useLoadingTask();

  React.useEffect(() => {
    if (fileList.length === 0) {
      return;
    }
    const files = Array.from(fileList);
    clearFiles();
    const processFileSubmission = async () => {
      const isZipFile = files.length === 1 && files[0].name.endsWith('.zip');
      const isJsonFile = files.length === 1 && files[0].name.endsWith('.json');
      // If the file is a zip or json file, load the history file
      if (isZipFile || isJsonFile) {
        const validated = await loadHistoryFromFile(files[0]);
        if (!validated) {
          return;
        }

        // Replaced if there are no sequences, otherwise the user chooses to replace or add to them
        await applyOrAsk(validated);
        return;
        // You cannot drop a zip or json file and a sequence file at the same time
      } else if (files.some((file) => file.name.endsWith('.json') || file.name.endsWith('.zip'))) {
        addAlert({
          message: 'Drop either a single JSON/zip file or multiple sequence files. Not both.',
          severity: 'error',
        });
        return;
        // Process a bunch of sequence files
      } else if (files.length === 1 && files[0].name.endsWith('.dna')) {
        const success = await loadSnapgeneHistory(files[0]);
        if (success) {
          return;
        }
      }
      // Errors are reported by loadSequenceFiles
      await loadSequenceFiles(files);
    };
    withLoading(processFileSubmission, 'Loading files...');
  }, [fileList]);
  return (
    <>
      {pendingChoice && <HistoryLoadedDialog fileLoaderFunctions={pendingChoice} />}
      {children}
    </>
  );
}

export default LoadCloningHistoryWrapper;
