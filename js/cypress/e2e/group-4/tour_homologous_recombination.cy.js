import {
  checkTourStep, clickIconWithTooltip, clickMultiSelectOption, clickTourNext, startTour,
} from '../common_functions';

describe('Guided tour: homologous recombination', () => {
  beforeEach(() => {
    cy.visit('/');
  });

  // See tour_first_steps.cy.js for why the scroll behaviour and the viewport
  it('replaces ase1 with the natMX6 cassette', { scrollBehavior: 'nearest', viewportWidth: 1366, viewportHeight: 900, defaultCommandTimeout: 30000 }, () => {
    startTour('Gene deletion by homologous recombination');
    checkTourStep('Homologous recombination');
    clickTourNext();

    // The cassette plasmid, from Euroscarf
    checkTourStep('Import the cassette plasmid');
    cy.get('#source-1 [data-tour="source-type-select"] .MuiInputBase-root').click();
    cy.get('li[data-value="RepositoryIdSource"]').click();
    checkTourStep('Choose a repository');
    cy.get('#source-1 [data-tour="repository-select"] .MuiInputBase-root').click();
    cy.get('li[data-value="EuroscarfSource"]').click();
    checkTourStep('Import pFA6a-natMX6');
    cy.get('#repository-id-1').should('have.value', 'P30437');
    cy.get('#source-1 button').contains('Submit').click();

    // pLannotate
    checkTourStep('Improve the annotation');
    cy.get('#sequence-1').contains('pFA6a-natMX6');
    cy.get('#sequence-1 [data-tour="annotate-sequence"]').click();
    cy.get('#sequence-1 [data-tour="annotate-sequence"]').trigger('mouseout', { force: true });
    checkTourStep('pLannotate');
    cy.get('.annotate-sequence-dialog button').contains('Annotate').click();
    checkTourStep('A single cassette feature');
    clickTourNext();

    // The target, from the genome
    checkTourStep('Add the locus sequence');
    cy.get('[data-tour="add-source"]').last().click();
    checkTourStep('Import from the genome');
    cy.get('#source-2 [data-tour="source-type-select"] .MuiInputBase-root').click();
    cy.get('li[data-value="GenomeCoordinatesSource"]').click();
    checkTourStep('Type of region');
    clickMultiSelectOption('Type of region', 'Locus in reference genome', '#source-2');
    checkTourStep('The species');
    cy.get('#source-2 label').contains('Species').siblings('div').children('input')
      .should('have.value', 'Schizosaccharomyces pombe');
    cy.get('[role="presentation"]', { timeout: 30000 }).contains('Schizosaccharomyces pombe').click();
    checkTourStep('The gene');
    cy.get('#source-2 label').contains('Gene').siblings('div').children('input')
      .should('have.value', 'ase1');
    cy.get('[role="presentation"]', { timeout: 30000 }).contains(/ase1/i).click();
    checkTourStep('Import the locus');
    cy.get('#source-2 button').contains('Submit').click();

    // The PCR with homology-arm primers
    checkTourStep('Amplify the cassette');
    cy.get('#sequence-1 [data-tour="use-sequence"]').click();
    checkTourStep('Choose the step');
    cy.get('li#source-3 [data-tour="source-type-select"] .MuiInputBase-root').click();
    cy.get('li[data-value="PCRSource"]').click();
    checkTourStep('Design the primers');
    cy.get('#source-3 button').contains('Design primers').click();
    checkTourStep('Purpose of the primers');
    clickMultiSelectOption('Purpose of primers', 'Homologous Recombination', '#source-3');
    checkTourStep('The target');
    clickMultiSelectOption('Target sequence', '2', '#source-3');
    checkTourStep('Open the primer designer');
    cy.get('#source-3 button').contains('Design primers').click();

    // The primer designer: the user selects regions in the editor
    checkTourStep('See the plasmid');
    cy.get('.main-editor-tab-pannel .veTabCircularMap').click();
    checkTourStep('Select the cassette');
    cy.get('.main-editor-tab-pannel .veCircularViewFeature[data-title*="natMX6"]').first().click({ force: true });
    checkTourStep('Sequence Map');
    cy.get('.main-editor-tab-pannel .veTabSequenceMap').click();
    checkTourStep('Base-level selection');
    clickTourNext();
    checkTourStep('Confirm the region');
    cy.get('.primer-design #tab-panel-0 button').contains('Choose region').click();
    // The editor now shows the locus, which is linear
    checkTourStep('Now the locus');
    cy.get('.main-editor-tab-pannel .veTabLinearMap').click();
    checkTourStep('Select the region to replace');
    cy.get('.main-editor-tab-pannel g.veRowViewFeature').contains('title', '(CDS) - ase1').first().parent()
      .click({ force: true });
    checkTourStep('Confirm the region');
    cy.get('.primer-design #tab-panel-1 button').contains('Choose region').click();
    checkTourStep('The product');
    clickTourNext();
    checkTourStep('Primer settings');
    clickTourNext();
    checkTourStep('Get the primers');
    cy.get('.primer-design #tab-panel-2 button').contains('Design primers').click();
    checkTourStep('Your primers');
    cy.get('.primer-design-form input').first().should('have.value', 'forward');
    cy.get('.primer-design button').contains('Save primers').click();

    // Back in the Cloning tab
    checkTourStep('Run the PCR');
    cy.get('#source-3 button').contains('Perform PCR').click();
    checkTourStep('Rename the PCR product');
    clickIconWithTooltip('#sequence-3 > :first-child [data-tour="rename-sequence"]');
    checkTourStep('The new name');
    cy.get('#sequence_rename').should('have.value', 'NatMX6_with_ase1_arms');
    cy.get('.MuiDialog-root button').contains('Rename').click();

    // The tour waits for the user to click Recombine
    checkTourStep('Recombine');
    cy.get('.driver-popover-title').should('have.text', 'Recombine');
    cy.get('button').contains('Recombine').click();
    checkTourStep('Rename the allele');
    cy.contains('li', 'Homologous recombination').should('exist');
    clickIconWithTooltip('#sequence-4 > :first-child [data-tour="rename-sequence"]');
    checkTourStep('The allele name');
    cy.get('#sequence_rename').should('have.value', 'ase1\u0394::NatMX6');
    cy.get('.MuiDialog-root button').contains('Rename').click();
    checkTourStep('Done: ase1\u0394::NatMX6');
    cy.get('#sequence-4 > :first-child').contains('ase1\u0394::NatMX6');
    cy.get('.driver-popover-next-btn').should('have.text', 'Finish').click();
    cy.get('.driver-popover').should('not.exist');
  });

  it('goes back to the annotate icon if the user cancels pLannotate', { scrollBehavior: 'nearest', viewportWidth: 1366, viewportHeight: 900 }, () => {
    startTour('Gene deletion by homologous recombination');
    clickTourNext();
    cy.get('#source-1 [data-tour="source-type-select"] .MuiInputBase-root').click();
    cy.get('li[data-value="RepositoryIdSource"]').click();
    cy.get('#source-1 [data-tour="repository-select"] .MuiInputBase-root').click();
    cy.get('li[data-value="EuroscarfSource"]').click();
    checkTourStep('Import pFA6a-natMX6');
    cy.get('#source-1 button').contains('Submit').click();
    checkTourStep('Improve the annotation');
    cy.get('#sequence-1 [data-tour="annotate-sequence"]').click();
    cy.get('#sequence-1 [data-tour="annotate-sequence"]').trigger('mouseout', { force: true });
    checkTourStep('pLannotate');
    // Cancel is not a successful annotation
    cy.get('.annotate-sequence-dialog button').contains('Cancel').click();
    checkTourStep('Improve the annotation');
  });

  it('can be closed at any step', () => {
    startTour('Gene deletion by homologous recombination');
    clickTourNext();
    checkTourStep('Import the cassette plasmid');
    cy.get('.driver-popover-close-btn').click();
    cy.get('.driver-popover').should('not.exist');
  });
});
