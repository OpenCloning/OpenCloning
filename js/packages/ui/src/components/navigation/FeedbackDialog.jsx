import { Box, Link, Typography } from '@mui/material';
import React from 'react';
import ExternalLink from '../common/ExternalLink';
import InfoDialog from '../common/InfoDialog';

function FeedbackDialog({ open, setOpen }) {
  return (
    <InfoDialog open={open} onClose={() => setOpen(false)} title="😊 Give feedback 😭" contentSx={{ fontSize: 'large' }} className="feedback-dialog">
      <Typography variant="inherit" sx={{ mb: 2 }}>
        🙏 Thanks for using OpenCloning!
      </Typography>
      <Typography variant="inherit">
        Your feedback is really appreciated:
      </Typography>
      <ul>
        <Box component="li" sx={{ mb: 1 }}>
          If you use GitHub,
          {' '}
          <ExternalLink href="https://github.com/OpenCloning/OpenCloning/issues/new">create an issue</ExternalLink>
        </Box>
        <li>
          Otherwise, send an email to
          {' '}
          <Link href="mailto:manuel.lera-ramirez@ucl.ac.uk">manuel.lera-ramirez@ucl.ac.uk</Link>
        </li>
      </ul>
    </InfoDialog>
  );
}

export default React.memo(FeedbackDialog);
