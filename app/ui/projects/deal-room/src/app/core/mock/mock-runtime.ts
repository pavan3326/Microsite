import type { MockRuntime } from '@wc/api/lib/mock/mock-engine';
import { noContent, ok, validation } from '@wc/api/lib/mock/mock-helpers';
import { MockHandler, MockRequest } from '@wc/api/lib/mock/mock-types';
import { referenceDataMockHandlersFor } from '@wc/api/lib/domains/reference-data/reference-data.mock';
import { GENERATED_REFERENCE_LISTS } from '@wc/api/lib/domains/reference-data/reference-data.seed.generated';
import { decodeDemoToken } from '../auth/demo-token';
import { APP_MARKET } from '../market';
import { DEFAULT_DR_GUEST, DEMO_USER_KEYS, DR_GUESTS, demoSession } from './session.seed';

const API = APP_MARKET.apiBasePath;

function userOf(req: MockRequest): { userId: string; activeRole: string | null } {
  const claims = decodeDemoToken(req.headers.get('Authorization'));
  if (claims && DR_GUESTS.some((g) => g.id === claims.userId)) return claims;
  const key = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('demoUser');
  return { userId: (key && DEMO_USER_KEYS[key.toLowerCase()]) || DEFAULT_DR_GUEST, activeRole: null };
}

/** The deal room's in-browser mock: the session (3 operations) and reference data with UI-text overrides (5). */
export const APP_MOCK_HANDLERS: readonly MockHandler[] = [
  { method: 'GET', path: `${API}/session`, operationId: 'getSession', handle: (req) => ok(demoSession(userOf(req).userId)) },
  { method: 'POST', path: `${API}/session/actions/sign-out`, operationId: 'signOut', handle: () => noContent() },
  {
    method: 'POST',
    path: `${API}/session/actions/switch-role`,
    operationId: 'switchSessionRole',
    handle: (req) => {
      const role = (req.body as { role?: unknown } | null)?.role;
      const now = demoSession(userOf(req).userId);
      if (typeof role !== 'string' || !now.roles.includes(role)) {
        return validation([{ field: 'role', code: 'VAL-RANGE', message: 'This role is not one of yours.' }]); // i18n-ok: server-composed text
      }
      return ok(now);
    },
  },
  ...referenceDataMockHandlersFor(GENERATED_REFERENCE_LISTS, API),
];

export const APP_MOCK_RUNTIME: MockRuntime = {
  handlers: APP_MOCK_HANDLERS,
  resolveSession: () => {
    throw new Error('Deal room handlers resolve the signed-in guest from the demo token.');
  },
  now: () => new Date('2027-01-11T09:00:00Z'),
};
