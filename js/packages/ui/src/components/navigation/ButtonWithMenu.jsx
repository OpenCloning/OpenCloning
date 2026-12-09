import * as React from 'react';
import { Button, Menu, MenuItem } from '@mui/material';

// Props for the MenuItem of a menu entry: entries with href are links that open in a new tab,
// the rest call their onClick. Both close the menu.
export function menuItemProps(item, closeMenu) {
  if (item.href) {
    return { component: 'a', href: item.href, target: '_blank', rel: 'noopener noreferrer', onClick: closeMenu };
  }
  return { onClick: () => { item.onClick(); closeMenu(); } };
}

export default function ButtonWithMenu({ children, menuItems }) {
  const [anchorEl, setAnchorEl] = React.useState(null);
  const open = Boolean(anchorEl);
  const handleClick = (event) => {
    setAnchorEl(event.currentTarget);
  };
  const handleClose = () => {
    setAnchorEl(null);
  };

  return (
    <>
      <Button
        id="basic-button"
        aria-controls={open ? 'basic-menu' : undefined}
        aria-haspopup="true"
        aria-expanded={open ? 'true' : undefined}
        onClick={handleClick}
        color="inherit"
      >
        {children}
      </Button>
      <Menu
        id="basic-menu"
        anchorEl={anchorEl}
        open={open}
        onClose={handleClose}
        slotProps={{
          list: {
            'aria-labelledby': 'basic-button',
          }
        }}
      >
        {menuItems.map((item) => (
          <MenuItem key={item.display} {...menuItemProps(item, handleClose)}>{item.display}</MenuItem>
        ))}
      </Menu>
    </>
  );
}
