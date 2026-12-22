import React from 'react';
import { Box, IconButton, Tooltip } from '@mui/material';

// For icon buttons in dense places, such as the corners of the cards of the cloning tab: no padding, and on hover
// the icon gets darker instead of getting a round background
const plainSx = { p: 0, '&:hover': { bgcolor: 'transparent', filter: 'brightness(70%)' } };

/**
 * An icon button with a tooltip. The button is named for screen readers by `label`, or by `title` if it is a string.
 * Give `label` when `title` is not a string, or says more than the name of the button.
 * The tooltip is on a span, so that it also shows when the button is disabled.
 * plain: see plainSx. The other props (onClick, disabled, color, href, data-*...) go to the IconButton, and so does
 * the ref.
 */
const TooltipIconButton = React.forwardRef(function TooltipIconButton(
  { title, label, placement = 'top', plain = false, sx, children, ...buttonProps },
  ref,
) {
  const tooltipId = React.useId();
  return (
    // describeChild: the tooltip must not set the span's aria-label, the button has its own
    <Tooltip id={tooltipId} title={title} placement={placement} describeChild>
      <Box component="span" sx={{ display: 'inline-flex' }}>
        <IconButton
          ref={ref}
          aria-label={label ?? title}
          // MUI describes the span, so link the button to the tooltip when it says more than the button's name
          aria-describedby={label ? tooltipId : undefined}
          sx={[plain && plainSx, ...(Array.isArray(sx) ? sx : [sx])]}
          {...buttonProps}
        >
          {children}
        </IconButton>
      </Box>
    </Tooltip>
  );
});

export default TooltipIconButton;
