import { manuallyTypeSequence } from '../common_functions';

function startTour() {
  cy.get('.MuiToolbar-root button').contains('About').click();
  cy.get('li').contains('Guided tour').click();
}

function overlaps(a, b) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

// Checks the title of the step, and that its popover does not cover the highlighted element
function checkStep(title) {
  cy.get('.driver-popover-title', { timeout: 20000 }).should('have.text', title);
  cy.get('.driver-popover').should(($popover) => {
    const highlighted = Cypress.$('.driver-active-element')[0];
    // Steps without an element highlight a dummy one, under the popover
    if (highlighted && highlighted.id !== 'driver-dummy-element') {
      expect(overlaps($popover[0].getBoundingClientRect(), highlighted.getBoundingClientRect()), `popover of "${title}" covers the highlighted element`).to.equal(false);
    }
  });
}

function clickNext() {
  cy.get('.driver-popover-next-btn').click();
}

describe('Guided tour: getting started', () => {
  beforeEach(() => {
    cy.visit('/');
  });

  it('walks through typing a sequence, adding a primer and the primer settings', () => {
    startTour();
    checkStep('Getting started');
    clickNext();

    // The user chooses the source type, in the menu that MUI renders outside the highlighted element
    checkStep('Import a sequence');
    cy.get('.driver-popover-next-btn').should('not.be.visible');
    cy.get('#source-1 [data-tour="source-type-select"] .MuiInputBase-root').click();
    cy.get('li[data-value="ManuallyTypedSource"]').click();

    // The tour waits until the backend returns the sequence
    checkStep('Type in your sequence');
    cy.get('#source-1 #sequence').type('ATGCAAGGTTCACCGTAA', { delay: 0 });
    cy.get('#source-1 form').contains('button', 'Submit').click();

    checkStep('Your sequence');
    cy.get('#sequence-1').should('exist');
    clickNext();

    // The tour switches to the Primers tab
    checkStep('Primers');
    cy.get('#tab-1').should('have.attr', 'aria-selected', 'true');
    cy.get('[data-tour="add-primer"]').click();

    checkStep('Add a primer');
    cy.get('form.primer-row input#name').type('fwd', { delay: 0 });
    cy.get('form.primer-row input#sequence').type('ATGCAAGGTTCACC', { delay: 0 });
    cy.get('form.primer-row [data-testid="CheckCircleIcon"]').click();

    checkStep('Your primer');
    cy.get('.primer-table-container tbody tr').should('have.length', 1).contains('fwd');
    clickNext();

    // The tour switches to the Settings tab, and only points at the Edit button
    checkStep('Primer settings');
    cy.get('#tab-5').should('have.attr', 'aria-selected', 'true');
    clickNext();
    checkStep('Changing the settings');
    cy.get('[data-tour="edit-primer-settings"]').should('have.css', 'pointer-events', 'none');
    cy.get('.driver-popover-next-btn').should('have.text', 'Finish').click();

    cy.get('.driver-popover').should('not.exist');
    cy.get('.settings-tab input').first().should('be.disabled').and('have.value', '50');
  });

  it('goes back to "Add Primer" if the user closes the primer form', () => {
    manuallyTypeSequence('ACGT');
    startTour();
    clickNext();
    checkStep('Import a sequence');
    // There was no empty source, so the tour added one
    cy.get('#source-2 [data-tour="source-type-select"]').should('have.class', 'driver-active-element');
    cy.get('#source-2 [data-tour="source-type-select"] .MuiInputBase-root').click();
    cy.get('li[data-value="ManuallyTypedSource"]').click();
    checkStep('Type in your sequence');
    cy.get('#source-2 #sequence').type('ATGCAAGGTTCACCGTAA', { delay: 0 });
    cy.get('#source-2 form').contains('button', 'Submit').click();
    checkStep('Your sequence');
    clickNext();

    checkStep('Primers');
    cy.get('[data-tour="add-primer"]').click();
    checkStep('Add a primer');
    cy.get('form.primer-row [data-testid="CancelIcon"]').click();
    checkStep('Primers');
  });

  it('can be closed at any step', () => {
    startTour();
    clickNext();
    checkStep('Import a sequence');
    cy.get('.driver-popover-close-btn').click();
    cy.get('.driver-popover').should('not.exist');
    // The page can be used again
    cy.get('#source-1 [data-tour="source-type-select"] .MuiInputBase-root').click();
    cy.get('li[data-value="ManuallyTypedSource"]').should('exist');
  });
});
