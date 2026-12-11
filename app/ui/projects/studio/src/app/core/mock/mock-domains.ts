import type { MockDomain } from '@wc/api/lib/mock/mock-engine';

/**
 * The in-browser mock's domains, for the per-domain switch (`environment.mockDomains`; house wave 8b). Each area can
 * move to the real backend on its own: leave it out of `mockDomains` and its calls go to `apiBaseUrl` while every
 * other area stays mocked. Prefixes are relative to the API base path (`/api/ds/v1`) and follow the contracts:
 * `session.yaml`, `reference-data.yaml`, `deal-studio.yaml`.
 */
export const DS_MOCK_DOMAINS: readonly MockDomain[] = [
  { name: 'session', prefixes: ['/session'] },
  { name: 'reference-data', prefixes: ['/reference-data', '/ui-text'] },
  // Bid set-up's options and people (`bid-setup.yaml`) follow the bids switch, as its bid calls do.
  { name: 'bids', prefixes: ['/bids', '/bid-setup'] },
  // Meetings, minutes and actions (slice 1a). A deal's meetings, actions and decisions sit under /bids/{ref}/, so they
  // follow the bids switch; these two prefixes carry the rest.
  // Configuration lists (`GET /lists/{code}`) follow the meetings switch: the stand-in serves the meeting lists only.
  { name: 'meetings', prefixes: ['/meetings', '/actions', '/lists'] },
  // The seller's side of the deal room (`deal-room.yaml`, /deal-rooms): buying-team access, questions, our plan steps.
  { name: 'rooms', prefixes: ['/deal-rooms'] },
  // The knowledge library (`library.yaml`): answers, promotion of bid answers, proof.
  { name: 'library', prefixes: ['/library'] },
  // The admin area (`admin.yaml`): people and access, lists, product lines, owner groups.
  { name: 'admin', prefixes: ['/admin'] },
];

/** No aliases yet; one name may later switch on several area domains together. */
export const DS_MOCK_ALIASES: Readonly<Record<string, readonly string[]>> = {};
