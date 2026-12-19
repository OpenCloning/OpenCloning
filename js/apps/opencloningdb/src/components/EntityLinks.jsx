import React from 'react';
import { Link } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { sampleUidLabelSx } from '@opencloning/opencloningdb';

/**
 * Link to a page of the app. A real link (<a href>), so that it can be opened in a new tab (with ctrl / cmd / middle
 * click) or copied. If newTab is true it always opens in a new tab (e.g. from a modal, to keep its state).
 */
function NavigateLink({ to, children, sx, newTab = false }) {
  const linkSx = { textDecoration: 'underline', textAlign: 'left', ...sx };
  const newTabProps = newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {};
  return (
    <Link component={RouterLink} to={to} variant="body2" sx={linkSx} {...newTabProps}>
      {children}
    </Link>
  );
}

export function SequenceLink({ id, name, sx, newTab }) {
  return (
    <NavigateLink to={`/sequences/${id}`} sx={sx} newTab={newTab}>
      {name ?? `Sequence ${id}`}
    </NavigateLink>
  );
}

export function PrimerLink({ id, name, sx, newTab }) {
  return (
    <NavigateLink to={`/primers/${id}`} sx={sx} newTab={newTab}>
      {name ?? `Primer ${id}`}
    </NavigateLink>
  );
}

export function LineLink({ id, uid, sx, newTab }) {
  return (
    <NavigateLink
      to={`/lines/${id}`}
      newTab={newTab}
      sx={{
        ...sampleUidLabelSx,
        textDecoration: 'none',
        '&:hover': { bgcolor: 'action.selected' },
        ...sx,
      }}
    >
      {uid ?? `Line ${id}`}
    </NavigateLink>
  );
}

export function CommaSeparatorWrapper({ children }) {
  return (
    <React.Fragment>
      {children.map((child, index) => (
        <React.Fragment key={index}>
          {index > 0 && ', '}
          {child}
        </React.Fragment>
      ))}
    </React.Fragment>
  );
}
