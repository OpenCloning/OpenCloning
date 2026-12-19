export function addSource(sourceType, isFirst = false, index = 0) {
  if (!isFirst) {
    cy.get('svg[data-testid="AddCircleIcon"]').eq(index).click();
  }
  cy.get('#tab-panel-0 .select-source h2.empty-source-title').siblings('div').children('.MuiInputBase-root')
    .click();
  cy.get(`li[data-value="${sourceType}"]`).click();
}

export function addLane() {
  cy.get('svg[data-testid="AddCircleIcon"]').last().click();
}

export function clearPrimers() {
  // click on [data-testid="DeleteIcon"] until there are no more
  cy.get('button.MuiTab-root').contains('Primers').click();
  cy.get('.primer-table-container [data-testid="DeleteIcon"]').each((el) => {
    cy.get('.primer-table-container [data-testid="DeleteIcon"]').first().click();
  });
  cy.get('button.MuiTab-root').contains('Cloning').click();
}

export function addPrimer(name, seq) {
  cy.get('button.MuiTab-root').contains('Primers').click();
  cy.get('.primer-form-container').contains('Add Primer').click();
  cy.get('form.primer-row input#name').type(name, { delay: 0 });
  cy.get('form.primer-row input#sequence').type(seq, { delay: 0 });
  cy.get('form.primer-row [data-testid="CheckCircleIcon"]').click();
  cy.get('button.MuiTab-root').contains('Cloning').click();
}

export function clickMultiSelectOption(label, option, parentSelector = 'div.App', containsSettings = {}) {
  cy.get(parentSelector).contains(label).siblings('div').first()
    .click();
  cy.get('div[role="presentation"]').contains(option, containsSettings).click();
  // Click outside
  cy.get('body').click(0, 0);
}

export function selectOptionShould(label, option, shouldWhat = 'exist', parentSelector = 'div.App') {
  cy.get(parentSelector).contains(label).siblings('div').first()
    .click();
  cy.get('div[role="presentation"]').contains(option).should(shouldWhat);
  // Click outside
  cy.get('body').click(0, 0);
}

export function setInputValue(label, value, parentSelector = 'body') {
  cy.get(parentSelector).contains(label).siblings('div').first()
    .children('input')
    .clear('');
  cy.get(parentSelector).contains(label).siblings('div').first()
    .children('input')
    .type(value, { delay: 0 });
}

export function setAutocompleteValue(label, value, parentSelector = 'body') {
  setInputValue(label, value, parentSelector);
  // We use the regex so that its the exact match
  cy.get('div[role="presentation"]').contains(new RegExp(`^${value}$`)).click();
}

export function clearAutocompleteValue(label, parentSelector = 'body') {
  cy.get(parentSelector).contains(label).siblings('div').click();
  cy.get(parentSelector).contains(label).siblings('div').find('button.MuiAutocomplete-clearIndicator')
    .first()
    .click();
}

export function clearInputValue(label, parentSelector = 'body') {
  cy.get(parentSelector).contains(label).siblings('div').first()
    .children('input')
    .clear('');
}

export function checkInputValue(label, value, parentSelector = 'body') {
  cy.get(parentSelector).contains(label).siblings('div').first()
    .children('input')
    .should('have.value', value);
}

export function clickSequenceOutputArrow(parentSelector, isRight = true) {
  cy.get(`${parentSelector} .multiple-output-selector [data-testid="${isRight ? 'ArrowForwardIcon' : 'ArrowBackIcon'}"]`).click();
}

export function loadHistory(filePath) {
  cy.intercept('POST', '**/validate').as('validateHistory');
  cy.get('.MuiToolbar-root .MuiButtonBase-root').contains('File').siblings('input').selectFile(filePath, { force: true });
  cy.wait('@validateHistory');
}

export function deleteSourceById(id) {
  cy.get(`#source-${id} [data-testid="DeleteIcon"]`).first().click();
  // If a dialog opens, click the delete button
  cy.get('body').then(($body) => {
    if ($body.find('.verify-delete-dialog').length > 0) {
      cy.get('.verify-delete-dialog .MuiButtonBase-root').contains('Delete').click();
    }
  });
}

