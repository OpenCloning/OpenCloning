import {
  addPrimer, checkTourStep, clickIconWithTooltip, clickTourNext, deleteSourceById, manuallyTypeSequence, startTour,
} from '../common_functions';

// Replaces Umami (see tourEvents.js) with a stub, before the page loads
function stubUmami(win) {
  win.umami = { track: cy.stub().as('umamiTrack') };
}

// Chooses a primer in the PCR form of source 4 (the menu closes when an option is chosen)
function choosePrimer(label, name) {
  cy.get('li#source-4').contains(label).siblings('div').first().click();
  cy.get('[role="listbox"] li').contains(new RegExp(`^${name}$`)).click();
  cy.get('[role="listbox"]').should('not.exist');
}

function openDownloadDialog(sequenceId) {
  clickIconWithTooltip(`#sequence-${sequenceId} > :first-child [data-tour="download-sequence"]`);
}

describe('Guided tour: getting started', () => {
  beforeEach(() => {
    cy.visit('/', { onBeforeLoad: stubUmami });
  });

  // By default, Cypress scrolls what it clicks to the top of the page, and checks right away that nothing
  // covers it: the overlay of the tour is not updated yet, and covers it. The tour scrolls what it
  // highlights into view, so Cypress does not need to.
  // The size of a laptop screen: in the default viewport (1000x660), there is no room next to the download
  // dialog for the popover
  it('imports a plasmid, adds primers, does a PCR and saves the product to a file', { scrollBehavior: 'nearest', viewportWidth: 1366, viewportHeight: 768 }, () => {
    // The tour starts from an empty strategy: the user confirms, and the primer is gone
    addPrimer('fwd', 'ACGTACGT');
    startTour('Getting started');
    cy.get('.tours-clear-dialog button').contains('Clear and start').click();
    checkTourStep('Getting started');
    clickTourNext();
    checkTourStep('The Cloning tab');
    cy.get('#tab-0').should('have.attr', 'aria-selected', 'true');
    clickTourNext();

    // The user chooses the source type, in the menu that MUI renders outside the highlighted element
    checkTourStep('Import a sequence');
    cy.get('.driver-popover-next-btn').should('not.be.visible');
    cy.get('#source-1 [data-tour="source-type-select"] .MuiInputBase-root').click();
    cy.get('li[data-value="RepositoryIdSource"]').click();

    checkTourStep('Choose a repository');
    cy.get('#source-1 [data-tour="repository-select"] .MuiInputBase-root').click();
    cy.get('li[data-value="EuroscarfSource"]').click();

    // The tour types the ID, the user submits
    checkTourStep('Import pKT128');
    cy.get('#repository-id-1').should('have.value', 'P30174');
    cy.get('#source-1 button').contains('Submit').click();

    checkTourStep('Its source');
    cy.get('#source-1').contains('from Euroscarf');
    clickTourNext();
    checkTourStep('Your plasmid');
    cy.get('#sequence-1').contains('pKT128');
    clickTourNext();

    // The eye opens the sequence in the Sequence tab
    checkTourStep('See the sequence');
    cy.get('#sequence-1 [data-tour="view-sequence"]').click();
    checkTourStep('The Sequence tab');
    cy.get('#tab-3').should('have.attr', 'aria-selected', 'true');
    clickTourNext();
    checkTourStep('The sequence editor');
    cy.get('.main-editor-tab-pannel .veTabSequenceMap').click();
    checkTourStep('Circular map');
    cy.get('.main-editor-tab-pannel .veTabCircularMap').click();
    checkTourStep('yEGFP');
    clickTourNext();

    // The user goes to the Primers tab, and the tour types the primers
    checkTourStep('The Primers tab');
    cy.get('#tab-1').click();
    checkTourStep('Add a primer');
    cy.get('[data-tour="add-primer"]').click();
    checkTourStep('The forward primer');
    cy.get('form.primer-row input#name').should('have.value', 'fwd');
    cy.get('form.primer-row input#sequence').should('have.value', 'ATGTCTAAAGGTGAAGAATTATTCA');
    cy.get('form.primer-row [data-testid="CheckCircleIcon"]').click();

    // Closing the form without saving goes back to "Add Primer"
    checkTourStep('Add a primer');
    cy.get('[data-tour="add-primer"]').click();
    checkTourStep('The reverse primer');
    cy.get('form.primer-row [data-testid="CancelIcon"]').click();
    checkTourStep('Add a primer');
    cy.get('[data-tour="add-primer"]').click();
    checkTourStep('The reverse primer');
    cy.get('form.primer-row input#name').should('have.value', 'rvs');
    cy.get('form.primer-row input#sequence').should('have.value', 'TTATTTGTACAATTCATCCATACCA');
    cy.get('form.primer-row [data-testid="CheckCircleIcon"]').click();

    checkTourStep('Your primers');
    // The table shows the new primer once primer_details returns
    cy.get('.primer-table-container tbody tr', { timeout: 20000 }).should('have.length', 2);
    clickTourNext();

    // The PCR, back in the Cloning tab
    checkTourStep('Back to Cloning');
    cy.get('#tab-0').click();
    checkTourStep('Use the plasmid');
    cy.get('#sequence-1 [data-tour="use-sequence"]').click();
    checkTourStep('Choose the step');
    cy.get('#source-4 [data-tour="source-type-select"] .MuiInputBase-root').click();
    cy.get('li[data-value="PCRSource"]').click();
    checkTourStep('PCR');
    cy.get('.driver-popover-description').contains('Choose fwd as the forward primer and rvs as the reverse primer');
    // Not clickMultiSelectOption: its click on the body, to close the menu, scrolls the form out of view
    choosePrimer('Forward primer', 'fwd');
    choosePrimer('Reverse primer', 'rvs');
    cy.get('#source-4 button').contains('Perform PCR').click();

    checkTourStep('The source of the PCR product');
    cy.get('#source-4').contains('PCR with primers fwd and rvs');
    clickTourNext();
    checkTourStep('Your PCR product');
    cy.get('#sequence-4').contains('717 bps');
    clickTourNext();

    // The tour types the new name, the user renames it
    checkTourStep('Rename it');
    clickIconWithTooltip('#sequence-4 > :first-child [data-tour="rename-sequence"]');
    checkTourStep('The new name');
    cy.get('#sequence_rename').should('have.value', 'eGFP-PCR');
    cy.get('.MuiDialog-root button').contains('Rename').click();
    checkTourStep('Save your work');
    cy.get('#sequence-4 > :first-child').contains('eGFP-PCR');

    // Closing the download dialog without saving goes back to the download icon
    openDownloadDialog(4);
    checkTourStep('File formats');
    cy.get('.MuiDialog-root button').contains('Cancel').click();
    checkTourStep('Save your work');
    openDownloadDialog(4);
    checkTourStep('File formats');
    cy.get('[data-tour="sequence-file-format"] input[value=".json"]').check();
    // The file is named after the sequence
    cy.get('.MuiDialog-root input#file_name').should('have.value', 'eGFP-PCR');
    // In browsers where the next frame comes before the timeouts (as in Chrome, not in Cypress's Electron),
    // the tour saw the dialog close before driver.js advanced, and went back to "Save your work": delay the
    // timeouts, so that the frame comes first here too
    cy.window().then((win) => {
      const { setTimeout } = win;
      cy.stub(win, 'setTimeout').callsFake((callback, delay = 0, ...args) => setTimeout(callback, delay + 100, ...args));
    });
    cy.get('.MuiDialog-root button').contains('Save file').click();

    checkTourStep('Load it back');
    cy.get('.driver-popover-next-btn').should('have.text', 'Finish').click();
    cy.get('.driver-popover').should('not.exist');

    // An analytics event for each step, sent once even if the user went back to it (the download icon)
    cy.get('@umamiTrack').should('have.been.calledWith', 'tour-first-steps-step-1', { tour: 'first-steps', step: 1 });
    cy.get('@umamiTrack').should('have.been.calledWith', 'tour-first-steps-last-step');
    cy.get('@umamiTrack').then((track) => {
      const events = track.getCalls().map((call) => call.args[0]);
      expect(events.every((event) => event.startsWith('tour-first-steps-')), 'only tour events').to.equal(true);
      expect(new Set(events).size, 'each event sent once').to.equal(events.length);
      expect(events.at(-1)).to.equal('tour-first-steps-last-step');
    });

    // What the last step says: reload, and drop the file to get the strategy back
    const filePath = 'cypress/downloads/eGFP-PCR.json';
    cy.readFile(filePath).its('primers').should('have.length', 2);
    cy.reload();
    cy.get('li#source-1').should('exist');
    cy.get('div.cloning-history').selectFile(filePath, { action: 'drag-drop' });
    cy.get('#sequence-4', { timeout: 20000 }).contains('717 bps');
    cy.get('#sequence-4 #sequence-1').contains('pKT128');
    cy.get('#source-4').contains('PCR with primers fwd and rvs');
  });

  it('asks before clearing the cloning strategy, and keeps it if the user cancels', () => {
    manuallyTypeSequence('ACGT');
    startTour('Getting started');
    cy.get('.tours-clear-dialog').contains('your sequences and primers will be removed');
    cy.get('.tours-clear-dialog button').contains('Cancel').click();
    cy.get('.tours-clear-dialog').should('not.exist');
    cy.get('.driver-popover').should('not.exist');
    cy.get('#sequence-1').should('exist');
    // Starting from an empty strategy does not ask
    deleteSourceById(1);
    cy.get('#sequence-1').should('not.exist');
    startTour('Getting started');
    cy.get('.tours-clear-dialog').should('not.exist');
    checkTourStep('Getting started');
  });

  it('can be closed at any step', () => {
    startTour('Getting started');
    clickTourNext();
    clickTourNext();
    checkTourStep('Import a sequence');
    cy.get('.driver-popover-close-btn').click();
    cy.get('.driver-popover').should('not.exist');
    // The page can be used again
    cy.get('#source-1 [data-tour="source-type-select"] .MuiInputBase-root').click();
    cy.get('li[data-value="ManuallyTypedSource"]').should('exist');
  });
});

