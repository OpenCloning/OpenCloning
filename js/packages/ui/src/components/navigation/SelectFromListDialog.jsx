import React from 'react';
import { Dialog, DialogTitle, List, ListItem, ListItemButton, ListItemText } from '@mui/material';

/**
 * A dialog to choose one item of a list.
 *
 * @param {Object} props
 * @param {boolean} props.open
 * @param {(item: Object|null) => void} props.onClose - called with the chosen item, or null if the dialog was closed
 * @param {string} props.title
 * @param {{ key: string, title: string, subtitle?: string }[]} props.items - other fields are passed back to onClose
 * @param {string} [props.className] - of the dialog, for tests
 * @param {string} [props.itemClassName] - of each item, for tests
 */
function SelectFromListDialog({ open, onClose, title, items, className, itemClassName }) {
  return (
    <Dialog open={open} onClose={() => onClose(null)} className={className}>
      <DialogTitle>{title}</DialogTitle>
      <List>
        {items.map((item) => (
          <ListItem key={item.key} className={itemClassName}>
            <ListItemButton onClick={() => onClose(item)}>
              <ListItemText primary={item.title} secondary={item.subtitle} />
            </ListItemButton>
          </ListItem>
        ))}
      </List>
    </Dialog>
  );
}

export default SelectFromListDialog;
