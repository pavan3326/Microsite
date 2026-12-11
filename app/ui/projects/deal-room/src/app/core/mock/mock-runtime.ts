import type { MockRuntime } from '@wc/api/lib/mock/mock-engine';
import { noContent, ok, problem, validation } from '@wc/api/lib/mock/mock-helpers';
import { MockHandler, MockRequest } from '@wc/api/lib/mock/mock-types';
import { referenceDataMockHandlersFor } from '@wc/api/lib/domains/reference-data/reference-data.mock';
import { GENERATED_REFERENCE_LISTS } from '@wc/api/lib/domains/reference-data/reference-data.seed.generated';
import { roomGuestOfToken, roomMockHandlersFor } from '@wc/api/lib/domains/room/room.mock';
import type { MockStore } from '@wc/api/lib/mock/mock-store';
import { DR_SCREENS } from '../../policy/policy.generated';
import { decodeDemoToken } from '../auth/demo-token';
import { GUEST_ROLES } from '../guest-copy';
import { APP_MARKET } from '../market';
import { DEFAULT_DR_GUEST, DEMO_USER_KEYS, DR_GUESTS, demoSession, drGuest } from './session.seed';

const API = APP_MARKET.apiBasePath;

function userOf(req: MockRequest): { userId: string; activeRole: string | null } {
  const claims = decodeDemoToken(req.headers.get('Authorization'));
  if (claims && DR_GUESTS.some((g) => g.id === claims.userId)) return claims;
  const key = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('demoUser');
  return { userId: (key && DEMO_USER_KEYS[key.toLowerCase()]) || DEFAULT_DR_GUEST, activeRole: null };
}

/** The room stand-in's view of the guest and the screen policy: the guest from the demo token, modes from the scope pack. */
const ROOM_ACCESS = {
  caller: (req: MockRequest) => {
    // As the session handler resolves the guest: the demo token, else `?demoUser=` (the session answers the same person).
    const g = drGuest(userOf(req).userId);
    return { name: g.name, persona: g.persona, roleTitle: GUEST_ROLES[g.persona]?.title ?? g.jobTitle, roomId: g.roomId };
  },
  screenMode: (screenId: string, persona: string) => DR_SCREENS.find((s) => s.screenId === screenId)?.personas[persona]?.mode ?? null,
  screens: (persona: string) => DR_SCREENS.filter((s) => persona in s.personas).map((s) => ({ screenId: s.screenId, mode: s.personas[persona].mode })),
};

/**
 * The house session for a guest who opened the room by link (a token the room stand-in issued): their seat, as a demo
 * guest of the same role and name would read it, or the seat's own name for a guest the demo directory does not know.
 */
function sessionOf(req: MockRequest, store: MockStore) {
  const auth = req.headers.get('Authorization');
  const seat = roomGuestOfToken(store, auth);
  if (!seat) {
    // A room token that no longer resolves (signed out, removed, reissued) is refused, as the service does; it never
    // falls back to the default demo guest.
    if (auth?.replace(/^Bearer\s+/i, '').startsWith('room.')) return null;
    return demoSession(userOf(req).userId);
  }
  const known = DR_GUESTS.find((g) => g.name === seat.name && g.persona === seat.persona);
  if (known) return demoSession(known.id);
  // A guest the demo directory does not know: the seat's own name and its role's title, the role's pages.
  const base = demoSession(DR_GUESTS.find((g) => g.persona === seat.persona)?.id);
  const parts = seat.name.split(' ');
  const title = GUEST_ROLES[seat.persona]?.title ?? base.user.jobTitle;
  return {
    ...base,
    user: { ...base.user, id: `guest:${seat.id}`, name: seat.name, firstName: parts[0], initials: parts.map((w) => w[0]).join('').slice(0, 2), jobTitle: title },
    roles: [title],
    activeRole: title,
  };
}

/**
 * The deal room's in-browser mock: the session (3 operations), reference data with UI-text overrides (5) and the room
 * (`contracts/deal-room.yaml`: the ten room operations and the guest sign-in).
 */
export const APP_MOCK_HANDLERS: readonly MockHandler[] = [
  {
    method: 'GET',
    path: `${API}/session`,
    operationId: 'getSession',
    handle: (req, ctx) => {
      const s = sessionOf(req, ctx.store);
      return s ? ok(s) : problem(401, 'Unauthorized', 'Your session has ended. Open the room again from your latest email.', [{ field: '', code: 'AUTH-INVALID', message: 'Your session has ended. Open the room again from your latest email.' }]); // i18n-ok: server-composed text
    },
  },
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
  ...roomMockHandlersFor(API, ROOM_ACCESS, () => new Date('2027-01-11T09:00:00Z')),
];

export const APP_MOCK_RUNTIME: MockRuntime = {
  handlers: APP_MOCK_HANDLERS,
  resolveSession: () => {
    throw new Error('Deal room handlers resolve the signed-in guest from the demo token.');
  },
  now: () => new Date('2027-01-11T09:00:00Z'),
};
