import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { OidcAuthContext } from '../OidcAuthContext';

const LocalTokenSignInContext = createContext(null);

// Keeps the bearer token in localStorage. Used by the providers whose tokens don't come from an
// external identity provider: test tokens (local development) and guest tokens (public demo).
export function LocalTokenAuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('token'));

  const signIn = useCallback((nextToken) => {
    localStorage.setItem('token', nextToken);
    setToken(nextToken);
  }, []);

  const signOut = useCallback(async () => {
    localStorage.removeItem('token');
    setToken(null);
  }, []);

  // Requests read the token from localStorage, which all the tabs share, so when another tab
  // signs in or out, the session of this one has to change too.
  useEffect(() => {
    const syncToken = () => setToken(localStorage.getItem('token'));
    window.addEventListener('storage', syncToken);
    return () => window.removeEventListener('storage', syncToken);
  }, []);

  const value = useMemo(
    () => ({
      isLoaded: true,
      isSignedIn: Boolean(token),
      sessionKey: token,
      getToken: () => localStorage.getItem('token'),
      signOut,
    }),
    [token, signOut],
  );

  return (
    <OidcAuthContext.Provider value={value}>
      <LocalTokenSignInContext.Provider value={signIn}>
        {children}
      </LocalTokenSignInContext.Provider>
    </OidcAuthContext.Provider>
  );
}

/** signIn(token) of the enclosing LocalTokenAuthProvider. */
export function useLocalTokenSignIn() {
  return useContext(LocalTokenSignInContext);
}
