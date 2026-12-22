import { addPrimer, addSource, closeAlerts, manuallyTypeSequence, setInputValue } from '../common_functions';

const template = 'ATGCAAACAGTAATGATGGATGACATTCATGTGAACATTTAG';
// Binds at 1..19, with a 5' tail that does not anneal
const fwd = 'GGGGATGCAAACAGTAATGATGG';
// Binds at complement(23..42)
const rev = 'CTAAATGTTCACATGAATGT';
// Does not bind
const other = 'CCCCCCCCCCCCCCCCCCCC';
// fwd without its tail and with a mismatch at its 10th base: only 9 bases match 3' of it
const fwdMismatch = 'ATGCAAACAATAATGATGG';

function openMapPrimersDialog() {
  // The summary of a mapping has the same icon, but not in the corner of the node
  cy.get('.sequence-node .node-corner svg[data-testid="AutoFixHighIcon"]').click();
  cy.get('.annotate-sequence-dialog .annotation-tool-select').click();
  cy.get('li[data-value="primers"]').click();
}

describe('Map primers onto a sequence', () => {
  beforeEach(() => {
    cy.visit('/');
  });

  it('annotates the binding sites in place, and shows a summary', () => {
    manuallyTypeSequence(template);
    addPrimer('fwd', fwd);
    addPrimer('rev', rev);
    addPrimer('other', other);
    cy.window().its('store').invoke('getState').its('cloning.sources').then((sourcesBefore) => {
      openMapPrimersDialog();
      cy.get('.annotate-sequence-dialog').contains('the 3 primers of the Primers tab');
      cy.get('.annotate-sequence-dialog button').contains('Annotate').click();
      cy.get('.MuiAlert-message', { timeout: 20000 }).contains('Mapped 2 primer binding sites');
      cy.get('.annotate-sequence-dialog').should('not.exist');

      cy.window().its('store').invoke('getState').then((state) => {
        const { sequences, sources } = state.cloning;
        expect(sequences).to.have.length(1);
        expect(sequences[0].file_content).to.contain('/annotator="OpenCloning primer mapping"');
        expect(sequences[0].file_content).to.contain(`/note="sequence: ${fwd}"`);
        expect(sources).to.deep.equal(sourcesBefore);
      });
    });

    cy.get('li#source-1 .primer-mapping-summary').contains('2 primer binding sites mapped');
    cy.get('li#source-1 .primer-mapping-summary button').contains('See summary').click();
    cy.get('.primer-mapping-summary-dialog tbody tr').should('have.length', 2);
    cy.get('.primer-mapping-summary-dialog tbody tr').eq(0).within(() => {
      cy.get('td').eq(0).should('have.text', 'fwd');
      cy.get('td').eq(1).should('have.text', '1..19');
      cy.get('td').eq(2).should('have.text', 'forward');
      cy.get('td').eq(3).should('have.text', '19 / 23 bp');
      cy.get('td').eq(4).should('have.text', '0');
    });
    cy.get('.primer-mapping-summary-dialog tbody tr').eq(1).within(() => {
      cy.get('td').eq(0).should('have.text', 'rev');
      cy.get('td').eq(1).should('have.text', 'complement(23..42)');
      cy.get('td').eq(2).should('have.text', 'reverse');
      cy.get('td').eq(3).should('have.text', '20 / 20 bp');
    });
    cy.get('.primer-mapping-summary-dialog button').contains('Close').click();
    cy.get('.primer-mapping-summary-dialog').should('not.exist');
  });

  it('allows mismatches, and replaces a previous mapping', () => {
    manuallyTypeSequence(template);
    addPrimer('fwd_mismatch', fwdMismatch);
    openMapPrimersDialog();
    cy.get('.annotate-sequence-dialog button').contains('Annotate').click();
    cy.get('.MuiAlert-message', { timeout: 20000 }).contains('No primer binds this sequence');
    cy.get('li#source-1 .primer-mapping-summary').should('not.exist');

    openMapPrimersDialog();
    setInputValue('Mismatches allowed', '1', '.annotate-sequence-dialog');
    cy.get('.annotate-sequence-dialog button').contains('Annotate').click();
    cy.get('.MuiAlert-message', { timeout: 20000 }).contains('Mapped 1 primer binding site');
    cy.get('li#source-1 .primer-mapping-summary button').contains('See summary').click();
    cy.get('.primer-mapping-summary-dialog tbody tr').should('have.length', 1);
    cy.get('.primer-mapping-summary-dialog tbody tr td').eq(4).should('have.text', '1');
    // The melting temperature of a site with mismatches is an estimate
    cy.get('.primer-mapping-summary-dialog tbody tr td').eq(5).find('span').trigger('mouseover');
    cy.contains('Estimate: lowered to account for the mismatches').should('exist');
    cy.get('.primer-mapping-summary-dialog button').contains('Close').click();

    // Mapping again does not add the same features twice
    openMapPrimersDialog();
    setInputValue('Mismatches allowed', '1', '.annotate-sequence-dialog');
    cy.get('.annotate-sequence-dialog button').contains('Annotate').click();
    // The summary already says 1 site, so wait for the dialog to close (on success) before checking it
    cy.get('.annotate-sequence-dialog', { timeout: 20000 }).should('not.exist');
    cy.get('li#source-1 .primer-mapping-summary').contains('1 primer binding site mapped');
  });

  it('cannot be submitted without primers or with invalid parameters', () => {
    manuallyTypeSequence(template);
    openMapPrimersDialog();
    cy.get('.annotate-sequence-dialog').contains('Add primers in the Primers tab');
    cy.get('.annotate-sequence-dialog button').contains('Annotate').should('be.disabled');
    cy.get('.annotate-sequence-dialog button').contains('Cancel').click();

    addPrimer('fwd', fwd);
    openMapPrimersDialog();
    cy.get('.annotate-sequence-dialog button').contains('Annotate').should('not.be.disabled');
    const annotateButton = () => cy.get('.annotate-sequence-dialog button').contains('Annotate');
    setInputValue('Minimal annealing length', '0', '.annotate-sequence-dialog');
    annotateButton().should('be.disabled');
    setInputValue('Minimal annealing length', '12.5', '.annotate-sequence-dialog');
    annotateButton().should('be.disabled');
    setInputValue('Minimal annealing length', '12', '.annotate-sequence-dialog');
    annotateButton().should('not.be.disabled');
    cy.get('.annotate-sequence-dialog').contains('Minimal annealing length').siblings('div').first()
      .children('input')
      .clear();
    annotateButton().should('be.disabled');
    setInputValue('Minimal annealing length', '12', '.annotate-sequence-dialog');
    setInputValue('Mismatches allowed', '-1', '.annotate-sequence-dialog');
    annotateButton().should('be.disabled');
    setInputValue('Mismatches allowed', '1', '.annotate-sequence-dialog');
    annotateButton().should('not.be.disabled');
  });

  it('shows errors of the backend in the dialog', () => {
    // A repetitive sequence that a short primer binds in more places than allowed
    manuallyTypeSequence('AT'.repeat(300));
    addPrimer('repeat', 'ATATATATATATAT');
    openMapPrimersDialog();
    cy.get('.annotate-sequence-dialog button').contains('Annotate').click();
    cy.get('.annotate-sequence-dialog .MuiAlert-message', { timeout: 20000 }).contains('Too many binding sites found');
    cy.window().its('store').invoke('getState').its('cloning.sequences.0.file_content')
      .should('not.contain', 'primer_bind');
  });

  it('removes the binding sites, and keeps the other features', () => {
    addSource('UploadedFileSource', true);
    cy.get('li#source-1 form.submit-sequence-file input').last()
      .selectFile('apps/opencloning/public/examples/ase1.gb', { force: true });
    cy.get('li#sequence-1', { timeout: 20000 }).contains('CU329670');
    // The warning about the LOCUS line of the file covers the button to add a primer
    closeAlerts();
    // Binds at 1..20
    addPrimer('ase1_start', 'ATCATCAGACGTGTATTTCA');
    openMapPrimersDialog();
    cy.get('.annotate-sequence-dialog button').contains('Annotate').click();
    cy.get('.MuiAlert-message', { timeout: 20000 }).contains('Mapped 1 primer binding site');
    cy.window().its('store').invoke('getState').its('cloning.sequences.0.file_content')
      .should('contain', '/annotator="OpenCloning primer mapping"');

    cy.get('li#source-1 .primer-mapping-summary button').contains('Remove').click();
    cy.get('.MuiAlert-message').contains('Primer binding sites removed');
    cy.get('li#source-1 .primer-mapping-summary').should('not.exist');
    cy.window().its('store').invoke('getState').then((state) => {
      const { file_content: fileContent } = state.cloning.sequences[0];
      expect(fileContent).not.to.contain('primer_bind');
      expect(fileContent).not.to.contain('OpenCloning primer mapping');
      // The features of the file are still there
      expect(fileContent).to.match(/^ {5}CDS {13}/m);
      expect(fileContent.match(/^ {5}3'UTR/gm)).to.have.length(3);
      // The primer is not removed, only its binding site
      expect(state.cloning.primers.map((p) => p.name)).to.include('ase1_start');
    });
  });
});
