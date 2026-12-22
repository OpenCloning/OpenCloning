import React, { useState } from 'react';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import { Box, Button, FormControl, InputLabel, Link, MenuItem, Select, TextField } from '@mui/material';
import AuthPageShell from '../AuthPageShell';
import { useLocalTokenSignIn } from './localTokenAuth';
import { buildTestToken, TEST_USERS } from '../testUsers';

// After signing in, go back to the page that sent the user to the login page
function redirectAfterAuth(navigate, location) {
  const from = location.state?.from;
  const destination = from
    ? `${from.pathname}${from.search || ''}`
    : '/sequences';
  navigate(destination, { replace: true });
}

export function TestLoginPage() {
  const signIn = useLocalTokenSignIn();
  const navigate = useNavigate();
  const location = useLocation();
  const [selectedId, setSelectedId] = useState('');

  const handleSubmit = (event) => {
    event.preventDefault();
    const user = TEST_USERS.find((candidate) => candidate.id === selectedId);
    if (!user || !signIn) return;

    signIn(user.token);
    redirectAfterAuth(navigate, location);
  };

  return (
    <AuthPageShell>
      <Box component="form" onSubmit={handleSubmit} sx={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 320 }}>
        <FormControl fullWidth>
          <InputLabel id="test-oidc-user-label">User</InputLabel>
          <Select
            labelId="test-oidc-user-label"
            label="User"
            value={selectedId}
            onChange={(event) => setSelectedId(event.target.value)}
            data-testid="test-oidc-user-select"
          >
            {TEST_USERS.map((user) => (
              <MenuItem key={user.id} value={user.id}>
                {user.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <Button
          type="submit"
          variant="contained"
          data-testid="test-oidc-sign-in"
          disabled={!selectedId}
        >
          Sign in
        </Button>
        <Link component={RouterLink} to="/signup" align="center">
          Sign up
        </Link>
      </Box>
    </AuthPageShell>
  );
}

export function TestSignUpPage() {
  const signIn = useLocalTokenSignIn();
  const navigate = useNavigate();
  const location = useLocation();
  const [subject, setSubject] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');

  const fields = {
    subject: subject.trim(),
    email: email.trim(),
    displayName: displayName.trim(),
  };
  const canSubmit = Boolean(fields.subject && fields.email && fields.displayName);

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!canSubmit || !signIn) return;

    signIn(buildTestToken(fields));
    redirectAfterAuth(navigate, location);
  };

  return (
    <AuthPageShell>
      <Box component="form" onSubmit={handleSubmit} sx={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 320 }}>
        <TextField
          label="Subject"
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          slotProps={{
            htmlInput: { pattern: '^[^\\|]+$' }
          }}
        />
        <TextField
          label="Email"
          value={email}
          type="email"
          onChange={(event) => setEmail(event.target.value)}
        />
        <TextField
          label="Display name"
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          slotProps={{
            htmlInput: { pattern: '^[^\\|]+$' }
          }}
        />
        <Button type="submit" variant="contained" disabled={!canSubmit}>
          Create user
        </Button>
        <Link component={RouterLink} to="/login" align="center">
          Sign in
        </Link>
      </Box>
    </AuthPageShell>
  );
}
