import { useEffect } from 'react';
import { useDispatch } from 'react-redux';
import { setHttpClientTokenGetter, setUnauthorizedHandler } from '@opencloning/opencloningdb';
import { useOidcAuth } from '../auth/OidcAuthContext';
import useChangeWorkspace from './useChangeWorkspace';
import { fetchUserAndFirstWorkspace, NoWorkspacesError } from '../utils/auth_utils';
import { clearUser, setSessionError } from '../store/authSlice';
import error2String from '@opencloning/utils/error2String';

export default function useAuthBootstrap() {
  const { isLoaded, isSignedIn, sessionKey, getToken } = useOidcAuth();
  const { applySession, logout } = useChangeWorkspace();
  const dispatch = useDispatch();

  useEffect(() => {
    setUnauthorizedHandler(() => {
      logout();
    });
  }, [logout]);

  useEffect(() => {
    setHttpClientTokenGetter(getToken);
    return () => setHttpClientTokenGetter(null);
  }, [getToken]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return undefined;

    let cancelled = false;
    dispatch(setSessionError(null));
    // If there was another session, hide its pages until the new one is loaded
    dispatch(clearUser());

    (async () => {
      try {
        const { user, workspace } = await fetchUserAndFirstWorkspace();
        if (!cancelled) {
          applySession(user, workspace);
        }
      } catch (e) {
        // A 401 signs the user out from the response interceptor.
        // Anything else would leave the app waiting forever (blank page), so show the error.
        if (!cancelled && e?.response?.status !== 401) {
          console.error(e);
          dispatch(setSessionError({
            message: error2String(e),
            retryable: !(e instanceof NoWorkspacesError),
          }));
        }
      }
    })();

    // This runs if the user is signed out or the component is unmounted
    // to stop the effect from running
    return () => {
      cancelled = true;
    };
    // sessionKey: some providers can go from one user to another without signing out in between
  }, [isLoaded, isSignedIn, sessionKey, applySession, dispatch]);
}
