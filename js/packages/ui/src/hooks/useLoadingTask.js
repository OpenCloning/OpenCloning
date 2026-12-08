import React from 'react';
import { useDispatch } from 'react-redux';
import { cloningActions } from '@opencloning/store/cloning';

const { startLoadingTask, stopLoadingTask, updateLoadingTask } = cloningActions;

let nextTaskId = 1;

/**
 * Returns `withLoading(fn, message)`, which runs the async function `fn` while
 * <LoadingBackdrop /> blocks the UI and shows `message`. It returns what `fn` returns
 * (or throws what it throws). Calls can be nested: the backdrop stays until all have ended.
 * `fn` receives `setMessage(message)`, to change the message while it runs (e.g. to show progress).
 */
export default function useLoadingTask() {
  const dispatch = useDispatch();

  return React.useCallback(async (fn, message = 'Loading...') => {
    const id = nextTaskId;
    nextTaskId += 1;
    dispatch(startLoadingTask({ id, message }));
    try {
      return await fn((newMessage) => dispatch(updateLoadingTask({ id, message: newMessage })));
    } finally {
      dispatch(stopLoadingTask(id));
    }
  }, [dispatch]);
}
