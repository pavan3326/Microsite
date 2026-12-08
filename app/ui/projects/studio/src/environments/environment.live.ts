import type { DsEnvironment } from './ds-environment';

/**
 * Live: the same development build, talking to the real Studio service (app/api, port 8420) through the dev-server
 * proxy (`proxy.live.json`).
 *
 *   npm run start:studio:live      (ng serve studio -c live; start the service first, see app/api/README.md)
 *
 * Sign-in goes to the service's demo sign-in by login, and every bid, meeting and action call goes to the service.
 * Reference lists and UI text stay in the browser, because the service has no such endpoints yet.
 */
export const environment: DsEnvironment = {
  production: false,
  useMockApi: true,
  liveService: true,
  apiBaseUrl: '',
  mockLatencyMs: [0, 0],
  mockDomains: ['reference-data'],
};
