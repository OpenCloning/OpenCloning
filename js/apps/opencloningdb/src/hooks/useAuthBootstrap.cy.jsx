import React from 'react';
import { useSelector } from 'react-redux';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import {
  clearWorkspaceHeader,
  openCloningDBHttpClient,
  setWorkspaceHeader,
  endpoints,
} from '@opencloning/opencloningdb';
import store from '../store';
import { clearUser, setSessionError, setUser, setWorkspace } from '../store/authSlice';
import { LocalTokenAuthProvider } from '../auth/providers/localTokenAuth';
import useAuthBootstrap from './useAuthBootstrap';
import { LAST_WORKSPACE_ID_KEY } from '../utils/auth_utils';
import { baseUrl } from '@opencloning/opencloningdb';

const DB_URL = baseUrl;

const TEST_USER = {
  id: 1,
  display_name: 'Dummy user',
};

const TEST_WORKSPACE = {
  id: 7,
  name: 'Main Lab',
  role: 'owner',
};

const OTHER_WORKSPACE = {
  id: 12,
  name: 'Side Project',
  role: 'member',
};

function AuthBootstrapProbe() {
  useAuthBootstrap();

  const location = useLocation();
  const userName = useSelector((state) => state.auth.user?.display_name ?? '');
  const workspaceName = useSelector((state) => state.auth.workspace?.name ?? '');

  return (
    <div>
      <div data-cy="path">{location.pathname}</div>
      <div data-cy="user-name">{userName}</div>
      <div data-cy="workspace-name">{workspaceName}</div>
    </div>
  );
}

function LoginRouteProbe() {
  const location = useLocation();

  return (
    <div>
      <div data-cy="path">{location.pathname}</div>
      <div data-cy="login-page">login</div>
    </div>
  );
}

function mountHook() {
  cy.mount(
    <LocalTokenAuthProvider>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<AuthBootstrapProbe />} />
          <Route path="/login" element={<LoginRouteProbe />} />
        </Routes>
      </MemoryRouter>
    </LocalTokenAuthProvider>,
    { reduxStore: store },
  );
}

