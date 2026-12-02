import { manuallyTypeSequence } from '../common_functions';
import defaultConfig from '../../../apps/opencloning/public/config.dev.json';

// What the backend returns: the same sequence (same id), with the features found by pLannotate
const annotatedGenbank = `LOCUS       seq                        5 bp    DNA     linear   SYN 01-DEC-2026
DEFINITION  .
COMMENT     Annotated with pLannotate v1.2.2
FEATURES             Location/Qualifiers
     misc_feature    1..3
                     /note="pLannotate"
                     /label="annotated_feature"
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
    cy.intercept('POST', '**/annotate/plannotate', (req) => {
      req.reply({ statusCode: 200, body: { ...req.body, file_content: annotatedGenbank }, delay: 500 });
    }).as('annotate');
    cy.window().its('store').invoke('getState').its('cloning.sources').then((sourcesBefore) => {
      cy.get('.sequence-node svg[data-testid="AutoFixHighIcon"]').click();
      cy.get('.annotate-sequence-dialog').contains('will be replaced');
      cy.get('.annotate-sequence-dialog button').contains('Annotate').click();
      // The UI is blocked while the sequence is annotated
      cy.get('.loading-backdrop').contains('Annotating with pLannotate...');

      // The request is the sequence itself
      cy.wait('@annotate').its('request.body.id').should('eq', 1);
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
  });

  it('shows errors in the dialog', () => {
    cy.intercept('POST', '**/annotate/plannotate', {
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
