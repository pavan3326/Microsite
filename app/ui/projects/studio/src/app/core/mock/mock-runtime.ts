import type { MockRuntime } from '@wc/api/lib/mock/mock-engine';
import { noContent, ok, validation } from '@wc/api/lib/mock/mock-helpers';
import { MockHandler, MockRequest, MockResponse } from '@wc/api/lib/mock/mock-types';
import { bidMockHandlersFor } from '@wc/api/lib/domains/bid/bid.mock';
import { BID_DEMO } from '@wc/api/lib/domains/bid/bid.seed';
import { bidSetupMockHandlersFor, withBidSetupSeeds } from '@wc/api/lib/domains/bid-setup/bid-setup.mock';
import { adminMockHandlersFor } from '@wc/api/lib/domains/admin/admin.mock';
import { meetingMockHandlersFor } from '@wc/api/lib/domains/meeting/meeting.mock';
import { MEETING_SEED } from '@wc/api/lib/domains/meeting/meeting.seed.generated';
import { pursuitMockHandlersFor } from '@wc/api/lib/domains/pursuit/pursuit.mock';
import { engagementMockHandlersFor } from '@wc/api/lib/domains/engagement/engagement.mock';
import { commercialMockHandlersFor } from '@wc/api/lib/domains/commercial/commercial.mock';
import { sandboxMockHandlersFor } from '@wc/api/lib/domains/sandbox/sandbox.mock';
import { referenceDataMockHandlersFor } from '@wc/api/lib/domains/reference-data/reference-data.mock';
import { roomSellerMockHandlersFor } from '@wc/api/lib/domains/room/room.mock';
import { GENERATED_REFERENCE_LISTS } from '@wc/api/lib/domains/reference-data/reference-data.seed.generated';
import { submissionMockHandlersFor } from '@wc/api/lib/domains/submission/submission.mock';
import { libraryMockHandlersFor } from '@wc/api/lib/domains/library/library.mock';
import { DS_BID_01_POLICY } from '../../policy/DS-BID-01.policy';
import { DS_BID_02_POLICY } from '../../policy/DS-BID-02.policy';
import { DS_BID_03_POLICY } from '../../policy/DS-BID-03.policy';
import { DS_BID_04_POLICY } from '../../policy/DS-BID-04.policy';
import { DS_BID_07_POLICY } from '../../policy/DS-BID-07.policy';
import { DS_BID_11_POLICY } from '../../policy/DS-BID-11.policy';
import { DS_ADM_01_POLICY } from '../../policy/DS-ADM-01.policy';
import { DS_ADM_02_POLICY } from '../../policy/DS-ADM-02.policy';
import { DS_ADM_03_POLICY } from '../../policy/DS-ADM-03.policy';
import { DS_ADM_11_POLICY } from '../../policy/DS-ADM-11.policy';
import { DS_MTG_01_POLICY } from '../../policy/DS-MTG-01.policy';
import { DS_MTG_02_POLICY } from '../../policy/DS-MTG-02.policy';
import { DS_MTG_03_POLICY } from '../../policy/DS-MTG-03.policy';
import { DS_KNW_06_POLICY } from '../../policy/DS-KNW-06.policy';
import { DS_KNW_07_POLICY } from '../../policy/DS-KNW-07.policy';
import { DS_KNW_13_POLICY } from '../../policy/DS-KNW-13.policy';
import { DS_SCREENS } from '../../policy/policy.generated';
import { DR_SCREENS as ROOM_SELLER_SCREENS } from '../../../../../deal-room/src/app/policy/policy.generated';
import { demoPersonById } from '../auth/demo-directory';
import { decodeDemoToken } from '../auth/demo-token';
import { APP_MARKET } from '../market';
import { DEFAULT_DS_USER, DEMO_USER_KEYS, DS_USERS, demoSession, dsUser, serviceSession } from './session.seed';

const API = APP_MARKET.apiBasePath;

/**
 * Sessions signed out in this browser tab, by their token's nonce (CallerService.signOut keeps the token's hash). A
 * token carrying one of them is refused with 401 from then on; a token without a nonce is never refused.
 */
const SIGNED_OUT = new Set<string>();

function signedOut(req: MockRequest): boolean {
  const n = decodeDemoToken(req.headers.get('Authorization'))?.nonce;
  return !!n && SIGNED_OUT.has(n);
}

