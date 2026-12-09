import type { DrEnvironment } from './dr-environment';

/**
 * Live: the development build, talking to the real Room API (app/api) through the dev-server proxy
 * (`proxy.live.json`).
 *
 *   npm run start:room:live      (ng serve deal-room -c live; start the service first, see app/api/README.md)
 *
 * A demo guest signs in by login through the service's guest demo sign-in; a personal link (`/invite?token=`) opens the
 * room as that guest. The guest session and every room call go to the service. Reference lists and UI text stay in the
 * browser, because the service has no such endpoints yet.
 */
export const environment: DrEnvironment = {
  production: false,
  useMockApi: true,
  liveService: true,
  apiBaseUrl: '',
  mockLatencyMs: [0, 0],
  mockDomains: ['reference-data'],
};
