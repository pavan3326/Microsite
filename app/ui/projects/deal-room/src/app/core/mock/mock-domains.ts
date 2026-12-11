import type { MockDomain } from '@wc/api/lib/mock/mock-engine';

/**
 * The deal room's mock domains (`environment.mockDomains`): the session, reference data and the room itself
 * (`contracts/deal-room.yaml`, stand-in `domains/room/room.mock.ts`). Guests never call the bid API.
 */
export const DR_MOCK_DOMAINS: readonly MockDomain[] = [
  { name: 'session', prefixes: ['/session'] },
  { name: 'reference-data', prefixes: ['/reference-data', '/ui-text'] },
  { name: 'room', prefixes: ['/rooms', '/guest-session'] },
];

export const DR_MOCK_ALIASES: Readonly<Record<string, readonly string[]>> = {};
