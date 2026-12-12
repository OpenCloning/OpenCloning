import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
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

  const value = useMemo(
    () => ({
      isLoaded: true,
      isSignedIn: Boolean(token),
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

// After signing in, go back to the page that sent the user to the login page
export function redirectAfterAuth(navigate, location) {
  const from = location.state?.from;
  const destination = from
    ? `${from.pathname}${from.search || ''}`
    : '/sequences';
  navigate(destination, { replace: true });
}
