import type { MockRuntime } from '@wc/api/lib/mock/mock-engine';
import { noContent, ok, validation } from '@wc/api/lib/mock/mock-helpers';
import { MockHandler, MockRequest } from '@wc/api/lib/mock/mock-types';
import { bidMockHandlersFor } from '@wc/api/lib/domains/bid/bid.mock';
import { BID_DEMO } from '@wc/api/lib/domains/bid/bid.seed';
import { meetingMockHandlersFor } from '@wc/api/lib/domains/meeting/meeting.mock';
import { MEETING_SEED } from '@wc/api/lib/domains/meeting/meeting.seed.generated';
import { referenceDataMockHandlersFor } from '@wc/api/lib/domains/reference-data/reference-data.mock';
import { GENERATED_REFERENCE_LISTS } from '@wc/api/lib/domains/reference-data/reference-data.seed.generated';
import { DS_BID_01_POLICY } from '../../policy/DS-BID-01.policy';
import { DS_BID_04_POLICY } from '../../policy/DS-BID-04.policy';
import { DS_MTG_01_POLICY } from '../../policy/DS-MTG-01.policy';
import { DS_MTG_02_POLICY } from '../../policy/DS-MTG-02.policy';
import { DS_MTG_03_POLICY } from '../../policy/DS-MTG-03.policy';
import { DS_SCREENS } from '../../policy/policy.generated';
import { demoPersonById } from '../auth/demo-directory';
import { decodeDemoToken } from '../auth/demo-token';
import { APP_MARKET } from '../market';
import { DEFAULT_DS_USER, DEMO_USER_KEYS, DS_USERS, demoSession, dsUser } from './session.seed';

const API = APP_MARKET.apiBasePath;

/**
 * The signed-in person as a gateway would read them: from the bearer token (the demo provider sends one on every
 * call). Without one (a spec that boots without signing in) `?demoUser=` on the page address, else the default person.
 */
function userOf(req: MockRequest): { userId: string; activeRole: string | null } {
  const claims = decodeDemoToken(req.headers.get('Authorization'));
  if (claims && DS_USERS.some((u) => u.id === claims.userId)) return claims;
  const key = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('demoUser');
  return { userId: (key && DEMO_USER_KEYS[key.toLowerCase()]) || DEFAULT_DS_USER, activeRole: null };
}

/** The signed-in person as the bid and meeting stand-ins see them: login, name and every role they hold. */
function callerOf(req: MockRequest) {
  const u = dsUser(userOf(req).userId);
  const login = demoPersonById(u.id)?.username;
  return login ? { login, name: u.name, roles: [...new Set(u.grants.map((g) => g.persona))] } : null;
}

/** Every role a demo person holds, by login (the service reads the same from its role grants). */
function rolesOfLogin(login: string): string[] {
  const u = DS_USERS.find((x) => demoPersonById(x.id)?.username === login);
  return u ? [...new Set(u.grants.map((g) => g.persona))] : [];
}

/**
 * The in-browser mock for Deal Studio: the session (`contracts/session.yaml`, 3 operations), reference data and UI-text
 * overrides (`contracts/reference-data.yaml`, 5 operations) and the bid domain (`contracts/deal-studio.yaml`, 9
 * operations) and meetings (`contracts/meetings.yaml`, 12 operations): 29 in all (`python tools/check_contracts.py` counts them).
 *
 * The bid stand-in mirrors the service (app/api): it resolves the caller to a login and every role they hold, checks
 * the screen policy and the field policy the way the service does, and answers with the service's shapes and codes.
 */
export const APP_MOCK_HANDLERS: readonly MockHandler[] = [
  {
    method: 'GET',
    path: `${API}/session`,
    operationId: 'getSession',
    handle: (req) => {
      const me = userOf(req);
      return ok(demoSession(me.userId, me.activeRole));
    },
  },
  { method: 'POST', path: `${API}/session/actions/sign-out`, operationId: 'signOut', handle: () => noContent() },
  {
    method: 'POST',
    path: `${API}/session/actions/switch-role`,
    operationId: 'switchSessionRole',
    handle: (req) => {
      const me = userOf(req);
      const role = (req.body as { role?: unknown } | null)?.role;
      const now = demoSession(me.userId, me.activeRole);
      if (typeof role !== 'string' || !now.roles.includes(role)) {
        return validation([{ field: 'role', code: 'VAL-RANGE', message: 'This role is not one of yours.' }]); // i18n-ok: server-composed text
      }
      return ok(demoSession(me.userId, role));
    },
  },
  ...referenceDataMockHandlersFor(GENERATED_REFERENCE_LISTS, API),
  ...bidMockHandlersFor(API, {
    caller: callerOf,
    screenAllowed: (screenIds, roles) => DS_SCREENS.some((s) => screenIds.includes(s.screenId) && roles.some((r) => r in s.personas)),
    linePolicy: DS_BID_04_POLICY,
    bidPolicy: DS_BID_01_POLICY,
    rolesOf: rolesOfLogin,
  }),
  ...meetingMockHandlersFor(
    API,
    MEETING_SEED,
    {
      caller: callerOf,
      screenModes: (screenId, roles) => {
        const s = DS_SCREENS.find((x) => x.screenId === screenId);
        return s ? roles.map((r) => s.personas[r]?.mode).filter((m): m is NonNullable<typeof m> => !!m) : [];
      },
      policies: { 'DS-MTG-01': DS_MTG_01_POLICY, 'DS-MTG-02': DS_MTG_02_POLICY, 'DS-MTG-03': DS_MTG_03_POLICY },
      bid: { ref: BID_DEMO.bid.ref, team: BID_DEMO.bid.team },
    },
    () => new Date(BID_DEMO.now),
  ),
];

export const APP_MOCK_RUNTIME: MockRuntime = {
  handlers: APP_MOCK_HANDLERS,
  // The handlers resolve the person from the demo token (`userOf`), not from a session scope.
  resolveSession: () => {
    throw new Error('Deal Studio handlers resolve the signed-in user from the demo token.');
  },
  now: () => new Date(BID_DEMO.now),
};
