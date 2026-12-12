import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ClerkProvider, SignIn, SignUp, useAuth, useClerk } from '@clerk/react';
import { OidcAuthContext } from '../OidcAuthContext';
import AuthPageShell from '../AuthPageShell';

function ClerkOidcBridge({ children }) {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { signOut } = useClerk();
  const value = useMemo(
    () => ({
      isLoaded,
      isSignedIn,
      getToken: () => getToken({ template: 'default' }),
      signOut,
    }),
    [isLoaded, isSignedIn, getToken, signOut],
  );

  return <OidcAuthContext.Provider value={value}>{children}</OidcAuthContext.Provider>;
}

export function ClerkOidcAuthProvider({ children }) {
  const navigate = useNavigate();

  return (
    <ClerkProvider
      publishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY}
      routerPush={(to) => navigate(to)}
      routerReplace={(to) => navigate(to, { replace: true })}
      signInUrl="/login"
      signUpUrl="/signup"
      signInFallbackRedirectUrl="/sequences"
      signUpFallbackRedirectUrl="/sequences"
    >
      <ClerkOidcBridge>{children}</ClerkOidcBridge>
    </ClerkProvider>
  );
}

export function ClerkLoginPage() {
  return (
    <AuthPageShell>
      <SignIn
        routing="path"
        path="/login"
        signUpUrl="/signup"
        fallbackRedirectUrl="/sequences"
        forceRedirectUrl="/sequences"
      />
    </AuthPageShell>
  );
}

export function ClerkSignUpPage() {
  return (
    <AuthPageShell>
      <SignUp
        routing="path"
        path="/signup"
        signInUrl="/login"
        fallbackRedirectUrl="/sequences"
        forceRedirectUrl="/sequences"
      />
    </AuthPageShell>
  );
}
