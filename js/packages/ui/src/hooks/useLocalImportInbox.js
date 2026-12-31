import { useEffect, useRef } from 'react';
import useCloningAlerts from './useCloningAlerts';
import useCloningHistoryLoader from './useCloningHistoryLoader';
import useBackendHttpClient from './useBackendHttpClient';
import { useConfig } from './useConfig';
import { ackLocalImport } from './localImportApi';

const POLL_MS = 2000;
const MAX_JOB_RETRIES = 5;

/**
 * Poll the local import API (`local_import/inbox`) when enabled and import any
 * undelivered sequences into the current cloning canvas (replace the empty
 * placeholder, otherwise merge as new Cloning nodes).
 *
 * The feature is opt-in via the `enableLocalImport` frontend config flag, which
 * the backend exposes when `ENABLE_LOCAL_IMPORT=1` is set.
 *
 * `paused` is used by the app while an initial URL load is running so an inbox
 * job cannot be overwritten by that load. `seedToken` identifies a job already
 * handled by the URL loader (`/?local_import=<token>`); inbox polling skips
 * that token and still imports other queued jobs. The URL loader clears the
 * seed token when its own import fails, so polling retries that job.
 */
export default function useLocalImportInbox({ paused = false, seedToken = null } = {}) {
  const { addAlert } = useCloningAlerts();
  const { loadHistoryFromUrl, applyLocalImportStrategy } = useCloningHistoryLoader();
  const httpClient = useBackendHttpClient();
  const { enableLocalImport } = useConfig();
  const seenRef = useRef(new Set());
  const retryRef = useRef(new Map());
  const busyRef = useRef(false);

  useEffect(() => {
    if (!enableLocalImport || paused) {
      return undefined;
    }

    let cancelled = false;
    let timer = null;

    const schedule = () => {
      if (!cancelled) timer = setTimeout(poll, POLL_MS);
    };

    async function poll() {
      if (cancelled || busyRef.current) {
        schedule();
        return;
      }
      busyRef.current = true;
      try {
        const { data } = await httpClient.get('local_import/inbox', {
          headers: { 'Cache-Control': 'no-cache' },
        });
        for (const job of data.jobs || []) {
          if (cancelled) break;
          if (!job.token || job.token === seedToken || seenRef.current.has(job.token)) continue;
          const retry = retryRef.current.get(job.token);
          if (retry && (retry.attempts >= MAX_JOB_RETRIES || Date.now() < retry.nextAt)) continue;
          try {
            const url = `local_import/job/${encodeURIComponent(job.token)}.json`;
            const validated = await loadHistoryFromUrl(url, { httpClient });
            if (!validated) {
              throw new Error('Invalid cloning strategy in local import job');
            }
            await applyLocalImportStrategy(validated);
            // Record success only after the strategy has actually been applied.
            seenRef.current.add(job.token);
            retryRef.current.delete(job.token);
            try {
              await ackLocalImport(httpClient, job.token);
            } catch (ackError) {
              console.error('Failed to acknowledge local import', ackError);
              addAlert({
                message: `Imported ${job.source_name || job.filename || 'sequence'}, but could not confirm delivery.`,
                severity: 'warning',
              });
            }
            addAlert({
              message: `Imported from local tool: ${job.source_name || job.filename || 'sequence'}`,
              severity: 'success',
            });
          } catch (error) {
            console.error('Local import failed', error);
            const attempts = (retry?.attempts || 0) + 1;
            const nextAt = Date.now() + Math.min(30000, POLL_MS * 2 ** attempts);
            retryRef.current.set(job.token, { attempts, nextAt });
            if (attempts === 1) {
              addAlert({
                message: `Local import failed for ${job.source_name || job.filename || 'sequence'}: ${error.message || error}`,
                severity: 'error',
              });
            }
          }
        }
      } catch {
        // Local import API is optional; ignore network errors while polling.
      } finally {
        busyRef.current = false;
        schedule();
      }
    }

    poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [addAlert, applyLocalImportStrategy, enableLocalImport, httpClient, loadHistoryFromUrl, paused, seedToken]);
}
