import { WcEnvironment } from '@wc/core';

/**
 * Integration: the same build against a REAL gateway — the in-browser mock is off.
 *
 *   npx ng serve studio -c integration
 *   npx ng build studio -c integration      (to dist/studio-integration)
 *
 * Replace both placeholders before use. The access token comes from `WC_AUTH_TOKEN_PROVIDER` (@wc/core).
 */
export const environment: WcEnvironment = {
  production: false,
  useMockApi: false,
  /** PLACEHOLDER: the gateway origin. Empty string = same origin (behind a proxy). */
  apiBaseUrl: 'https://gateway.integration.example',
  /** PLACEHOLDER: where "Sign in again" goes after a 401. */
  signInUrl: 'https://login.integration.example/signin',
};
