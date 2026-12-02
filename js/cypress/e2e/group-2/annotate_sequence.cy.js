import { loadHistory, manuallyTypeSequence } from '../common_functions';
import defaultConfig from '../../../apps/opencloning/public/config.dev.json';

// What the backend returns: the same sequence (same id), with the features found by pLannotate 2
const annotatedGenbank = `LOCUS       seq                        5 bp    DNA     linear   SYN 01-DEC-2026
DEFINITION  .
COMMENT     Annotated with pLannotate v2.0.0
FEATURES             Location/Qualifiers
     misc_feature    1..3
                     /note="description of the hit"
                     /label="annotated_feature"
                     /annotator="pLannotate"
                     /database="snapgene"
                     /identity="100.0"
                     /match_length="100.0"
                     /fragment="False"
ORIGIN
        1 atata
//`;

describe('Annotate a sequence with pLannotate', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/config.json', (req) => {
      req.reply({ statusCode: 200, body: { ...defaultConfig, enablePlannotate: true } });
    }).as('configRequest');
    cy.visit('/');
    cy.wait('@configRequest');
    manuallyTypeSequence('atata');
  });

  it('replaces the content of the sequence, without adding a source', () => {
    cy.intercept('POST', '**/annotate/plannotate*', (req) => {
      req.reply({ statusCode: 200, body: { ...req.body, file_content: annotatedGenbank }, delay: 500 });
    }).as('annotate');
    cy.window().its('store').invoke('getState').its('cloning.sources').then((sourcesBefore) => {
      cy.get('.sequence-node svg[data-testid="AutoFixHighIcon"]').click();
      cy.get('.annotate-sequence-dialog input[value="replace"]').should('be.checked');
      cy.get('.annotate-sequence-dialog button').contains('Annotate').click();
      // The UI is blocked while the sequence is annotated
      cy.get('.loading-backdrop').contains('Annotating with pLannotate...');

      // The request is the sequence itself
      cy.wait('@annotate').then(({ request }) => {
        expect(request.body.id).to.eq(1);
        expect(request.url).to.include('keep_features=false');
      });
      cy.get('.MuiAlert-message').contains('Sequence annotated with pLannotate');
      cy.get('.annotate-sequence-dialog').should('not.exist');
      cy.get('.loading-backdrop').should('not.be.visible');

      cy.window().its('store').invoke('getState').then((state) => {
        const { sequences, sources, teselaJsonCache } = state.cloning;
        expect(sequences).to.have.length(1);
        expect(sequences[0].file_content).to.contain('annotated_feature');
        expect(teselaJsonCache[1].features.map((f) => f.name)).to.include('annotated_feature');
        expect(sources).to.deep.equal(sourcesBefore);
      });
    });

    // The source of the sequence shows that it was annotated with pLannotate, and the summary of the hits
    cy.get('li#source-1 .plannotate-summary').contains('Annotated with pLannotate v2.0.0');
    cy.get('li#source-1 .plannotate-summary button').contains('See summary').click();
    cy.get('.plannotate-summary-dialog tbody tr').should('have.length', 1);
    cy.get('.plannotate-summary-dialog tbody tr').first().contains('annotated_feature');
    cy.get('.plannotate-summary-dialog tbody tr').first().contains('1..3');
    cy.get('.plannotate-summary-dialog tbody tr').first().contains('description of the hit');
    cy.get('.plannotate-summary-dialog button').contains('Close').click();
    cy.get('.plannotate-summary-dialog').should('not.exist');
  });

  it('shows the summary of sequences annotated with pLannotate, with links to the hits', () => {
    // Migrated from an AnnotationSource: the annotated sequence is the output of the uploaded file
    loadHistory('apps/opencloning/public/examples/plannotate.json');
    cy.get('.history-loaded-dialog').contains('Replace existing').click();
    cy.get('.history-loaded-dialog button').contains('Select').click();
    cy.get('li#source-1 .plannotate-summary', { timeout: 20000 }).contains('Annotated with pLannotate v1.2.2');
    cy.get('li#source-1 .plannotate-summary button').contains('See summary').click();
    cy.get('.plannotate-summary-dialog tbody tr').should('have.length', 15);
    cy.get('.plannotate-summary-dialog tr').contains('MRL1 (fragment)').closest('tr')
      .find('a[href="https://www.uniprot.org/uniprotkb/Q75BD5"]').contains('UniProtKB/Swiss-Prot:Q75BD5');
    cy.get('.plannotate-summary-dialog tr').contains('RNAI').closest('tr')
      .find('a[href="https://rfam.org/family/RF00106"]').should('exist');
    cy.get('.plannotate-summary-dialog tr').contains('KanR').closest('tr').find('a').should('not.exist');
  });

  it('does not show the summary for sequences not annotated with pLannotate', () => {
    cy.get('li#source-1').contains('Manually typed sequence');
    cy.get('.plannotate-summary').should('not.exist');
  });

  it('can keep the current features', () => {
    cy.intercept('POST', '**/annotate/plannotate*', (req) => {
      req.reply({ statusCode: 200, body: { ...req.body, file_content: annotatedGenbank } });
    }).as('annotate');
    cy.get('.sequence-node svg[data-testid="AutoFixHighIcon"]').click();
    // By default, the features are replaced
    cy.get('.annotate-sequence-dialog input[value="replace"]').should('be.checked');
    cy.get('.annotate-sequence-dialog label').contains('Keep the current features').click();
    cy.get('.annotate-sequence-dialog input[value="add"]').should('be.checked');
    cy.get('.annotate-sequence-dialog input[value="replace"]').should('not.be.checked');
    cy.get('.annotate-sequence-dialog button').contains('Annotate').click();
    cy.wait('@annotate').its('request.url').should('include', 'keep_features=true');
  });

  it('shows errors in the dialog', () => {
    cy.intercept('POST', '**/annotate/plannotate*', {
      statusCode: 503, body: { detail: 'Cannot connect to plannotate server' },
    }).as('annotate');
    cy.get('.sequence-node svg[data-testid="AutoFixHighIcon"]').click();
    cy.get('.annotate-sequence-dialog button').contains('Annotate').click();
    cy.wait('@annotate');
    cy.get('.annotate-sequence-dialog .MuiAlert-message').contains('Cannot connect to plannotate server');
    cy.window().its('store').invoke('getState').its('cloning.sequences.0.file_content')
      .should('not.contain', 'annotated_feature');
  });
});