export function deleteSourceByContent(content) {
  cy.get('.open-cloning').contains(content).closest('div.select-source').find('[data-testid="DeleteIcon"]')
    .click();
  // If a dialog opens, click the delete button
  // Check if the dialog exists before attempting to interact with it
  cy.get('body').then(($body) => {
    if ($body.find('.verify-delete-dialog').length > 0) {
      cy.get('.verify-delete-dialog .MuiButtonBase-root').contains('Delete').click();
    }
  });
}

export function manuallyTypeSequence(seq, circular = false, overhangs = []) {
  cy.get('#tab-panel-0 .select-source h2').last().closest('.source-node').invoke('attr', 'id')
    .then((sourceId) => {
      cy.get('#tab-panel-0 .select-source h2.empty-source-title').last().siblings('div')
        .children('.MuiInputBase-root')
        .click();
      cy.get('li[data-value="ManuallyTypedSource"]').click();
      cy.get('#tab-panel-0 #sequence').clear('');
      cy.get('#tab-panel-0 #sequence').type(seq, { delay: 0 });
      if (circular) {
        cy.get('#tab-panel-0 span').contains('Circular DNA').click();
      }
      if (overhangs.length > 0) {
        const [left, right] = overhangs;
        setInputValue('Overhang crick 3\'', `${left}`, '#tab-panel-0');
        setInputValue('Overhang watson 3\'', `${right}`, '#tab-panel-0');
      }
      cy.get('.select-source > form > .MuiButtonBase-root').click();

      cy.get(`.sequence-node #${sourceId}`, { timeout: 20000 }).should('exist');
    });
}

export function waitForEnzymes(parentSelector = 'body') {
  cy.get(`${parentSelector} .enzyme-multi-select`, { timeout: 20000 }).should('exist');
}

/**
 * Loads an example from the Examples menu. If there are sequences already, the app asks whether to replace them or
 * add to them: pass replaceExisting to replace them (the default choice).
 */
export function loadExample(name, { replaceExisting = false } = {}) {
  cy.intercept('POST', '**/validate').as('validateHistory');
  cy.get('.MuiToolbar-root button.MuiButtonBase-root').contains('Examples').click();
  cy.get('.load-example-dialog .load-example-item').contains(name).click();
  cy.wait('@validateHistory');
  if (replaceExisting) {
    cy.get('.history-loaded-dialog').contains('Replace existing').click();
    cy.get('.history-loaded-dialog button').contains('Select').click();
  }
}

export function changeTab(tabName) {
  cy.get('button.MuiTab-root').contains(tabName).click();
}

export function closeAlerts() {
  cy.get('div#global-error-message-wrapper .MuiAlert-root button').each((el) => {
    cy.get('div#global-error-message-wrapper .MuiAlert-root button').first().click();
  });
}

// Guided tours (see the guided-tours skill)

/** Starts a tour from the list that the tab on the left edge of the page opens (see ToursSideTab) */
export function startTour(title) {
  cy.get('.tours-side-tab').click();
  cy.get('.tours-dialog-item').contains(title).click();
}

function overlaps(a, b) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/** Checks the title of the tour step, and that its popover does not cover the highlighted element */
export function checkTourStep(title) {
  // Some steps wait for a backend request (an import from a repository, pLannotate)
  cy.get('.driver-popover-title', { timeout: 30000 }).should('have.text', title);
  cy.get('.driver-popover').should(($popover) => {
    const highlighted = Cypress.$('.driver-active-element')[0];
    // Steps without an element highlight a dummy one, under the popover
    if (highlighted && highlighted.id !== 'driver-dummy-element') {
      expect(overlaps($popover[0].getBoundingClientRect(), highlighted.getBoundingClientRect()), `popover of "${title}" covers the highlighted element`).to.equal(false);
    }
  });
}

/** Clicks the Next button of the tour step */
export function clickTourNext() {
  cy.get('.driver-popover-next-btn').click();
}

/**
 * Clicks an icon that opens a dialog. Cypress's mouse stays on the icon, so its tooltip would stay open,
 * above the dialog: mouseout (React's onMouseLeave) closes it (forced, since the dialog covers the icon)
 */
export function clickIconWithTooltip(selector) {
  cy.get(selector).click();
  cy.get(selector).trigger('mouseout', { force: true });
}
