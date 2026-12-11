import { clickMultiSelectOption } from '../common_functions';

function startTour() {
  cy.get('.MuiToolbar-root button').contains('About').click();
  cy.get('li').contains('Homologous recombination tour').click();
}

function overlaps(a, b) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

// Checks the title of the step, and that its popover does not cover the highlighted element
function checkStep(title) {
  cy.get('.driver-popover-title', { timeout: 30000 }).should('have.text', title);
  cy.get('.driver-popover').should(($popover) => {
    const highlighted = Cypress.$('.driver-active-element')[0];
    // Steps without an element highlight a dummy one, under the popover
    if (highlighted && highlighted.id !== 'driver-dummy-element') {
      expect(overlaps($popover[0].getBoundingClientRect(), highlighted.getBoundingClientRect()), `popover of "${title}" covers the highlighted element`).to.equal(false);
    }
  });
}

// Clicks an icon that opens a dialog, and closes its tooltip, which would stay open above the dialog
// (see the guided-tours skill)
function clickIconWithTooltip(selector) {
  cy.get(selector).click();
  cy.get(selector).trigger('mouseout', { force: true });
}

function clickNext() {
  cy.get('.driver-popover-next-btn').click();
}

describe('Guided tour: homologous recombination', () => {
  beforeEach(() => {
    cy.visit('/');
  });

  // See tour_first_steps.cy.js for why the scroll behaviour and the viewport
  it('replaces ase1 with the natMX6 cassette', { scrollBehavior: 'nearest', viewportWidth: 1366, viewportHeight: 900, defaultCommandTimeout: 30000 }, () => {
    startTour();
    checkStep('Homologous recombination');
    clickNext();

    // The cassette plasmid, from Euroscarf
    checkStep('Import the cassette plasmid');
    cy.get('#source-1 [data-tour="source-type-select"] .MuiInputBase-root').click();
    cy.get('li[data-value="RepositoryIdSource"]').click();
    checkStep('Choose a repository');
    cy.get('#source-1 [data-tour="repository-select"] .MuiInputBase-root').click();
    cy.get('li[data-value="EuroscarfSource"]').click();
    checkStep('Import pFA6a-natMX6');
    cy.get('#repository-id-1').should('have.value', 'P30437');
    cy.get('#source-1 button').contains('Submit').click();

    // pLannotate
    checkStep('Improve the annotation');
    cy.get('#sequence-1').contains('pFA6a-natMX6');
    cy.get('#sequence-1 [data-tour="annotate-sequence"]').click();
    cy.get('#sequence-1 [data-tour="annotate-sequence"]').trigger('mouseout', { force: true });
    checkStep('pLannotate');
    cy.get('.annotate-sequence-dialog button').contains('Annotate').click();
    checkStep('A single cassette feature');
    clickNext();

    // The target, from the genome
    checkStep('Add the locus sequence');
    cy.get('[data-tour="add-source"]').last().click();
    checkStep('Import from the genome');
    cy.get('#source-2 [data-tour="source-type-select"] .MuiInputBase-root').click();
    cy.get('li[data-value="GenomeCoordinatesSource"]').click();
    checkStep('Type of region');
    clickMultiSelectOption('Type of region', 'Locus in reference genome', '#source-2');
    checkStep('The species');
    cy.get('#source-2 label').contains('Species').siblings('div').children('input')
      .should('have.value', 'Schizosaccharomyces pombe');
    cy.get('[role="presentation"]', { timeout: 30000 }).contains('Schizosaccharomyces pombe').click();
    checkStep('The gene');
    cy.get('#source-2 label').contains('Gene').siblings('div').children('input')
      .should('have.value', 'ase1');
    cy.get('[role="presentation"]', { timeout: 30000 }).contains(/ase1/i).click();
    checkStep('Import the locus');
    cy.get('#source-2 button').contains('Submit').click();

    // The PCR with homology-arm primers
    checkStep('Amplify the cassette');
    cy.get('#sequence-1 [data-tour="use-sequence"]').click();
    checkStep('Choose the step');
    cy.get('li#source-3 [data-tour="source-type-select"] .MuiInputBase-root').click();
    cy.get('li[data-value="PCRSource"]').click();
    checkStep('Design the primers');
    cy.get('#source-3 button').contains('Design primers').click();
    checkStep('Purpose of the primers');
    clickMultiSelectOption('Purpose of primers', 'Homologous Recombination', '#source-3');
    checkStep('The target');
    clickMultiSelectOption('Target sequence', '2', '#source-3');
    checkStep('Open the primer designer');
    cy.get('#source-3 button').contains('Design primers').click();

    // The primer designer: the user selects regions in the editor
    checkStep('See the plasmid');
    cy.get('.main-editor-tab-pannel .veTabCircularMap').click();
    checkStep('Select the cassette');
    cy.get('.main-editor-tab-pannel .veCircularViewFeature[data-title*="natMX6"]').first().click({ force: true });
    checkStep('Sequence Map');
    cy.get('.main-editor-tab-pannel .veTabSequenceMap').click();
    checkStep('Base-level selection');
    clickNext();
    checkStep('Confirm the region');
    cy.get('.primer-design #tab-panel-0 button').contains('Choose region').click();
    // The editor now shows the locus, which is linear
    checkStep('Now the locus');
    cy.get('.main-editor-tab-pannel .veTabLinearMap').click();
    checkStep('Select the region to replace');
    cy.get('.main-editor-tab-pannel g.veRowViewFeature').contains('title', '(CDS) - ase1').first().parent()
      .click({ force: true });
    checkStep('Confirm the region');
    cy.get('.primer-design #tab-panel-1 button').contains('Choose region').click();
    checkStep('The product');
    clickNext();
    checkStep('Primer settings');
    clickNext();
    checkStep('Get the primers');
    cy.get('.primer-design #tab-panel-2 button').contains('Design primers').click();
    checkStep('Your primers');
    cy.get('.primer-design-form input').first().should('have.value', 'forward');
    cy.get('.primer-design button').contains('Save primers').click();

    // Back in the Cloning tab
    checkStep('Run the PCR');
    cy.get('#source-3 button').contains('Perform PCR').click();
    checkStep('Rename the PCR product');
    clickIconWithTooltip('#sequence-3 > :first-child [data-tour="rename-sequence"]');
    checkStep('The new name');
    cy.get('#sequence_rename').should('have.value', 'NatMX6_with_ase1_arms');
    cy.get('.MuiDialog-root button').contains('Rename').click();

    // The tour waits for the user to click Recombine
    checkStep('Recombine');
    cy.get('.driver-popover-title').should('have.text', 'Recombine');
    cy.get('button').contains('Recombine').click();
    checkStep('Rename the allele');
    cy.contains('li', 'Homologous recombination').should('exist');
    clickIconWithTooltip('#sequence-4 > :first-child [data-tour="rename-sequence"]');
    checkStep('The allele name');
    cy.get('#sequence_rename').should('have.value', 'ase1\u0394::NatMX6');
    cy.get('.MuiDialog-root button').contains('Rename').click();
    checkStep('Done: ase1\u0394::NatMX6');
    cy.get('#sequence-4 > :first-child').contains('ase1\u0394::NatMX6');
    cy.get('.driver-popover-next-btn').should('have.text', 'Finish').click();
    cy.get('.driver-popover').should('not.exist');
  });

  it('can be closed at any step', () => {
    startTour();
    clickNext();
    checkStep('Import the cassette plasmid');
    cy.get('.driver-popover-close-btn').click();
    cy.get('.driver-popover').should('not.exist');
  });
});
