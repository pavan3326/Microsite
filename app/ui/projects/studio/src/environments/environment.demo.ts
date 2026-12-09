import { WcEnvironment } from '@wc/core';

/**
 * Demo: an optimised production build that keeps the in-browser mock and the demo sign-in, so the workspace can be
 * hosted on any static web server before the backend and ARX exist (the PMS UI pattern, 28 Oct 2026).
 *
 *   npm run build:ins:demo        (to dist/studio-demo/browser; image: deploy/demo/Dockerfile)
 *
 * Everything is answered in the browser from seeded, illustrative data; nothing leaves the page and nothing persists
 * beyond the tab. `production: true` also turns off the mock's forced-error switch. Never point this build at a real
 * gateway: with the mock on, `core/auth/auth.ts` binds the demo sign-in, whose token is unsigned.
 */
export const environment: WcEnvironment = {
  production: true,
  useMockApi: true,
  apiBaseUrl: '',
  mockLatencyMs: [150, 400],
  mockDomains: ['session', 'reference-data', 'bids', 'meetings', 'rooms'],
};
