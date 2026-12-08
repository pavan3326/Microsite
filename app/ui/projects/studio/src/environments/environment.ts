import { WcEnvironment } from '@wc/core';

/**
 * Production: the real gateway, never the in-browser mock. Set `apiBaseUrl` to the Deal Studio gateway; no feature code
 * changes. With the mock off, `core/auth/auth.ts` binds the `ArxAuthProvider` stub (sign-in fails with "ARX single
 * sign-on is not wired yet", no token is sent) until ARX replaces it.
 */
export const environment: WcEnvironment = {
  production: true,
  useMockApi: false,
  /** PLACEHOLDER: the Deal Studio gateway origin. */
  apiBaseUrl: 'https://gateway.dealstudio.example',
};
