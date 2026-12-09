import { WcEnvironment } from '@wc/core';

/**
 * Development: the in-process mock backend answers the API (Engineering Guide section 6).
 *
 * The per-domain switch (PMS UI wave 8b): `mockDomains` names the areas the mock answers; an area left out goes to
 * `apiBaseUrl` (set it to the gateway, or keep '' behind a dev-server proxy). Domains: `core/mock/mock-domains.ts`.
 * Omit `mockDomains` (or keep the full list below) to mock everything.
 */
export const environment: WcEnvironment = {
  production: false,
  useMockApi: true,
  apiBaseUrl: '',
  mockLatencyMs: [150, 400],
  mockDomains: ['session', 'reference-data', 'bids', 'meetings', 'rooms'],
};
