import React from 'react';
import { useStore } from 'react-redux';

/**
 * Applies a cloning strategy validated by useCloningHistoryLoader, wherever it comes from (a file, an example, a
 * template), without discarding the user's work: if the cloning state has no sequences it is replaced, otherwise
 * the user chooses between replacing it and adding to it. Render
 * <HistoryLoadedDialog fileLoaderFunctions={pendingChoice} /> while pendingChoice is not null.
 *
 * onApplied runs once the strategy is applied, not if applying it fails (applyCloningStrategy reports the error
 * and restores the previous state) or the user cancels.
 */
export default function useApplyCloningStrategyOrAsk() {
  const store = useStore();
  const [pendingChoice, setPendingChoice] = React.useState(null);

  const applyOrAsk = React.useCallback(async (validated, { onApplied } = {}) => {
    const applyWith = (apply) => async () => {
      try {
        await apply();
      } catch {
        // Error already reported by applyCloningStrategy, which restores the previous state
        return;
      }
      onApplied?.();
    };

    if (store.getState().cloning.sequences.length === 0) {
      await applyWith(validated.replace)();
      return;
    }
    setPendingChoice({
      replaceState: applyWith(validated.replace),
      addState: applyWith(validated.merge),
      clear: () => setPendingChoice(null),
    });
  }, [store]);

  return { applyOrAsk, pendingChoice };
}