describe('useAuthBootstrap', () => {
  beforeEach(() => {
    localStorage.clear();
    clearWorkspaceHeader();
    store.dispatch(clearUser());
    store.dispatch(setWorkspace(null));
    store.dispatch(setSessionError(null));
  });

  it('bootstraps the session when a token is present', () => {
    localStorage.setItem('token', 'bootstrap-token');

    cy.intercept('GET', `${DB_URL}${endpoints.authMe}`, (req) => {
      expect(req.headers.authorization).to.equal('Bearer bootstrap-token');
      req.reply({ statusCode: 200, body: TEST_USER });
    }).as('authMe');

    cy.intercept('GET', `${DB_URL}${endpoints.workspaces}`, (req) => {
      expect(req.headers.authorization).to.equal('Bearer bootstrap-token');
      req.reply({ statusCode: 200, body: [TEST_WORKSPACE] });
    }).as('workspaces');

    mountHook();

    cy.wait('@authMe');
    cy.wait('@workspaces');
    cy.get('[data-cy="user-name"]').should('have.text', TEST_USER.display_name);
    cy.get('[data-cy="workspace-name"]').should('have.text', TEST_WORKSPACE.name);
    cy.get('[data-cy="path"]').should('have.text', '/');
    return cy.then(() => {
      expect(store.getState().auth.user).to.deep.equal(TEST_USER);
      expect(store.getState().auth.workspace).to.deep.equal(TEST_WORKSPACE);
      expect(openCloningDBHttpClient.defaults.headers.common['X-Workspace-Id']).to.equal(TEST_WORKSPACE.id);
    });
  });

  it('restores the remembered workspace when multiple workspaces are available', () => {
    localStorage.setItem('token', 'bootstrap-token');
    localStorage.setItem(LAST_WORKSPACE_ID_KEY, String(OTHER_WORKSPACE.id));

    cy.intercept('GET', `${DB_URL}${endpoints.authMe}`, (req) => {
      expect(req.headers.authorization).to.equal('Bearer bootstrap-token');
      req.reply({ statusCode: 200, body: TEST_USER });
    }).as('authMe');

    cy.intercept('GET', `${DB_URL}${endpoints.workspaces}`, (req) => {
      expect(req.headers.authorization).to.equal('Bearer bootstrap-token');
      req.reply({ statusCode: 200, body: [TEST_WORKSPACE, OTHER_WORKSPACE] });
    }).as('workspaces');

    mountHook();

    cy.wait('@authMe');
    cy.wait('@workspaces');
    cy.get('[data-cy="workspace-name"]').should('have.text', OTHER_WORKSPACE.name);
    return cy.then(() => {
      expect(store.getState().auth.workspace).to.deep.equal(OTHER_WORKSPACE);
      expect(openCloningDBHttpClient.defaults.headers.common['X-Workspace-Id']).to.equal(OTHER_WORKSPACE.id);
    });
  });

  it('falls back to the first workspace when the remembered id is stale', () => {
    localStorage.setItem('token', 'bootstrap-token');
    localStorage.setItem(LAST_WORKSPACE_ID_KEY, '999');

    cy.intercept('GET', `${DB_URL}${endpoints.authMe}`, (req) => {
      req.reply({ statusCode: 200, body: TEST_USER });
    }).as('authMe');

    cy.intercept('GET', `${DB_URL}${endpoints.workspaces}`, (req) => {
      req.reply({ statusCode: 200, body: [TEST_WORKSPACE, OTHER_WORKSPACE] });
    }).as('workspaces');

    mountHook();

    cy.wait('@authMe');
    cy.wait('@workspaces');
    cy.get('[data-cy="workspace-name"]').should('have.text', TEST_WORKSPACE.name);
    return cy.then(() => {
      expect(store.getState().auth.workspace).to.deep.equal(TEST_WORKSPACE);
      expect(openCloningDBHttpClient.defaults.headers.common['X-Workspace-Id']).to.equal(TEST_WORKSPACE.id);
    });
  });

  it('clears the token and redirects to login when bootstrap is unauthorized', () => {
    localStorage.setItem('token', 'expired-token');
    store.dispatch(setUser(TEST_USER));
    store.dispatch(setWorkspace(TEST_WORKSPACE));
    setWorkspaceHeader(TEST_WORKSPACE.id);

    cy.intercept('GET', `${DB_URL}${endpoints.authMe}`, (req) => {
      expect(req.headers.authorization).to.equal('Bearer expired-token');
      req.reply({ statusCode: 401, body: { detail: 'Unauthorized' } });
    }).as('authMe');

    mountHook();

    cy.wait('@authMe');
    cy.get('[data-cy="login-page"]').should('be.visible');
    cy.get('[data-cy="path"]').should('have.text', '/login');
    return cy.then(() => {
      expect(localStorage.getItem('token')).to.equal(null);
      expect(store.getState().auth.user).to.equal(null);
      expect(store.getState().auth.workspace).to.equal(null);
      expect(openCloningDBHttpClient.defaults.headers.common['X-Workspace-Id']).to.equal(undefined);
    });
  });

  it('stores a session error instead of hanging when bootstrap fails with a non-401 error', () => {
    localStorage.setItem('token', 'bootstrap-token');

    cy.intercept('GET', `${DB_URL}${endpoints.authMe}`, {
      statusCode: 500,
      body: { detail: 'Database unavailable' },
    }).as('authMe');

    mountHook();

    cy.wait('@authMe');
    cy.get('[data-cy="path"]').should('have.text', '/');
    cy.wrap(store).invoke('getState').its('auth.sessionError')
      .should('deep.equal', { message: 'Internal server error', retryable: true });
  });

  it('shows the reason when the database is not at the migration the backend needs', () => {
    localStorage.setItem('token', 'bootstrap-token');
    // The detail is written by the backend (check_schema_is_current)
    const detail = 'The database schema (revision abc) is older than this version of OpenCloningDB, '
      + 'which needs revision def. An administrator must run "opencloning-cli db migrate".';

    cy.intercept('GET', `${DB_URL}${endpoints.authMe}`, { statusCode: 503, body: { detail } }).as('authMe');

    mountHook();

    cy.wait('@authMe');
    cy.wrap(store).invoke('getState').its('auth.sessionError')
      .should('deep.equal', { message: detail, retryable: true });
  });

  it('switches to the new session when another tab signs in as another user', () => {
    localStorage.setItem('token', 'first-token');
    const otherUser = { id: 2, display_name: 'Other user' };
    cy.intercept('GET', `${DB_URL}${endpoints.authMe}`, (req) => {
      req.reply({ body: req.headers.authorization === 'Bearer first-token' ? TEST_USER : otherUser });
    });
    cy.intercept('GET', `${DB_URL}${endpoints.workspaces}`, (req) => {
      req.reply({ body: [req.headers.authorization === 'Bearer first-token' ? TEST_WORKSPACE : OTHER_WORKSPACE] });
    });

    mountHook();
    cy.get('[data-cy="workspace-name"]').should('have.text', TEST_WORKSPACE.name);

    // The browser only sends storage events to the other tabs, so simulate the one from another tab
    cy.then(() => {
      localStorage.setItem('token', 'second-token');
      window.dispatchEvent(new StorageEvent('storage', { key: 'token' }));
    });
    cy.get('[data-cy="user-name"]').should('have.text', otherUser.display_name);
    cy.get('[data-cy="workspace-name"]').should('have.text', OTHER_WORKSPACE.name);
    cy.then(() => {
      expect(openCloningDBHttpClient.defaults.headers.common['X-Workspace-Id']).to.equal(OTHER_WORKSPACE.id);
    });
  });

  it('stores a session error when the user has no workspaces', () => {
    localStorage.setItem('token', 'bootstrap-token');

    cy.intercept('GET', `${DB_URL}${endpoints.authMe}`, { statusCode: 200, body: TEST_USER }).as('authMe');
    cy.intercept('GET', `${DB_URL}${endpoints.workspaces}`, { statusCode: 200, body: [] }).as('workspaces');

    mountHook();

    cy.wait('@workspaces');
    cy.wrap(store).invoke('getState').its('auth.sessionError').its('retryable').should('equal', false);
    return cy.then(() => {
      expect(store.getState().auth.workspace).to.equal(null);
    });
  });
});
