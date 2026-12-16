// ***********************************************************
// This example support/e2e.js is processed and
// loaded automatically before your test files.
//
// This is a great place to put global configuration and
// behavior that modifies Cypress.
//
// You can change the location of this file or turn off
// automatically serving support files with the
// 'supportFile' configuration option.
//
// You can read more here:
// https://on.cypress.io/configuration
// ***********************************************************

// Import commands.js using ES2015 syntax:
import { addClerkCommands } from '@clerk/testing/cypress';
import './commands';
import '@cypress/code-coverage/support';
import './opencloningdb-commands';
import './common-tests';

addClerkCommands({ Cypress, cy });

// The hint that invites first-time users to take a guided tour (see ToursSideTab) would show in every test,
// over the page: tests that check it expose `showToursHint`
Cypress.on('window:before:load', (win) => {
  if (!Cypress.expose('showToursHint')) {
    win.localStorage.setItem('opencloning-tours-hint-dismissed', 'true');
  }
});

// Alternatively you can use CommonJS syntax:
// require('./commands')
