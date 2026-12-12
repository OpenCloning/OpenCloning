import React, { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { Alert, Button, CircularProgress } from '@mui/material';
import { endpoints, openCloningDBHttpClient } from '@opencloning/opencloningdb';
import error2String from '@opencloning/utils/error2String';
import AuthPageShell from '../AuthPageShell';
import { redirectAfterAuth, useLocalTokenSignIn } from './localTokenAuth';

// Guest mode (public demo instances): signs in straight away as a new guest user. The backend
// creates the user and its demo workspace on the first request with the token.
export function GuestLoginPage() {
  const signIn = useLocalTokenSignIn();
  const navigate = useNavigate();
  const location = useLocation();
  const { mutate, isError, error } = useMutation({
    mutationFn: () => openCloningDBHttpClient.post(endpoints.authGuest),
    onSuccess: ({ data }) => {
      signIn(data.token);
      redirectAfterAuth(navigate, location);
    },
  });

  useEffect(() => {
    mutate();
  }, [mutate]);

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