/** The service's 401 for a signed-out token, as its ProblemHandler writes it. */
function signedOutProblem(req: MockRequest): MockResponse {
  return new MockResponse(
    401,
    {
      type: 'urn:dealstudio:problem:auth-invalid', title: 'Unauthorized', status: 401, detail: 'You signed out. Sign in again.', // i18n-ok: server-composed text
      instance: req.path, errors: [{ code: 'AUTH-INVALID' }],
    },
    { 'Content-Type': 'application/problem+json' },
  );
}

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
  if (signedOut(req)) return null;
  const u = dsUser(userOf(req).userId);
  const login = demoPersonById(u.id)?.username;
  return login ? { login, name: u.name, roles: [...new Set(u.grants.map((g) => g.persona))] } : null;
}

/** Every role a demo person holds, by login (the service reads the same from its role grants). */
function rolesOfLogin(login: string): string[] {
  const u = DS_USERS.find((x) => demoPersonById(x.id)?.username === login);
  return u ? [...new Set(u.grants.map((g) => g.persona))] : [];
}

/** Every demo person with each grant's scope, as the bid set-up stand-in tests holders and scope (DS_IAM_ROLE_GRANT). */
function setupPeople() {
  return DS_USERS.map((u) => ({
    login: demoPersonById(u.id)?.username ?? u.login,
    name: u.name,
    grants: u.grants.map((g) => {
      const sc = g.scope as { kind: string; code?: string; businessUnit?: string };
      if (sc.kind === 'businessUnit') return { role: g.persona, bu: sc.code };
      if (sc.kind === 'productLine') return { role: g.persona, bu: sc.businessUnit, productLine: sc.code };
      if (sc.kind === 'region') return { role: g.persona, bu: sc.businessUnit, region: sc.code };
      return { role: g.persona };
    }),
  }));
}

/**
 * The in-browser mock for Deal Studio: the session (`contracts/session.yaml`, 3 operations), reference data and UI-text
 * overrides (`contracts/reference-data.yaml`, 5 operations) and the bid domain (`contracts/deal-studio.yaml`, 9
 * operations) and meetings (`contracts/meetings.yaml`, 12 operations), plus the deal team and the meeting lists the
 * service added on 8 Dec 2026: 31 in all (`python tools/check_contracts.py` counts them). Bid set-up, RFP import and the
 * bid's scale mapping (`contracts/bid-setup.yaml`) add 13; the bids they create reach the bid and submission stand-ins
 * through `withBidSetupSeeds`.
 *
 * The bid stand-in mirrors the service (app/api): it resolves the caller to a login and every role they hold, checks
 * the screen policy and the field policy the way the service does, and answers with the service's shapes and codes.
 */
