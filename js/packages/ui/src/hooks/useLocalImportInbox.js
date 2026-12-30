import { useEffect, useRef } from 'react';
import { useStore } from 'react-redux';
import { getEmptyPlaceholderSource } from '@opencloning/store/cloning_utils';
import useCloningAlerts from './useCloningAlerts';
import useCloningHistoryLoader from './useCloningHistoryLoader';
import { useConfig } from './useConfig';

const BASE = import.meta.env.BASE_URL;
const POLL_MS = 2000;

/**
 * Poll the local import API (`/local_import/inbox`) when enabled and import any
 * undelivered sequences into the current cloning canvas (replace the empty
 * placeholder, otherwise merge as new Cloning nodes).
 *
 * The feature is opt-in via the `enableLocalImport` frontend config flag, which
 * the backend exposes when `ENABLE_LOCAL_IMPORT=1` is set.
 */
export default function useLocalImportInbox() {
  const store = useStore();
  const { addAlert } = useCloningAlerts();
  const { loadHistoryFromUrl } = useCloningHistoryLoader();
  const { enableLocalImport } = useConfig();
  const seenRef = useRef(new Set());
  const busyRef = useRef(false);

  useEffect(() => {
    if (!enableLocalImport) {
      return undefined;
    }
    // When the page was opened from a local-import seed URL, useUrlParamsLoader handles
    // the import; skip inbox polling to avoid importing the same token twice.
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('local_import')) {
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
        const resp = await fetch(`${BASE}local_import/inbox`, { cache: 'no-store' });
        if (resp.ok) {
          const data = await resp.json();
          for (const job of data.jobs || []) {
            if (cancelled) break;
            if (!job.token || seenRef.current.has(job.token)) continue;
            seenRef.current.add(job.token);
            try {
              const url = `${BASE}local_import/job/${encodeURIComponent(job.token)}.json`;
              const validated = await loadHistoryFromUrl(url);
              if (!validated) continue;
              const state = store.getState().cloning;
              const placeholder = getEmptyPlaceholderSource(state.sources || []);
              if (placeholder) {
                await validated.replace();
              } else {
                await validated.merge();
              }
              addAlert({
                message: `Imported from local tool: ${job.source_name || job.filename || 'sequence'}`,
                severity: 'success',
              });
            } catch (error) {
              console.error('Local import failed', error);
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
  }, [addAlert, enableLocalImport, loadHistoryFromUrl, store]);
}