describe('Guided tours tab', () => {
  it('lists the tours with a subtitle', () => {
    cy.visit('/');
    // No hint: the tests dismiss it (see cypress/support/e2e.js)
    cy.get('.tours-hint').should('not.exist');
    cy.get('.tours-side-tab').click();
    cy.get('.tours-dialog').contains('Guided tours');
    cy.get('.tours-dialog-item').contains('Getting started');
    cy.get('.tours-dialog-item').contains('Import a plasmid');
    cy.get('body').type('{esc}');
    cy.get('.tours-dialog').should('not.exist');
  });

  it('shows a hint on the first visit until the user dismisses it', { expose: { showToursHint: true } }, () => {
    cy.visit('/');
    cy.get('.tours-hint').contains('First time here?');
    cy.get('.tours-hint button').contains("Don't show again").click();
    cy.get('.tours-hint').should('not.exist');
    cy.window().its('localStorage').invoke('getItem', 'opencloning-tours-hint-dismissed').should('equal', 'true');
    cy.reload();
    cy.get('.tours-side-tab').should('exist');
    cy.get('.tours-hint').should('not.exist');
  });

  it('does not show the hint again once the user has opened the tours', { expose: { showToursHint: true } }, () => {
    cy.visit('/');
    cy.get('.tours-hint button').contains('Show tours').click();
    cy.get('.tours-dialog-item').contains('Getting started');
    cy.get('.tours-hint').should('not.exist');
    cy.get('body').type('{esc}');
    cy.get('.tours-dialog').should('not.exist');
    cy.get('.tours-hint').should('not.exist');
    cy.reload();
    cy.get('.tours-side-tab').should('exist');
    cy.get('.tours-hint').should('not.exist');
  });
});
