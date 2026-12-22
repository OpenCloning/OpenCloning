import React, { useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { Alert, Button, CircularProgress } from '@mui/material';
import { endpoints, openCloningDBHttpClient } from '@opencloning/opencloningdb';
import error2String from '@opencloning/utils/error2String';
import AuthPageShell from '../AuthPageShell';
import { useOidcAuth } from '../OidcAuthContext';
import { useLocalTokenSignIn } from './localTokenAuth';

// Guest mode (public demo instances): signs in straight away as a new guest user, which the
// backend creates together with its demo workspace.
export function GuestLoginPage() {
  const signIn = useLocalTokenSignIn();
  const { isSignedIn } = useOidcAuth();
  const { mutate, isError, error } = useMutation({
    mutationFn: () => openCloningDBHttpClient.post(endpoints.authGuest),
    onSuccess: ({ data }) => signIn(data.token),
  });

  useEffect(() => {
    if (!isSignedIn) mutate();
  }, [isSignedIn, mutate]);

  // Not to the page that sent the user here: a new guest can't access the resources of another one
  if (isSignedIn) return <Navigate to="/sequences" replace />;

  return (
    <AuthPageShell>
      {isError ? (
        <Alert
          severity="error"
          action={<Button color="inherit" size="small" onClick={() => mutate()}>Retry</Button>}
        >
          Could not start a guest session: {error2String(error)}
        </Alert>
      ) : (
        <CircularProgress data-testid="guest-login-loading" />
      )}
    </AuthPageShell>
  );
}