export const APP_MOCK_HANDLERS: readonly MockHandler[] = [
  ...engagementMockHandlersFor(API, {
    caller: callerOf,
    screenAllowed: (ids, roles) => DS_SCREENS.some((s) => ids.includes(s.screenId) && roles.some((r) => r in s.personas)),
  }, () => new Date(BID_DEMO.now)),
  ...commercialMockHandlersFor(API, {
    caller: callerOf,
    screenAllowed: (ids, roles) => DS_SCREENS.some((s) => ids.includes(s.screenId) && roles.some((r) => r in s.personas)),
  }, () => new Date(BID_DEMO.now)),
  ...sandboxMockHandlersFor(API, {
    caller: callerOf,
    screenAllowed: (ids, roles) => DS_SCREENS.some((s) => ids.includes(s.screenId) && roles.some((r) => r in s.personas)),
  }, () => new Date(BID_DEMO.now)),
  {
    method: 'GET',
    path: `${API}/session`,
    operationId: 'getSession',
    // The service's shape (SessionController): the app adapts it with fromServiceSession, live or not.
    handle: (req) => (signedOut(req) ? signedOutProblem(req) : ok(serviceSession(userOf(req).userId))),
  },
  {
    method: 'POST',
    path: `${API}/session/actions/sign-out`,
    operationId: 'signOut',
    handle: (req) => {
      if (signedOut(req)) return signedOutProblem(req);
      const n = decodeDemoToken(req.headers.get('Authorization'))?.nonce;
      if (n) SIGNED_OUT.add(n);
      return noContent();
    },
  },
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
  ...bidSetupMockHandlersFor(
    API,
    {
      caller: callerOf,
      screenAllowed: (screenIds, roles) => DS_SCREENS.some((s) => screenIds.includes(s.screenId) && roles.some((r) => r in s.personas)),
      policies: { 'DS-BID-01': DS_BID_01_POLICY, 'DS-BID-02': DS_BID_02_POLICY, 'DS-BID-03': DS_BID_03_POLICY },
      people: setupPeople,
    },
    () => new Date(BID_DEMO.now),
  ),
  ...withBidSetupSeeds(bidMockHandlersFor(API, {
    caller: callerOf,
    screenAllowed: (screenIds, roles) => DS_SCREENS.some((s) => screenIds.includes(s.screenId) && roles.some((r) => r in s.personas)),
    linePolicy: DS_BID_04_POLICY,
    bidPolicy: DS_BID_01_POLICY,
    rolesOf: rolesOfLogin,
  })),
  ...withBidSetupSeeds(submissionMockHandlersFor(API, {
    caller: callerOf,
    screenAllowed: (screenIds, roles) => DS_SCREENS.some((s) => screenIds.includes(s.screenId) && roles.some((r) => r in s.personas)),
    checkPolicy: DS_BID_11_POLICY,
    gridPolicy: DS_BID_07_POLICY,
    now: () => new Date(BID_DEMO.now),
  })),
  // The admin area (`admin.yaml`), ahead of the meetings so `GET /lists/{code}` comes from the lists it keeps.
  ...adminMockHandlersFor(API, {
    caller: callerOf,
    screenAllowed: (screenId, roles) => DS_SCREENS.some((s) => s.screenId === screenId && roles.some((r) => r in s.personas)),
    policies: { 'DS-ADM-01': DS_ADM_01_POLICY, 'DS-ADM-02': DS_ADM_02_POLICY, 'DS-ADM-03': DS_ADM_03_POLICY, 'DS-ADM-11': DS_ADM_11_POLICY },
  }),
  ...meetingMockHandlersFor(
    API,
    MEETING_SEED,
    {
      caller: callerOf,
      signedOut,
      screenModes: (screenId, roles) => {
        const s = DS_SCREENS.find((x) => x.screenId === screenId);
        return s ? roles.map((r) => s.personas[r]?.mode).filter((m): m is NonNullable<typeof m> => !!m) : [];
      },
      policies: { 'DS-MTG-01': DS_MTG_01_POLICY, 'DS-MTG-02': DS_MTG_02_POLICY, 'DS-MTG-03': DS_MTG_03_POLICY },
      bid: { ref: BID_DEMO.bid.ref, title: BID_DEMO.bid.title, team: BID_DEMO.bid.team },
    },
    () => new Date(BID_DEMO.now),
  ),
  // The knowledge library (`library.yaml`): answers, promotion of bid answers and proof. It reads the bid stand-in's lines.
  ...withBidSetupSeeds(libraryMockHandlersFor(API, {
    caller: callerOf,
    screenAllowed: (screenIds, roles) => DS_SCREENS.some((s) => screenIds.includes(s.screenId) && roles.some((r) => r in s.personas)),
    policies: { 'DS-KNW-06': DS_KNW_06_POLICY, 'DS-KNW-13': DS_KNW_13_POLICY, 'DS-KNW-07': DS_KNW_07_POLICY },
    people: setupPeople,
    today: () => BID_DEMO.businessDate,
  })),
  // The seller's side of the deal room (DS-SEL-01, answering DR-ROOM-09, our side of DR-ROOM-10; `deal-room.yaml`).
  ...roomSellerMockHandlersFor(API, { caller: callerOf, screenModes: (id, roles) => screenModesOf(id, roles) }, () => new Date(BID_DEMO.now)),
  ...pursuitMockHandlersFor(
    API,
    {
      caller: callerOf,
      screenAllowed: (screenIds, roles) => DS_SCREENS.some((s) => screenIds.includes(s.screenId) && roles.some((r) => r in s.personas)),
    },
    () => new Date(BID_DEMO.now),
  ),
];

/** The modes the roles have on a screen: studio screens from the studio policy, room screens from the room's own. */
function screenModesOf(screenId: string, roles: readonly string[]): string[] {
  const s = DS_SCREENS.find((x) => x.screenId === screenId) ?? ROOM_SELLER_SCREENS.find((x) => x.screenId === screenId);
  return s ? roles.map((r) => s.personas[r]?.mode).filter((m): m is NonNullable<typeof m> => !!m) : [];
}

export const APP_MOCK_RUNTIME: MockRuntime = {
  handlers: APP_MOCK_HANDLERS,
  // The handlers resolve the person from the demo token (`userOf`), not from a session scope.
  resolveSession: () => {
    throw new Error('Deal Studio handlers resolve the signed-in user from the demo token.');
  },
  now: () => new Date(BID_DEMO.now),
};
