import { useEffect, useMemo, useState } from 'react';
import { useDispatch } from 'react-redux';
import { cloningActions } from '@opencloning/store/cloning';
import useDatabase from './useDatabase';
import useLoadDatabaseFile from './useLoadDatabaseFile';
import useCloningAlerts from './useCloningAlerts';
import useCloningHistoryLoader from './useCloningHistoryLoader';
import useBackendHttpClient from './useBackendHttpClient';
import { ackLocalImport } from './localImportApi';
import useLoadingTask from './useLoadingTask';
import { formatSequenceLocationString, getUrlParameters } from '@opencloning/utils/other';
import { encodePathSegment } from '@opencloning/utils/urlUtils';

const { updateSource } = cloningActions;

// OpenCloning MCP server, set at build time
const mcpUrl = import.meta.env.VITE_MCP_SERVER_URL;

/**
 * Hook to load sequences from URL parameters
 * Handles various source types: database, example, template, genome_coordinates, locus_tag
 */
export default function useUrlParamsLoader() {
  const dispatch = useDispatch();
  const database = useDatabase();
  const { addAlert } = useCloningAlerts();
  const setHistoryFileError = (e) => addAlert({ message: e, severity: 'error' });
  const { loadDatabaseFile } = useLoadDatabaseFile({ source: { id: 1 }, sendSourceRequest: null, setHistoryFileError });
  const { loadHistoryFromUrl, applyLocalImportStrategy } = useCloningHistoryLoader();
  const httpClient = useBackendHttpClient();
  const withLoading = useLoadingTask();
  const initialUrlState = useMemo(() => {
    const params = typeof window !== 'undefined' ? getUrlParameters() : {};
    return {
      hasUrlLoad: Boolean(params.source || params.local_import),
      seedToken: params.local_import || null,
    };
  }, []);
  const [urlLoadInProgress, setUrlLoadInProgress] = useState(initialUrlState.hasUrlLoad);
  // Kept while the seed job is handled here (or was applied, even if the ack failed)
  // so inbox polling does not import it twice; cleared when the seed import fails
  // so polling can retry the job.
  const [localImportSeedToken, setLocalImportSeedToken] = useState(initialUrlState.seedToken);

  useEffect(() => {
    const urlParams = getUrlParameters();

    async function loadSequenceFromUrlParams() {
      if (urlParams.source === 'database') {
        try {
          if (!database) {
            return;
          }
          const { file, databaseId } = await database.loadSequenceFromUrlParams(urlParams);
          await loadDatabaseFile(file, databaseId);
        } catch (error) {
          addAlert({
            message: 'Error loading sequence from URL parameters',
            severity: 'error',
          });
          console.error(error);
        }
      } else if (urlParams.source === 'example' && urlParams.example) {
        try {
          const url = `${import.meta.env.BASE_URL}examples/${encodePathSegment(urlParams.example)}`;
          const validated = await loadHistoryFromUrl(url, { onError: setHistoryFileError });
          await validated?.replace();
        } catch (error) {
          addAlert({
            message: 'Error loading example',
            severity: 'error',
          });
          console.error(error);
        }
      } else if (urlParams.source === 'mcp' && urlParams.strategy) {
        // Only the MCP server set at build time (VITE_MCP_SERVER_URL) is fetched from, never a url from the query
        try {
          if (!mcpUrl) {
            throw new Error('No MCP server configured');
          }
          if (!/^[A-Za-z0-9_-]+$/.test(urlParams.strategy)) {
            throw new Error('Invalid strategy id');
          }
          const url = `${mcpUrl.replace(/\/$/, '')}/strategies/${encodePathSegment(urlParams.strategy)}.json`;
          const validated = await loadHistoryFromUrl(url, { onError: setHistoryFileError });
          await validated?.replace();
        } catch (error) {
          addAlert({
            message: 'Error loading strategy from the MCP server (it may have expired or not exist)',
            severity: 'error',
          });
          console.error(error);
        }
      } else if (urlParams.source === 'template' && urlParams.template && urlParams.key) {
        try {
          const baseUrl = 'https://assets.opencloning.org/OpenCloning-submission';
          const url = `${baseUrl}/processed/${encodePathSegment(urlParams.key)}/templates/${encodePathSegment(urlParams.template)}`;
          const validated = await loadHistoryFromUrl(url, { isTemplate: true, onError: setHistoryFileError });
          await validated?.replace();
        } catch (error) {
          addAlert({
            message: 'Error loading template',
            severity: 'error',
          });
          console.error(error);
        }
      } else if (urlParams.source === 'genome_coordinates') {
        const { sequence_accession, start, end, strand, assembly_accession } = urlParams;
        if (!sequence_accession || !start || !end || !strand) {
          addAlert({
            message: 'Error loading genome sequence from URL parameters',
            severity: 'error',
          });
          return;
        }
        const startNum = Number(start);
        const endNum = Number(end);
        const strandNum = Number(strand);
        let error = '';
        if (isNaN(startNum) || isNaN(endNum)) {
          error = 'Start and end must be numbers';
        }
        else if (![1, -1].includes(strandNum)) {
          error = 'Strand must be 1 or -1';
        }
        else if (startNum < 1) {
          error = 'Start must be greater than zero';
        }
        else if (startNum >= endNum) {
          error = 'End must be greater than start';
        }
        if (error) {
          addAlert({ message: `Error loading genome coordinates from URL parameters: ${error}`, severity: 'error' });
          return;
        }

        const source = {
          id: 1,
          type: 'KnownGenomeCoordinatesSource',
          assembly_accession,
          repository_id: sequence_accession,
          coordinates: formatSequenceLocationString(start, end, strand),
        }
        dispatch(updateSource(source));
      } else if (urlParams.local_import) {
        let applied = false;
        try {
          const token = encodeURIComponent(urlParams.local_import);
          const url = `local_import/job/${token}.json`;
          const validated = await loadHistoryFromUrl(url, { httpClient, onError: setHistoryFileError });
          if (!validated) {
            return;
          }
          await applyLocalImportStrategy(validated);
          applied = true;
          try {
            await ackLocalImport(httpClient, urlParams.local_import);
          } catch (ackError) {
            // The sequence is already on the canvas; keep the job retryable in
            // another tab rather than reporting a failed import.
            console.error('Failed to acknowledge local import', ackError);
          }
        } catch (error) {
          addAlert({
            message: 'Error loading sequence from local import API',
            severity: 'error',
          });
          console.error(error);
        } finally {
          if (!applied) {
            // Hand the seed job back to inbox polling (which retries with backoff).
            setLocalImportSeedToken(null);
          }
        }
      } else if (urlParams.source === 'locus_tag') {
        const { locus_tag, assembly_accession, padding } = urlParams;
        if (!locus_tag || !assembly_accession) {
          addAlert({
            message: 'Error loading locus tag from URL parameters',
            severity: 'error',
          });
          return;
        }

        const source = {
          id: 1,
          type: 'KnownGenomeCoordinatesSource',
          assembly_accession,
          locus_tag,
          padding: padding ? Number(padding) : 1000,
        }
        dispatch(updateSource(source));
      }
    }
    if (urlParams.source || urlParams.local_import) {
      // Block the UI until the load ends, so that the user does not start working on a state that will be replaced
      withLoading(async () => {
        try {
          await loadSequenceFromUrlParams();
        } finally {
          setUrlLoadInProgress(false);
        }
      }, 'Loading from URL...').catch((error) => console.error(error));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { urlLoadInProgress, localImportSeedToken };
}
