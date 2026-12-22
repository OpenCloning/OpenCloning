import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { baseUrl, endpoints } from '@opencloning/opencloningdb';
import { LocalTokenAuthProvider } from './localTokenAuth';
import { GuestLoginPage } from './guestOidc';

function mountGuestLogin(initialEntry = '/login') {
  cy.mount(
    <LocalTokenAuthProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/login" element={<GuestLoginPage />} />
          <Route path="/sequences" element={<div data-cy="sequences-page">sequences</div>} />
        </Routes>
      </MemoryRouter>
    </LocalTokenAuthProvider>,
  );
}

describe('<GuestLoginPage />', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('signs in as a new guest and goes to the sequences', () => {
    cy.intercept('POST', `${baseUrl}${endpoints.authGuest}`, { statusCode: 200, body: { token: 'guest-token' } }).as('guest');
    mountGuestLogin();
    cy.wait('@guest');
    cy.get('[data-cy="sequences-page"]').should('exist');
    cy.window().then(() => {
      expect(localStorage.getItem('token')).to.equal('guest-token');
    });
  });

  it('goes to the sequences, not to the page of another guest that the link was for', () => {
    cy.intercept('POST', `${baseUrl}${endpoints.authGuest}`, { statusCode: 200, body: { token: 'guest-token' } });
    mountGuestLogin({ pathname: '/login', state: { from: { pathname: '/sequences/57' } } });
    cy.get('[data-cy="sequences-page"]').should('exist');
  });

  it('keeps the current guest if there is one', () => {
    localStorage.setItem('token', 'current-token');
    cy.intercept('POST', `${baseUrl}${endpoints.authGuest}`, cy.spy().as('guest'));
    mountGuestLogin();
    cy.get('[data-cy="sequences-page"]').should('exist');
    cy.get('@guest').should('not.have.been.called');
    cy.window().then(() => {
      expect(localStorage.getItem('token')).to.equal('current-token');
    });
  });

  it('shows the error and retries', () => {
    let calls = 0;
    cy.intercept('POST', `${baseUrl}${endpoints.authGuest}`, (req) => {
      calls += 1;
      if (calls === 1) {
        req.reply({ statusCode: 404, body: { detail: 'Not Found' } });
      } else {
        req.reply({ statusCode: 200, body: { token: 'guest-token' } });
      }
    }).as('guest');
    mountGuestLogin();
    cy.contains('Could not start a guest session: Not Found').should('be.visible');
    cy.contains('button', 'Retry').click();
    cy.get('[data-cy="sequences-page"]').should('exist');
  });
});
