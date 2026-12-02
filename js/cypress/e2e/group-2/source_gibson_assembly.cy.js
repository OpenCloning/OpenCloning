import { addSource, manuallyTypeSequence, clickMultiSelectOption, loadHistory, deleteSourceById } from '../common_functions';

// 25 bp of homology between the fragments of the overhang tests
const homology = 'ACGTTGCATGCATTCAGGCATGCAT';

describe('Tests Gibson assembly functionality', () => {
  beforeEach(() => {
    cy.visit('/');
  });
  it('works in the normal case', () => {
    loadHistory('cypress/test_starting_point/source_gibson_assembly.json');
    cy.get('li#sequence-2', { timeOut: 20000 });
    addSource('GibsonAssemblySource');
    clickMultiSelectOption('Assembly inputs', '2', 'li#source-9');
    clickMultiSelectOption('Assembly inputs', '3', 'li#source-9');

    cy.get('li#source-9 li#sequence-1').should('exist');
    cy.get('li#source-9 li#sequence-2').should('exist');
    cy.get('li#source-9 li#sequence-3').should('exist');
    cy.get('li#source-9 button').contains('Submit').click();
    cy.get('.submit-backend-api .loading-progress').should('not.exist', { timeout: 20000 });

    cy.get('li#source-9').contains('Gibson assembly');

    cy.get('li#sequence-9').contains('Payload 1');
    cy.get('li#sequence-9').contains('Payload 2');
    cy.get('li#sequence-9').contains('Payload 3');
  });
  it('correctly applies circular constrain and shows the right errors', () => {
    loadHistory('cypress/test_starting_point/source_gibson_assembly.json');
    cy.get('li#sequence-2', { timeOut: 20000 });
    // Remove sequence that allows circularisation
    deleteSourceById(1);
    addSource('GibsonAssemblySource');
    clickMultiSelectOption('Assembly inputs', '3', 'li#source-9');
    // Constrain to circular
    cy.get('#tab-panel-0 span').contains('Circular assemblies').click();
    // Should show an error
    cy.get('li#source-9 button').contains('Submit').click();
    cy.get('.submit-backend-api .loading-progress').should('not.exist', { timeout: 20000 });
    cy.get('li#source-9 .MuiAlert-message').contains('No circular assembly');
    // Remove the circular constraint
    cy.get('#tab-panel-0 span').contains('Circular assemblies').click();
    cy.get('li#source-9 button').contains('Submit').click();
    cy.get('.submit-backend-api .loading-progress').should('not.exist', { timeout: 20000 });
    cy.get('li#source-9').contains('Gibson assembly');
    cy.get('li#sequence-9').contains('Payload 2');
    cy.get('li#sequence-9').contains('Payload 3');
  });
  it('works for single inputs', () => {
    manuallyTypeSequence('aagaattcaaaaGTCGACaacccccaagaattcaaaaGTCGACaa');
    addSource('GibsonAssemblySource');
    cy.get('li#source-2 button').contains('Submit').click();
    cy.get('.submit-backend-api .loading-progress').should('not.exist', { timeout: 20000 });
    cy.get('li#sequence-2 li#source-2').contains('Gibson assembly');
    cy.get('li#sequence-2').contains('25 bps');
  });
  it('warns about the overhangs that will be trimmed', () => {
    // Sequence 1 has a single 5' overhang, sequence 2 has 3' overhangs on both ends
    manuallyTypeSequence(`aaaaaaaaaa${homology}GATC`, false, [0, -4]);
    cy.get('svg[data-testid="AddCircleIcon"]', { timeout: 20000 }).last().click();
    manuallyTypeSequence(`${homology}cccccccccc`, false, [2, 3]);
    addSource('GibsonAssemblySource');
    clickMultiSelectOption('Assembly inputs', '2', 'li#source-3');

    // Gibson assembly chews back the 5' overhangs
    cy.get('li#source-3 .overhang-warning').should('contain', "The 5' overhang of sequence 1 (name) will be trimmed.");
    cy.get('li#source-3 .overhang-warning').should('not.contain', 'sequence 2');

    // In-Fusion chews back the 3' overhangs instead
    cy.get('li#source-3 .MuiInputBase-root').eq(0).click();
    cy.get('li[data-value="InFusionSource"]').click();
    cy.get('li#source-3 .overhang-warning').should('contain', "The 3' overhangs of sequence 2 (name) will be trimmed.");
    cy.get('li#source-3 .overhang-warning').should('not.contain', 'sequence 1');

    // Overlap extension PCR and in vivo assembly keep the overhangs
    cy.get('li#source-3 .MuiInputBase-root').eq(0).click();
    cy.get('li[data-value="OverlapExtensionPCRLigationSource"]').click();
    cy.get('li#source-3 .overhang-warning').should('not.exist');
    cy.get('li#source-3 .MuiInputBase-root').eq(0).click();
    cy.get('li[data-value="InVivoAssemblySource"]').click();
    cy.get('li#source-3 .overhang-warning').should('not.exist');
  });
  it('assembles despite the overhang warning, trimming the overhang', () => {
    manuallyTypeSequence(`aaaaaaaaaa${homology}GATC`, false, [0, -4]);
    cy.get('svg[data-testid="AddCircleIcon"]', { timeout: 20000 }).last().click();
    manuallyTypeSequence(`${homology}cccccccccc`);
    addSource('GibsonAssemblySource');
    clickMultiSelectOption('Assembly inputs', '2', 'li#source-3');
    cy.get('li#source-3 .overhang-warning').should('contain', "The 5' overhang of sequence 1 (name) will be trimmed.");
    cy.get('li#source-3 button').contains('Submit').click();
    cy.get('.submit-backend-api .loading-progress').should('not.exist', { timeout: 20000 });
    // The 4 bases of the overhang are not in the product: 35 + 35 - 25 = 45
    // The timeout goes on cy.get: an options object passed to should() is ignored
    cy.get('li#sequence-3 li#source-3', { timeout: 20000 }).should('contain', 'Gibson assembly');
    cy.get('li#sequence-3', { timeout: 20000 }).should('contain', '45 bps');
  });
});

// TODO: minimal homology, resubmission, errors from server
