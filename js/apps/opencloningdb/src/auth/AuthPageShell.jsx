import React from 'react';
import { Box, Typography } from '@mui/material';

// Centered page with the app title, around the login and sign-up forms
export default function AuthPageShell({ children }) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', flexDirection: 'column', gap: 4 }}>
      <Typography sx={{ color: 'primary.main' }} variant="h1" textAlign="center">
        OpenCloningDB
      </Typography>
      {children}
    </Box>
  );
}
