import {
  ClerkLoginPage,
  ClerkOidcAuthProvider,
  ClerkSignUpPage,
} from './providers/clerkOidc';
import { TestLoginPage, TestSignUpPage } from './providers/testOidc';
import { GuestLoginPage } from './providers/guestOidc';
import { LocalTokenAuthProvider } from './providers/localTokenAuth';

const providers = {
  clerk: {
    AuthProvider: ClerkOidcAuthProvider,
    LoginPage: ClerkLoginPage,
    SignUpPage: ClerkSignUpPage,
  },
  test: {
    AuthProvider: LocalTokenAuthProvider,
    LoginPage: TestLoginPage,
    SignUpPage: TestSignUpPage,
  },
  // Public demo instances, needs GUEST_TOKEN_SECRET in the backend
  guest: {
    AuthProvider: LocalTokenAuthProvider,
    LoginPage: GuestLoginPage,
  },
};

export function getOidcProviderId() {
  const id = import.meta.env.VITE_OIDC_PROVIDER || 'clerk';
  if (!providers[id]) {
    throw new Error(`Unknown OIDC provider: ${id}`);
  }
  return id;
}

export function getOidcProvider() {
  return providers[getOidcProviderId()];
}
