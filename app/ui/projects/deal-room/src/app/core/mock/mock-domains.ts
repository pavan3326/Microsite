import type { MockDomain } from '@wc/api/lib/mock/mock-engine';

/**
 * The deal room's mock domains (`environment.mockDomains`): the session and reference data. The room's own API comes
 * with its first built screen; guests never call the bid API.
 */
export const DR_MOCK_DOMAINS: readonly MockDomain[] = [
  { name: 'session', prefixes: ['/session'] },
  { name: 'reference-data', prefixes: ['/reference-data', '/ui-text'] },
];

export const DR_MOCK_ALIASES: Readonly<Record<string, readonly string[]>> = {};
