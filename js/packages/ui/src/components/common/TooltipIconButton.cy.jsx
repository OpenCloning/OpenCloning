import React from 'react';
import TooltipIconButton from './TooltipIconButton';

describe('<TooltipIconButton />', () => {
  it('describes the button with the tooltip when it has a label of its own', () => {
    cy.mount(<TooltipIconButton title={<div>Long explanation</div>} label="Info">i</TooltipIconButton>);
    cy.get('button[aria-label="Info"]').trigger('mouseover');
    cy.get('[role="tooltip"]').should('contain', 'Long explanation').invoke('attr', 'id').then((id) => {
      cy.get('button[aria-label="Info"]').should('have.attr', 'aria-describedby', id);
    });
  });

  it('does not repeat the title as a description when the title is the name', () => {
    cy.mount(<TooltipIconButton title="Download">i</TooltipIconButton>);
    cy.get('button[aria-label="Download"]').trigger('mouseover');
    cy.get('[role="tooltip"]').should('contain', 'Download');
    cy.get('button[aria-label="Download"]').should('not.have.attr', 'aria-describedby');
  });
});
