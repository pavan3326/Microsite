/**
 * The deal room stand-in (`contracts/deal-room.yaml`): the guest's ten room operations, the guest sign-in (four), and the
 * seller's side in the studio (DS-SEL-01 buying-team access, answering questions, our side of the plan, publish). The
 * Room API (app/api, package room) implements the same contract; when the two disagree, the contract is right and this
 * file changes. `tools/parity/room-calls.mjs` runs both and compares every call.
 *
 * Guest checks, in order: a usable sign-in (401; a seat whose link ended or was removed is signed out), the guest's own
 * room (404, existence not disclosed), the screen policy for the guest's role (403 ACCESS-SCREEN; 403 ROOM-READ-ONLY on a
 * write to a read page), the version (412), then the input (422) and the state (409).
 *
 * Seller checks: a usable sign-in (401), the room (404), the screen for the roles the person holds on the room's deal
 * team (403 ACCESS-SCREEN), the version (412), the input (422), the state (409).
 *
 * The published snapshot (room, requirements, journeys, catalogue) changes only when the seller publishes; the
 * selection, questions, plan, guests, links and sessions live in the store, so "Reset demo data" puts them back.
 */
import type { MockStore } from '../../mock/mock-store';
import { MockHandler, MockRequest, MockResponse } from '../../mock/mock-types';
import { ifMatchVersion } from '../../mock/mock-helpers';
import { bankScale } from './room.publish';
import type {
  BrandProfile, BrandUpdate, CapabilityMap, DatabaseOption, DocumentDownload, DocumentRoom, EnvironmentOption,
  FeatureBoard, GuestList, GuestSession, HostingOption, InfrastructureChoices, InfrastructureEstimate,
  InfrastructurePlan, InvitePreview, Plan, ProposalStatus, QuestionTopic, RegionOption, RequirementArea, RequirementList,
  ResilienceOption, Room, RoomDocument, RoomGuest, RoomProposal, RoomQuestion, RoomSandbox, RoomSnapshot, SellerQuestion,
  SellerQuestionList,
} from './room.models';
import { QUESTION_TOPICS } from './room.models';
import {
  GUEST_ROLE_CODES, GuestRecord, GuestRole, InviteRecord, PlanStepRecord, QuestionRecord,
  ROOM_BASE_WEEKS, ROOM_BRAND_DEFAULT, ROOM_BRAND_PALETTES, ROOM_BUSINESS_DATE, ROOM_CAPABILITY_DOMAINS,
  ROOM_DOCUMENTS_DEFAULT, ROOM_FEATURES, ROOM_FEATURE_GROUPS, ROOM_GUESTS, ROOM_HOME, ROOM_ID, ROOM_INFRA_DEFAULT,
  ROOM_INVITES, ROOM_JOURNEYS, ROOM_LINK_BASE, ROOM_LINK_DAYS, ROOM_LINK_WARN_DAYS, ROOM_NDA_DEFAULT, ROOM_OPPORTUNITY,
  ROOM_PLAN, ROOM_PROPOSAL_DEFAULT, ROOM_QUESTIONS, ROOM_REQUIREMENTS, ROOM_SANDBOX_ROLES, ROOM_SANDBOX_STAGES,
  ROOM_SELECTION, ROOM_SNAPSHOT,
} from './room.seed';
import { BID_DEMO } from '../bid/bid.seed';

export const ROOM_SCREENS = {
  home: 'DR-ROOM-01',
  journeys: 'DR-ROOM-02',
  capabilities: 'DR-ROOM-03',
  requirements: 'DR-ROOM-04',
  features: 'DR-ROOM-05',
  brand: 'DR-ROOM-06',
  infrastructure: 'DR-ROOM-07',
  documents: 'DR-ROOM-08',
  questions: 'DR-ROOM-09',
  plan: 'DR-ROOM-10',
  proposal: 'DR-ROOM-11',
  sandboxSetup: 'DR-ROOM-12',
  sandboxTry: 'DR-ROOM-13',
} as const;

/** The seller's screens: buying-team access, and changing a live room through a new version (publish). */
export const SELLER_SCREENS = { access: 'DS-SEL-01', publish: 'DS-STU-03' } as const;

/** The buying-team roles as a guest reads them (the deal room's guest copy uses the same words). */
export const ROOM_ROLE_TITLES: Readonly<Record<GuestRole, string>> = {
  PBE: 'Business evaluator',
  PSP: 'Sponsor',
  PIT: 'IT and security',
  PPR: 'Procurement',
};

/** The guest, as the Room API resolves them from a verified token. */
export interface RoomCaller {
  readonly name: string;
  /** The buying-team role: PBE, PSP, PIT or PPR. */
  readonly persona: string;
  /** Written for the guest, e.g. "Business evaluator". */
  readonly roleTitle: string;
  readonly roomId: string;
}

export interface RoomMockAccess {
  /** The guest from the app's demo token, or null. Tokens the room issued itself (`room.`) are resolved here. */
  caller(req: MockRequest): RoomCaller | null;
  /** The role's mode on a room screen from the screen policy, or null when it has none. */
  screenMode(screenId: string, persona: string): 'work' | 'review' | 'read' | null;
  /** Every room screen the role reaches, with its mode (the guest session lists them). */
  screens?(persona: string): readonly { screenId: string; mode: 'work' | 'review' | 'read' }[];
}

export interface SellerMockAccess {
  /** The signed-in person from the studio's demo token: login, name and every role they hold. */
  caller(req: MockRequest): { login: string; name: string; roles: readonly string[] } | null;
  /** The modes the given roles have on a studio screen. */
  screenModes(screenId: string, roles: readonly string[]): readonly string[];
}

const MAX_QUESTION = 2000;
const MAX_ANSWER = 4000;
const STATUS_TEXT: Record<number, string> = { 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict', 412: 'Precondition Failed', 422: 'Unprocessable Entity' };
const CODE_STATUS: Record<string, number> = {
  'AUTH-INVALID': 401, 'AUTH-REQUIRED': 401, 'ACCESS-SCREEN': 403, 'ROOM-INVITE-EXPIRED': 403,
  'ROOM-INVITE-REVOKED': 403, 'ROOM-NDA-REQUIRED': 403, 'ROOM-READ-ONLY': 403, 'ROOM-STEP-OWNER': 403, 'NOT-FOUND': 404,
  'ROOM-GUEST-EXISTS': 409, 'ROOM-GUEST-STATE': 409, 'ROOM-NDA-STATE': 409, 'ROOM-PROPOSAL-STATE': 409,
  'ROOM-QUESTION-STATE': 409, 'ROOM-STEP-STATE': 409, 'VERSION-STALE': 412, 'ROOM-REQUIRES': 422, 'VAL-FMT': 422,
  'VAL-LEN': 422, 'VAL-RANGE': 422, 'VAL-REQ': 422, 'VAL-UNKNOWN': 422,
};
const DB = 'room-db';
const STALE = 'A colleague changed this a moment ago. We have loaded the latest.';
const ENDED = 'Your access to this room has ended. Ask your contact at Intellect for a new link.';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const HOSTINGS: readonly HostingOption[] = ['saas', 'dedicated-cloud', 'private-vpc'];
const REGIONS: readonly RegionOption[] = ['uk-london', 'eu-frankfurt', 'ch-zurich'];
const DATABASES: readonly DatabaseOption[] = ['managed-ha', 'dedicated-oracle', 'multi-region'];
const RESILIENCES: readonly ResilienceOption[] = ['standard-995', 'high-999', 'active-active-9999'];
const ENVIRONMENTS: readonly EnvironmentOption[] = ['prod-uat', 'prod-uat-sit', 'prod-uat-sit-dr'];

const HOSTING_LABELS: Record<HostingOption, string> = {
  saas: 'Managed SaaS',
  'dedicated-cloud': 'Dedicated UK cloud',
  'private-vpc': 'Private VPC in your cloud',
};
const REGION_LABELS: Record<RegionOption, string> = {
  'uk-london': 'UK London',
  'eu-frankfurt': 'EU Frankfurt',
  'ch-zurich': 'Switzerland Zurich',
};
const DB_LABELS: Record<DatabaseOption, string> = {
  'managed-ha': 'Managed high-availability database',
  'dedicated-oracle': 'Dedicated Oracle cluster',
  'multi-region': 'Multi-region replicated database',
};

/** Pure infrastructure and Year-1 estimate calculator, shared by DR-ROOM-07 and DR-ROOM-11. */
export function estimateInfrastructure(choices: InfrastructureChoices, pickedFeatureIds: readonly string[]): InfrastructureEstimate {
  const hostingBase: Record<HostingOption, number> = { saas: 4200, 'dedicated-cloud': 6800, 'private-vpc': 8400 };
  const dbAdd: Record<DatabaseOption, number> = { 'managed-ha': 1200, 'dedicated-oracle': 2900, 'multi-region': 4100 };
  const resAdd: Record<ResilienceOption, number> = { 'standard-995': 0, 'high-999': 1400, 'active-active-9999': 3600 };
  const envAdd: Record<EnvironmentOption, number> = { 'prod-uat': 0, 'prod-uat-sit': 900, 'prod-uat-sit-dr': 2200 };
  const scaleAdd = Math.round(choices.advisers * 14 + (choices.clients / 1000) * 32);
  const monthlyHosting = hostingBase[choices.hosting] + dbAdd[choices.database] + resAdd[choices.resilience] + envAdd[choices.environments] + scaleAdd;
  const annualPlatform = 180000 + pickedFeatureIds.length * 18000 + Math.round(choices.advisers * 180);
  const implementationOnce = 145000 + pickedFeatureIds.length * 14000 + (choices.hosting === 'private-vpc' ? 25000 : 0);
  const yearOneTotal = monthlyHosting * 12 + annualPlatform + implementationOnce;
  const rtoMap: Record<ResilienceOption, string> = { 'standard-995': '4 hours', 'high-999': '30 mins', 'active-active-9999': 'Under 2 mins' };
  const rpoMap: Record<ResilienceOption, string> = { 'standard-995': '1 hour', 'high-999': '5 mins', 'active-active-9999': 'Zero data loss' };
  const residencyOk = choices.region === 'uk-london';
  const residencyNote = residencyOk
    ? 'UK London satisfies your FCA and UK GDPR residency requirement.'
    : 'Non-UK region selected. Switch to UK London to meet your UK data residency policy.';
  return {
    currency: 'GBP',
    monthlyHosting,
    annualPlatform,
    implementationOnce,
    yearOneTotal,
    rto: rtoMap[choices.resilience],
    rpo: rpoMap[choices.resilience],
    residencyOk,
    residencyNote,
  };
}

class Refusal extends Error {
  constructor(readonly code: string, detail: string, readonly field?: string, readonly params?: Record<string, string>) {
    super(detail);
  }
}

/** As the service's room problem handler writes it: the house `urn:` type, with the text and params per error. */
function problemOf(req: MockRequest, e: Refusal): MockResponse {
  const status = CODE_STATUS[e.code] ?? 500;
  return new MockResponse(
    status,
    {
      type: `urn:dealstudio:problem:${e.code.toLowerCase()}`,
      title: STATUS_TEXT[status] ?? 'Error',
      status,
      detail: e.message,
      instance: req.path,
      errors: [{ code: e.code, message: e.message, ...(e.field ? { field: e.field } : {}), ...(e.params ? { params: e.params } : {}) }],
    },
    { 'Content-Type': 'application/problem+json' },
  );
}

// ------------------------------------------------------------------ dates (the room's business date, yyyy-mm-dd)

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** "22 Jan 2027", the way the service writes a date into a sentence. */
export function sayDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

// ------------------------------------------------------------------ the store

interface SessionRecord {
  readonly token: string;
  readonly guestId: number;
  readonly revoked: boolean;
}

interface BrandRecord {
  readonly version: number;
  readonly bankName: string;
  readonly primaryColor: string;
  readonly accentColor: string;
  readonly paletteId: string;
  readonly logoText: string;
  readonly logoDataUrl?: string;
  readonly updatedBy?: string;
  readonly updatedAt?: string;
}

interface InfraRecord {
  readonly version: number;
  readonly choices: InfrastructureChoices;
  readonly updatedBy?: string;
  readonly updatedAt?: string;
}

interface NdaRecord {
  readonly version: number;
  readonly accepted: boolean;
  readonly acceptedBy?: string;
  readonly acceptedAt?: string;
  readonly summary: string;
  readonly terms: readonly string[];
}

interface ProposalRecord {
  readonly version: number;
  readonly status: ProposalStatus;
  readonly changeRequest?: { readonly note: string; readonly by: string; readonly at: string };
  readonly accepted?: { readonly by: string; readonly at: string; readonly note?: string };
}

interface SandboxRecord {
  readonly version: number;
  readonly lastLaunch?: { readonly roleId: string; readonly roleTitle: string; readonly by: string; readonly at: string };
}

interface Db {
  readonly snapshot: RoomSnapshot;
  readonly selection: { featureIds: readonly string[]; version: number; updatedBy?: string; updatedAt?: string };
  readonly plan: { version: number; steps: readonly (PlanStepRecord & { readonly stepVersion?: number })[] };
  readonly questions: readonly (QuestionRecord & { readonly version: number; readonly key?: string; readonly by?: string })[];
  readonly guests: readonly (GuestRecord & { readonly key?: string })[];
  readonly invites: readonly InviteRecord[];
  readonly sessions: readonly SessionRecord[];
  readonly seq: number;
  readonly brand: BrandRecord;
  readonly infra: InfraRecord;
  readonly nda: NdaRecord;
  readonly documents: readonly RoomDocument[];
  readonly proposal: ProposalRecord;
  readonly sandbox: SandboxRecord;
}

function db(store: MockStore): Db {
  return store.getDoc<Db>(DB, () => ({
    snapshot: { ...ROOM_SNAPSHOT },
    selection: { ...ROOM_SELECTION },
    plan: { ...ROOM_PLAN },
    questions: ROOM_QUESTIONS.map((q) => ({ ...q, version: q.answer ? 2 : 1 })),
    guests: [...ROOM_GUESTS],
    invites: [...ROOM_INVITES],
    sessions: [],
    seq: 0,
    brand: { ...ROOM_BRAND_DEFAULT },
    infra: { ...ROOM_INFRA_DEFAULT, choices: { ...ROOM_INFRA_DEFAULT.choices } },
    nda: { ...ROOM_NDA_DEFAULT, terms: [...ROOM_NDA_DEFAULT.terms] },
    documents: ROOM_DOCUMENTS_DEFAULT.map((d) => ({ ...d })),
    proposal: { version: ROOM_PROPOSAL_DEFAULT.version, status: ROOM_PROPOSAL_DEFAULT.status },
    sandbox: { version: 1 },
  }));
}

/** A fresh opaque token: the stand-in's own, never a real secret. */
function token(d: Db, kind: string): string {
  return `room.${kind}.${(d.seq + 1).toString(36)}.${Math.random().toString(36).slice(2, 10)}`;
}

const SHARED_REFS = new Set(ROOM_REQUIREMENTS.map((r) => r.ref));
const onlyShared = (refs: readonly string[] | undefined) => (refs ?? []).filter((r) => SHARED_REFS.has(r));

/** The requirements this role may read: PIT reads the technical lines only. */
export function requirementsFor(persona: string) {
  return persona === 'PIT' ? ROOM_REQUIREMENTS.filter((r) => r.area === 'technical') : ROOM_REQUIREMENTS;
}

export function areasFor(persona: string): RequirementArea[] {
  return persona === 'PIT' ? ['technical'] : ['business', 'technical'];
}

/** The first feature a picked one needs that is optional and not picked. */
export function missingRequirement(ids: readonly string[]): { feature: string; needs: string } | null {
  const picked = new Set(ids);
  for (const id of ids) {
    const f = ROOM_FEATURES.find((x) => x.id === id)!;
    for (const need of f.requires) {
      const n = ROOM_FEATURES.find((x) => x.id === need);
      if (n && n.kind === 'optional' && !picked.has(need)) return { feature: f.name, needs: n.name };
    }
  }
  return null;
}

export function scopeOf(ids: readonly string[]) {
  const inScope = ROOM_FEATURES.filter((f) => f.kind === 'platform' || ids.includes(f.id));
  const covered = new Set(inScope.flatMap((f) => onlyShared(f.covers)));
  return {
    features: inScope.length,
    picked: inScope.filter((f) => f.kind === 'optional').length,
    weeks: ROOM_BASE_WEEKS + inScope.reduce((n, f) => n + f.weeks, 0),
    covered: covered.size,
    shared: SHARED_REFS.size,
  };
}

/** Where a seat stands on the business date. A link ends at the close of its last day. */
export function guestStatus(g: GuestRecord, today: string): RoomGuest['status'] {
  if (g.state === 'REMOVED') return 'removed';
  if (g.state === 'EXPIRED' || g.linkExpiresOn < today) return 'expired';
  return g.state === 'INVITED' ? 'invited' : 'active';
}

function guestView(g: GuestRecord, today: string): RoomGuest {
  const status = guestStatus(g, today);
  return {
    id: g.id,
    name: g.name,
    email: g.email,
    role: g.role,
    roleTitle: ROOM_ROLE_TITLES[g.role],
    status,
    linkExpiresOn: g.linkExpiresOn,
    endingSoon: (status === 'active' || status === 'invited') && daysBetween(today, g.linkExpiresOn) < ROOM_LINK_WARN_DAYS,
    invitedBy: g.invitedBy,
    invitedAt: g.invitedAt,
    ...(g.lastSeenAt ? { lastSeenAt: g.lastSeenAt } : {}),
    version: g.version,
  };
}

const ROOM_REF = { id: ROOM_ID, title: ROOM_HOME.title, bank: ROOM_HOME.bank };

/** The guest's role title on our team list, as the room shows our people; else the person's name alone reads as ours. */
function ourRole(name: string): string {
  return ROOM_HOME.team.find((p) => p.name === name)?.role ?? 'Intellect';
}

const questionView = (q: QuestionRecord): RoomQuestion => ({
  id: q.id, topic: q.topic, text: q.text, askedBy: q.askedBy, askedAt: q.askedAt, status: q.answer ? 'answered' : 'waiting',
  ...(q.answer ? { answer: q.answer } : {}),
});

/** The days a link should run for: 1 to 60, the setting's default when not sent. */
function linkDays(raw: unknown): number {
  if (raw === undefined || raw === null) return ROOM_LINK_DAYS;
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1 || raw > 60) throw new Refusal('VAL-RANGE', 'Choose between 1 and 60 days.', 'days');
  return raw;
}

function bearer(req: MockRequest): string {
  return (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
}

// ===================================================================== the guest's room

export function roomMockHandlersFor(apiBasePath: string, access: RoomMockAccess, now: () => Date): MockHandler[] {
  const base = `${apiBasePath}/rooms/:roomId`;
  const today = ROOM_BUSINESS_DATE;

  /** The seat behind the request: a token the room issued, else the app's demo guest. Null when nobody is signed in. */
  const seatOf = (req: MockRequest, store: MockStore): { caller: RoomCaller; guest: GuestRecord | null; session?: SessionRecord } | null => {
    const t = bearer(req);
    const d = db(store);
    if (t.startsWith('room.')) {
      const s = d.sessions.find((x) => x.token === t);
      const g = s ? d.guests.find((x) => x.id === s.guestId) : undefined;
      if (!s || s.revoked || !g) throw new Refusal('AUTH-INVALID', ENDED);
      return { caller: { name: g.name, persona: g.role, roleTitle: ROOM_ROLE_TITLES[g.role], roomId: ROOM_ID }, guest: g, session: s };
    }
    const c = access.caller(req);
    if (!c) return null;
    // A demo guest holds the demo room's seat with their name; the seat decides whether they may still come in.
    const g = c.roomId === ROOM_ID ? d.guests.find((x) => x.name === c.name && x.role === c.persona) ?? null : null;
    return { caller: c, guest: g };
  };

  /** The caller in their own room with a mode on the screen; refuses otherwise. */
  const open = (req: MockRequest, store: MockStore, screen: string, write = false): RoomCaller => {
    const seat = seatOf(req, store);
    if (!seat) throw new Refusal('AUTH-REQUIRED', 'Please sign in again.');
    const st = seat.guest ? guestStatus(seat.guest, today) : 'active';
    if (st === 'expired' || st === 'removed') throw new Refusal('AUTH-INVALID', ENDED);
    const me = seat.caller;
    if (req.params['roomId'] !== me.roomId || me.roomId !== ROOM_ID) throw new Refusal('NOT-FOUND', 'This room is not available to you.');
    const mode = access.screenMode(screen, me.persona);
    if (!mode) throw new Refusal('ACCESS-SCREEN', 'This page is not part of your invitation.');
    if (write && mode !== 'work') throw new Refusal('ROOM-READ-ONLY', 'You can read this page, but changes are made by a colleague.');
    return me;
  };

  const checkVersion = (req: MockRequest, version: number) => {
    const expected = ifMatchVersion(req);
    if (expected !== undefined && expected !== version) throw new Refusal('VERSION-STALE', STALE);
  };

  const guard = (fn: (req: MockRequest, store: MockStore) => unknown) => (req: MockRequest, ctx: { store: MockStore }) => {
    try {
      return fn(req, ctx.store);
    } catch (e) {
      if (e instanceof Refusal) return problemOf(req, e);
      throw e;
    }
  };

  const planView = (d: Db, me: RoomCaller): Plan => {
    const works = access.screenMode(ROOM_SCREENS.plan, me.persona) === 'work';
    return {
      version: d.plan.version,
      businessDate: ROOM_BUSINESS_DATE,
      steps: d.plan.steps.map(({ stepVersion: _v, ...s }) => ({ ...s, canTick: works && s.side === 'bank' })),
    };
  };

  const boardView = (d: Db, me: RoomCaller): FeatureBoard => ({
    snapshot: d.snapshot,
    groups: ROOM_FEATURE_GROUPS.map((g) => ({ ...g })),
    items: ROOM_FEATURES.map((f) => ({ ...f, covers: onlyShared(f.covers) })),
    selection: { ...d.selection },
    scope: scopeOf(d.selection.featureIds),
    access: { selection: access.screenMode(ROOM_SCREENS.features, me.persona) === 'work' ? 'edit' : 'read' },
  });

  const getRoom = (req: MockRequest, store: MockStore): Room => {
    const me = open(req, store, ROOM_SCREENS.home);
    const d = db(store);
    // The next step comes from the plan, so only for a role that may open the plan.
    const next = access.screenMode(ROOM_SCREENS.plan, me.persona) ? d.plan.steps.find((s) => !s.done) : undefined;
    return {
      ...ROOM_HOME,
      snapshot: d.snapshot,
      ...(next ? { nextStep: { id: next.id, title: next.title, due: next.due, side: next.side, owner: next.owner } } : {}),
    };
  };

  const listRequirements = (req: MockRequest, store: MockStore): RequirementList => {
    const me = open(req, store, ROOM_SCREENS.requirements);
    const mine = requirementsFor(me.persona);
    const scale = bankScale(BID_DEMO.scale);
    const area = req.query.get('area');
    const code = req.query.get('code');
    const q = (req.query.get('q') ?? '').trim().toLowerCase();
    if (area && area !== 'business' && area !== 'technical') throw new Refusal('VAL-RANGE', 'Choose business or technical.', 'area');
    if (code && !scale.some((c) => c.code === code)) throw new Refusal('VAL-RANGE', 'That code is not on your scale.', 'code');
    const items = mine.filter(
      (r) =>
        (!area || r.area === area) &&
        (!code || r.code === code) &&
        (!q || `${r.ref} ${r.section.name} ${r.requirement} ${r.answer}`.toLowerCase().includes(q)),
    );
    return {
      snapshot: db(store).snapshot,
      scale,
      summary: { total: mine.length, byCode: scale.map((c) => ({ ...c, count: mine.filter((r) => r.code === c.code).length })) },
      areas: areasFor(me.persona),
      items,
      total: items.length,
    };
  };

  const listJourneys = (req: MockRequest, store: MockStore) => {
    open(req, store, ROOM_SCREENS.journeys);
    return {
      snapshot: db(store).snapshot,
      opportunity: ROOM_OPPORTUNITY,
      items: ROOM_JOURNEYS.map((j) => ({ ...j, requirements: onlyShared(j.requirements) })),
    };
  };

  const withEtag = <T extends { selection: { version: number } }>(b: T) => new MockResponse(200, b, { ETag: `"${b.selection.version}"` });

  const getFeatures = (req: MockRequest, store: MockStore) => withEtag(boardView(db(store), open(req, store, ROOM_SCREENS.features)));

  const updateSelection = (req: MockRequest, store: MockStore) => {
    const me = open(req, store, ROOM_SCREENS.features, true);
    const d = db(store);
    const body = (req.body ?? {}) as { featureIds?: unknown; version?: unknown };
    // If-Match, or `version` in the body when no header came; neither means "apply to the current version".
    const expected = ifMatchVersion(req) ?? (typeof body.version === 'number' ? body.version : undefined);
    if (expected !== undefined && expected !== d.selection.version) throw new Refusal('VERSION-STALE', STALE);
    if (!Array.isArray(body.featureIds)) throw new Refusal('VAL-REQ', 'Send the features you picked.', 'featureIds');
    const ids = [...new Set(body.featureIds as unknown[])];
    if (ids.length > 100) throw new Refusal('VAL-LEN', 'That is more features than the catalogue holds.', 'featureIds');
    for (const id of ids) {
      const f = typeof id === 'string' ? ROOM_FEATURES.find((x) => x.id === id) : undefined;
      if (!f) throw new Refusal('VAL-UNKNOWN', 'One of the features is not in this room.', 'featureIds');
    }
    const optional = (ids as string[]).filter((id) => ROOM_FEATURES.find((x) => x.id === id)!.kind === 'optional');
    const missing = missingRequirement(optional);
    if (missing) throw new Refusal('ROOM-REQUIRES', `${missing.feature} needs ${missing.needs}. Add both.`, 'featureIds', missing);
    const next: Db = {
      ...d,
      selection: { featureIds: optional, version: d.selection.version + 1, updatedBy: me.name, updatedAt: now().toISOString() },
    };
    store.setDoc(DB, next);
    return withEtag(boardView(next, me));
  };

  const listQuestions = (req: MockRequest, store: MockStore) => {
    open(req, store, ROOM_SCREENS.questions);
    const items = [...db(store).questions].sort((a, b) => b.askedAt.localeCompare(a.askedAt) || b.id - a.id).map(questionView);
    return { items, total: items.length };
  };

  const askQuestion = (req: MockRequest, store: MockStore) => {
    const me = open(req, store, ROOM_SCREENS.questions, true);
    const body = (req.body ?? {}) as { text?: unknown; topic?: unknown };
    const d = db(store);
    const key = req.headers.get('Idempotency-Key') ?? undefined;
    const again = key ? d.questions.find((q) => q.key === key && q.by === me.name) : undefined;
    if (again) return new MockResponse(201, questionView(again), { Location: `${apiBasePath}/rooms/${ROOM_ID}/questions/${again.id}` });
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) throw new Refusal('VAL-REQ', 'Write your question.', 'text');
    if (text.length > MAX_QUESTION) throw new Refusal('VAL-LEN', `Keep your question under ${MAX_QUESTION} characters.`, 'text');
    if (!QUESTION_TOPICS.includes(body.topic as QuestionTopic)) throw new Refusal('VAL-RANGE', 'Choose what your question is about.', 'topic');
    const q = {
      id: d.questions.reduce((n, x) => Math.max(n, x.id), 0) + 1,
      topic: body.topic as QuestionTopic,
      text,
      askedBy: { name: me.name, role: me.roleTitle },
      askedAt: now().toISOString(),
      version: 1,
      ...(key ? { key, by: me.name } : {}),
    };
    store.setDoc(DB, { ...d, questions: [...d.questions, q] });
    return new MockResponse(201, questionView(q), { Location: `${apiBasePath}/rooms/${ROOM_ID}/questions/${q.id}` });
  };

  const getPlan = (req: MockRequest, store: MockStore) => planView(db(store), open(req, store, ROOM_SCREENS.plan));

  const tick = (done: boolean) => (req: MockRequest, store: MockStore) => {
    const me = open(req, store, ROOM_SCREENS.plan, true);
    const d = db(store);
    const step = d.plan.steps.find((s) => s.id === req.params['stepId']);
    if (!step) throw new Refusal('NOT-FOUND', 'That step is not in your plan.');
    if (step.side !== 'bank') throw new Refusal('ROOM-STEP-OWNER', 'We tick our own steps. Ask us if one looks stuck.');
    checkVersion(req, d.plan.version);
    if (step.done === done) throw new Refusal('ROOM-STEP-STATE', done ? 'This step is already done.' : 'This step is still open.');
    const next = tickStep(d, step, done, me.name, now());
    store.setDoc(DB, next);
    return planView(next, me);
  };

  const getCapabilities = (req: MockRequest, store: MockStore): CapabilityMap => {
    open(req, store, ROOM_SCREENS.capabilities);
    return {
      snapshot: ROOM_SNAPSHOT,
      domains: ROOM_CAPABILITY_DOMAINS.map((dom) => ({
        ...dom,
        capabilities: dom.capabilities.map((c) => ({ ...c, requirements: onlyShared(c.requirements) })),
      })),
    };
  };

  const brandView = (d: Db, me: RoomCaller): BrandProfile => ({
    ...d.brand,
    palettes: ROOM_BRAND_PALETTES.map((p) => ({ ...p })),
    access: { brand: access.screenMode(ROOM_SCREENS.brand, me.persona) === 'work' ? 'edit' : 'read' },
  });

  const getBrand = (req: MockRequest, store: MockStore) => {
    const me = open(req, store, ROOM_SCREENS.brand);
    const v = brandView(db(store), me);
    return new MockResponse(200, v, { ETag: `"${v.version}"` });
  };

  const updateBrand = (req: MockRequest, store: MockStore) => {
    const me = open(req, store, ROOM_SCREENS.brand, true);
    const d = db(store);
    checkVersion(req, d.brand.version);
    const body = (req.body ?? {}) as Partial<BrandUpdate>;
    const primaryColor = typeof body.primaryColor === 'string' ? body.primaryColor.trim() : '';
    const accentColor = typeof body.accentColor === 'string' ? body.accentColor.trim() : '';
    const logoText = typeof body.logoText === 'string' ? body.logoText.trim() : '';
    const paletteId = typeof body.paletteId === 'string' && body.paletteId.trim() ? body.paletteId.trim() : 'custom';
    if (!HEX_COLOR.test(primaryColor)) throw new Refusal('VAL-RANGE', 'Choose a valid primary hex colour.', 'primaryColor');
    if (!HEX_COLOR.test(accentColor)) throw new Refusal('VAL-RANGE', 'Choose a valid accent hex colour.', 'accentColor');
    if (!logoText || logoText.length > 60) throw new Refusal('VAL-LEN', 'Enter a short display name under 60 characters.', 'logoText');
    const logoDataUrl = typeof body.logoDataUrl === 'string' && body.logoDataUrl.startsWith('data:image/') ? body.logoDataUrl : undefined;
    const next: Db = {
      ...d,
      brand: {
        version: d.brand.version + 1,
        bankName: d.brand.bankName,
        primaryColor,
        accentColor,
        paletteId,
        logoText,
        ...(logoDataUrl ? { logoDataUrl } : {}),
        updatedBy: me.name,
        updatedAt: now().toISOString(),
      },
    };
    store.setDoc(DB, next);
    const v = brandView(next, me);
    return new MockResponse(200, v, { ETag: `"${v.version}"` });
  };

  const infraView = (d: Db, me: RoomCaller): InfrastructurePlan => ({
    version: d.infra.version,
    choices: { ...d.infra.choices },
    pickedFeatureIds: [...d.selection.featureIds],
    updatedBy: d.infra.updatedBy,
    updatedAt: d.infra.updatedAt,
    estimate: estimateInfrastructure(d.infra.choices, d.selection.featureIds),
    access: { infrastructure: access.screenMode(ROOM_SCREENS.infrastructure, me.persona) === 'work' ? 'edit' : 'read' },
  });

  const getInfrastructure = (req: MockRequest, store: MockStore) => {
    const me = open(req, store, ROOM_SCREENS.infrastructure);
    const v = infraView(db(store), me);
    return new MockResponse(200, v, { ETag: `"${v.version}"` });
  };

  const updateInfrastructure = (req: MockRequest, store: MockStore) => {
    const me = open(req, store, ROOM_SCREENS.infrastructure, true);
    const d = db(store);
    checkVersion(req, d.infra.version);
    const body = (req.body ?? {}) as Partial<InfrastructureChoices>;
    if (!HOSTINGS.includes(body.hosting as HostingOption)) throw new Refusal('VAL-RANGE', 'Choose a hosting option.', 'hosting');
    if (!REGIONS.includes(body.region as RegionOption)) throw new Refusal('VAL-RANGE', 'Choose a region.', 'region');
    if (!DATABASES.includes(body.database as DatabaseOption)) throw new Refusal('VAL-RANGE', 'Choose a database option.', 'database');
    if (!RESILIENCES.includes(body.resilience as ResilienceOption)) throw new Refusal('VAL-RANGE', 'Choose a resilience level.', 'resilience');
    if (!ENVIRONMENTS.includes(body.environments as EnvironmentOption)) throw new Refusal('VAL-RANGE', 'Choose an environment set.', 'environments');
    const advisers = Number(body.advisers);
    const clients = Number(body.clients);
    if (!Number.isInteger(advisers) || advisers < 25 || advisers > 1000) throw new Refusal('VAL-RANGE', 'Choose between 25 and 1,000 advisers.', 'advisers');
    if (!Number.isInteger(clients) || clients < 5000 || clients > 250000) throw new Refusal('VAL-RANGE', 'Choose between 5,000 and 250,000 clients.', 'clients');
    const choices: InfrastructureChoices = {
      hosting: body.hosting as HostingOption,
      region: body.region as RegionOption,
      database: body.database as DatabaseOption,
      advisers,
      clients,
      resilience: body.resilience as ResilienceOption,
      environments: body.environments as EnvironmentOption,
    };
    const next: Db = {
      ...d,
      infra: { version: d.infra.version + 1, choices, updatedBy: me.name, updatedAt: now().toISOString() },
    };
    store.setDoc(DB, next);
    const v = infraView(next, me);
    return new MockResponse(200, v, { ETag: `"${v.version}"` });
  };

  const documentsView = (d: Db, me: RoomCaller): DocumentRoom => ({
    snapshot: ROOM_SNAPSHOT,
    nda: {
      ...d.nda,
      canAccept: access.screenMode(ROOM_SCREENS.documents, me.persona) === 'work' && !d.nda.accepted,
    },
    items: d.documents.map((doc) => ({ ...doc })),
  });

  const getDocuments = (req: MockRequest, store: MockStore) => documentsView(db(store), open(req, store, ROOM_SCREENS.documents));

  const acceptNda = (req: MockRequest, store: MockStore) => {
    const me = open(req, store, ROOM_SCREENS.documents, true);
    const d = db(store);
    checkVersion(req, d.nda.version);
    if (d.nda.accepted) throw new Refusal('ROOM-NDA-STATE', 'The confidentiality agreement is already signed.');
    const body = (req.body ?? {}) as { signerName?: unknown };
    const signerName = typeof body.signerName === 'string' ? body.signerName.trim() : '';
    if (signerName.length < 2) throw new Refusal('VAL-REQ', 'Enter your full name to sign.', 'signerName');
    const next: Db = {
      ...d,
      nda: { ...d.nda, version: d.nda.version + 1, accepted: true, acceptedBy: signerName, acceptedAt: now().toISOString() },
    };
    store.setDoc(DB, next);
    return documentsView(next, me);
  };

  const downloadDocument = (req: MockRequest, store: MockStore): DocumentDownload => {
    open(req, store, ROOM_SCREENS.documents);
    const d = db(store);
    const doc = d.documents.find((x) => x.id === req.params['docId']);
    if (!doc) throw new Refusal('NOT-FOUND', 'That document is not in this room.');
    if (doc.requiresNda && !d.nda.accepted) throw new Refusal('ROOM-NDA-REQUIRED', 'Accept the confidentiality agreement before downloading the security pack.');
    const downloadedAt = now().toISOString();
    const next: Db = {
      ...d,
      documents: d.documents.map((x) => (x.id === doc.id ? { ...x, downloads: x.downloads + 1, lastDownloadedAt: downloadedAt } : x)),
    };
    store.setDoc(DB, next);
    return {
      id: doc.id,
      title: doc.title,
      fileName: doc.fileName,
      contentSummary: `${doc.title}\nPrepared for ${ROOM_HOME.bank}\n\n${doc.summary}\nDownloaded: ${downloadedAt}\n`,
      downloadedAt,
    };
  };

  const streamDocument = (req: MockRequest, store: MockStore): MockResponse => {
    const file = downloadDocument(req, store);
    const blob = new Blob([file.contentSummary], { type: 'text/plain;charset=utf-8' });
    return new MockResponse(200, blob, {
      'Content-Type': 'text/plain;charset=utf-8',
      'Content-Disposition': `attachment; filename="${file.fileName}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    });
  };

  const proposalView = (d: Db, me: RoomCaller): RoomProposal => {
    const scope = scopeOf(d.selection.featureIds);
    const est = estimateInfrastructure(d.infra.choices, d.selection.featureIds);
    const pickedNames = d.selection.featureIds.map((id) => ROOM_FEATURES.find((f) => f.id === id)?.name ?? id);
    const infraSummary = `${HOSTING_LABELS[d.infra.choices.hosting]} in ${REGION_LABELS[d.infra.choices.region]}, ${DB_LABELS[d.infra.choices.database]}, ${d.infra.choices.advisers} advisers`;
    return {
      version: d.proposal.version,
      ref: ROOM_PROPOSAL_DEFAULT.ref,
      status: d.proposal.status,
      validUntil: ROOM_PROPOSAL_DEFAULT.validUntil,
      currency: est.currency,
      summary: ROOM_PROPOSAL_DEFAULT.summary,
      versions: ROOM_PROPOSAL_DEFAULT.versions.map((v, i) => (i === ROOM_PROPOSAL_DEFAULT.versions.length - 1 ? { ...v, yearOneTotal: est.yearOneTotal, weeks: scope.weeks } : v)),
      current: {
        featuresInScope: scope.features,
        optionalPicked: pickedNames,
        weeksToGoLive: scope.weeks,
        infrastructureSummary: infraSummary,
        monthlyHosting: est.monthlyHosting,
        annualPlatform: est.annualPlatform,
        implementationOnce: est.implementationOnce,
        yearOneTotal: est.yearOneTotal,
        phases: ROOM_PROPOSAL_DEFAULT.phases,
        assumptions: ROOM_PROPOSAL_DEFAULT.assumptions,
      },
      ...(d.proposal.changeRequest ? { changeRequest: d.proposal.changeRequest } : {}),
      ...(d.proposal.accepted ? { accepted: d.proposal.accepted } : {}),
      access: {
        decide: access.screenMode(ROOM_SCREENS.proposal, me.persona) === 'work' ? 'edit' : 'read',
        showCommercials: true,
      },
    };
  };

  const getProposal = (req: MockRequest, store: MockStore) => {
    const me = open(req, store, ROOM_SCREENS.proposal);
    const v = proposalView(db(store), me);
    return new MockResponse(200, v, { ETag: `"${v.version}"` });
  };

  const requestProposalChange = (req: MockRequest, store: MockStore) => {
    const me = open(req, store, ROOM_SCREENS.proposal, true);
    const d = db(store);
    checkVersion(req, d.proposal.version);
    if (d.proposal.status === 'accepted') throw new Refusal('ROOM-PROPOSAL-STATE', 'This proposal is already accepted.');
    const body = (req.body ?? {}) as { note?: unknown };
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (!note) throw new Refusal('VAL-REQ', 'Write the change you would like us to make.', 'note');
    const next: Db = {
      ...d,
      proposal: {
        ...d.proposal,
        version: d.proposal.version + 1,
        status: 'change_requested',
        changeRequest: { note, by: me.name, at: now().toISOString() },
      },
    };
    store.setDoc(DB, next);
    const v = proposalView(next, me);
    return new MockResponse(200, v, { ETag: `"${v.version}"` });
  };

  const acceptProposal = (req: MockRequest, store: MockStore) => {
    const me = open(req, store, ROOM_SCREENS.proposal, true);
    const d = db(store);
    checkVersion(req, d.proposal.version);
    if (d.proposal.status === 'accepted') throw new Refusal('ROOM-PROPOSAL-STATE', 'This proposal is already accepted.');
    const body = (req.body ?? {}) as { note?: unknown };
    const note = typeof body.note === 'string' && body.note.trim() ? body.note.trim() : undefined;
    const next: Db = {
      ...d,
      proposal: {
        ...d.proposal,
        version: d.proposal.version + 1,
        status: 'accepted',
        accepted: { by: me.name, at: now().toISOString(), ...(note ? { note } : {}) },
      },
    };
    store.setDoc(DB, next);
    const v = proposalView(next, me);
    return new MockResponse(200, v, { ETag: `"${v.version}"` });
  };

  const sandboxView = (d: Db, me: RoomCaller): RoomSandbox => {
    const inScope = ROOM_FEATURES.filter((f) => f.kind === 'platform' || d.selection.featureIds.includes(f.id)).map((f) => f.name);
    return {
      version: d.sandbox.version,
      status: 'ready',
      progressPct: 100,
      targetDate: '2027-01-20',
      environmentUrl: 'https://ashcombe-eval.sandbox.emach.example',
      region: REGION_LABELS[d.infra.choices.region],
      brandApplied: {
        bankName: d.brand.logoText,
        primaryColor: d.brand.primaryColor,
        accentColor: d.brand.accentColor,
      },
      includedFeatures: inScope,
      stages: ROOM_SANDBOX_STAGES,
      dataPack: { households: 120, portfolios: 340, accounts: 510, instruments: 480 },
      roles: ROOM_SANDBOX_ROLES,
      ...(d.sandbox.lastLaunch ? { lastLaunch: d.sandbox.lastLaunch } : {}),
      access: { launch: access.screenMode(ROOM_SCREENS.sandboxTry, me.persona) === 'work' ? 'edit' : 'read' },
    };
  };

  const getSandbox = (req: MockRequest, store: MockStore) => {
    const me = open(req, store, ROOM_SCREENS.sandboxSetup);
    return sandboxView(db(store), me);
  };

  const launchSandbox = (req: MockRequest, store: MockStore) => {
    const me = open(req, store, ROOM_SCREENS.sandboxTry, true);
    const body = (req.body ?? {}) as { roleId?: unknown };
    const role = ROOM_SANDBOX_ROLES.find((r) => r.id === body.roleId);
    if (!role) throw new Refusal('VAL-UNKNOWN', 'Choose one of the evaluation roles.', 'roleId');
    const d = db(store);
    const next: Db = {
      ...d,
      sandbox: {
        version: d.sandbox.version + 1,
        lastLaunch: { roleId: role.id, roleTitle: role.title, by: me.name, at: now().toISOString() },
      },
    };
    store.setDoc(DB, next);
    return sandboxView(next, me);
  };

  // ------------------------------------------------------------------ guest sign-in

  const sessionOf = (g: GuestRecord): GuestSession => ({
    user: { id: `guest:${g.id}`, name: g.name, email: g.email },
    role: g.role,
    roleTitle: ROOM_ROLE_TITLES[g.role],
    room: { ...ROOM_REF },
    businessDate: ROOM_BUSINESS_DATE,
    screens: [...(access.screens?.(g.role) ?? [])].sort((a, b) => a.screenId.localeCompare(b.screenId)),
  });

  const startSession = (store: MockStore, d: Db, g: GuestRecord, accepted: boolean) => {
    const t = token(d, 's');
    const guests = d.guests.map((x) =>
      x.id === g.id ? { ...x, state: accepted && x.state === 'INVITED' ? ('ACTIVE' as const) : x.state, lastSeenAt: now().toISOString() } : x,
    );
    store.setDoc(DB, { ...d, seq: d.seq + 1, guests, sessions: [...d.sessions, { token: t, guestId: g.id, revoked: false }] });
    return { token: t, session: sessionOf(g) };
  };

  const acceptInvite = (req: MockRequest, store: MockStore) => {
    const raw = (req.body as { token?: unknown } | null)?.token;
    if (typeof raw !== 'string' || !raw.trim()) throw new Refusal('VAL-REQ', 'Open the room from the link in your email.', 'token');
    const d = db(store);
    const inv = d.invites.find((i) => i.token === raw.trim());
    const g = inv ? d.guests.find((x) => x.id === inv.guestId) : undefined;
    if (!inv || !g) throw new Refusal('NOT-FOUND', 'We do not recognise this link. Open the room from the latest email we sent you.');
    if (inv.revoked || g.state === 'REMOVED') {
      throw new Refusal('ROOM-INVITE-REVOKED', `This link no longer opens the room. Ask ${g.invitedBy} for a new one.`, 'token');
    }
    if (guestStatus(g, today) === 'expired') {
      const ended = g.linkExpiresOn < today ? g.linkExpiresOn : addDays(today, -1);
      throw new Refusal('ROOM-INVITE-EXPIRED', `This link expired on ${sayDate(ended)}. Ask ${g.invitedBy} for a new one.`, 'token');
    }
    return startSession(store, d, g, true);
  };

  const demoSignIn = (req: MockRequest, store: MockStore) => {
    const login = (req.body as { login?: unknown } | null)?.login;
    if (typeof login !== 'string' || !login.trim()) throw new Refusal('VAL-REQ', 'Say which demo guest to sign in as.', 'login');
    const d = db(store);
    const g = d.guests.find((x) => x.demoLogin === login.trim().toLowerCase());
    if (!g) throw new Refusal('AUTH-INVALID', 'That demo guest cannot sign in.');
    const st = guestStatus(g, today);
    if (st === 'expired' || st === 'removed') throw new Refusal('AUTH-INVALID', ENDED);
    return startSession(store, d, g, false);
  };

  const getGuestSession = (req: MockRequest, store: MockStore) => {
    const seat = seatOf(req, store);
    if (!seat || !seat.guest) throw new Refusal('AUTH-REQUIRED', 'Please sign in again.');
    const st = guestStatus(seat.guest, today);
    if (st === 'expired' || st === 'removed') throw new Refusal('AUTH-INVALID', ENDED);
    return sessionOf(seat.guest);
  };

  const signOut = (req: MockRequest, store: MockStore) => {
    const seat = seatOf(req, store);
    if (!seat) throw new Refusal('AUTH-REQUIRED', 'Please sign in again.');
    const t = bearer(req);
    const d = db(store);
    store.setDoc(DB, { ...d, sessions: d.sessions.map((s) => (s.token === t ? { ...s, revoked: true } : s)) });
    return new MockResponse(204, null);
  };

  const gs = `${apiBasePath}/guest-session`;
  return [
    { method: 'GET', path: base, operationId: 'getRoom', handle: guard(getRoom) },
    { method: 'GET', path: `${base}/requirements`, operationId: 'listRoomRequirements', handle: guard(listRequirements) },
    { method: 'GET', path: `${base}/journeys`, operationId: 'listRoomJourneys', handle: guard(listJourneys) },
    { method: 'GET', path: `${base}/features`, operationId: 'getRoomFeatures', handle: guard(getFeatures) },
    { method: 'PUT', path: `${base}/features/selection`, operationId: 'updateRoomSelection', handle: guard(updateSelection) },
    { method: 'GET', path: `${base}/questions`, operationId: 'listRoomQuestions', handle: guard(listQuestions) },
    { method: 'POST', path: `${base}/questions`, operationId: 'askRoomQuestion', handle: guard(askQuestion) },
    { method: 'GET', path: `${base}/plan`, operationId: 'getRoomPlan', handle: guard(getPlan) },
    { method: 'POST', path: `${base}/plan/steps/:stepId/actions/complete`, operationId: 'completePlanStep', handle: guard(tick(true)) },
    { method: 'POST', path: `${base}/plan/steps/:stepId/actions/reopen`, operationId: 'reopenPlanStep', handle: guard(tick(false)) },
    { method: 'GET', path: `${base}/capabilities`, operationId: 'getRoomCapabilities', handle: guard(getCapabilities) },
    { method: 'GET', path: `${base}/brand`, operationId: 'getRoomBrand', handle: guard(getBrand) },
    { method: 'PUT', path: `${base}/brand`, operationId: 'updateRoomBrand', handle: guard(updateBrand) },
    { method: 'GET', path: `${base}/infrastructure`, operationId: 'getRoomInfrastructure', handle: guard(getInfrastructure) },
    { method: 'PUT', path: `${base}/infrastructure`, operationId: 'updateRoomInfrastructure', handle: guard(updateInfrastructure) },
    { method: 'GET', path: `${base}/documents`, operationId: 'getRoomDocuments', handle: guard(getDocuments) },
    { method: 'POST', path: `${base}/documents/nda/actions/accept`, operationId: 'acceptRoomNda', handle: guard(acceptNda) },
    { method: 'GET', path: `${base}/documents/:docId/content`, operationId: 'streamRoomDocument', handle: guard(streamDocument) },
    { method: 'POST', path: `${base}/documents/:docId/actions/download`, operationId: 'downloadRoomDocument', handle: guard(downloadDocument) },
    { method: 'GET', path: `${base}/proposal`, operationId: 'getRoomProposal', handle: guard(getProposal) },
    { method: 'POST', path: `${base}/proposal/actions/request-change`, operationId: 'requestProposalChange', handle: guard(requestProposalChange) },
    { method: 'POST', path: `${base}/proposal/actions/accept`, operationId: 'acceptProposal', handle: guard(acceptProposal) },
    { method: 'GET', path: `${base}/sandbox`, operationId: 'getRoomSandbox', handle: guard(getSandbox) },
    { method: 'POST', path: `${base}/sandbox/actions/launch`, operationId: 'launchRoomSandbox', handle: guard(launchSandbox) },
    { method: 'POST', path: `${gs}/actions/accept-invite`, operationId: 'acceptRoomInvite', handle: guard(acceptInvite) },
    { method: 'POST', path: `${gs}/actions/demo-sign-in`, operationId: 'guestDemoSignIn', handle: guard(demoSignIn) },
    { method: 'GET', path: gs, operationId: 'getGuestSession', handle: guard(getGuestSession) },
    { method: 'POST', path: `${gs}/actions/sign-out`, operationId: 'guestSignOut', handle: guard(signOut) },
  ];
}

/** Ticks or unticks one step and moves the plan's version; the same for both sides. */
function tickStep(d: Db, step: PlanStepRecord, done: boolean, by: string, at: Date): Db {
  const nextStep: PlanStepRecord = done
    ? { ...step, done: true, doneBy: by, doneAt: at.toISOString() }
    : { id: step.id, title: step.title, side: step.side, owner: step.owner, due: step.due, done: false };
  return { ...d, plan: { version: d.plan.version + 1, steps: d.plan.steps.map((s) => (s.id === step.id ? nextStep : s)) } };
}

/** The room behind a token issued by this stand-in, for the deal room's own session handler. */
export function roomGuestOfToken(store: MockStore, authorization: string | null): { name: string; persona: string; id: number } | null {
  const t = (authorization ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!t.startsWith('room.')) return null;
  const d = db(store);
  const s = d.sessions.find((x) => x.token === t && !x.revoked);
  const g = s ? d.guests.find((x) => x.id === s.guestId) : undefined;
  return g ? { name: g.name, persona: g.role, id: g.id } : null;
}

// ===================================================================== the seller's side (studio)

export function roomSellerMockHandlersFor(apiBasePath: string, access: SellerMockAccess, now: () => Date): MockHandler[] {
  const base = `${apiBasePath}/deal-rooms`;
  const today = ROOM_BUSINESS_DATE;
  const team = new Set(BID_DEMO.bid.team);

  type Me = { login: string; name: string; roles: readonly string[] };

  const signedIn = (req: MockRequest): Me => {
    const me = access.caller(req);
    if (!me) throw new Refusal('AUTH-REQUIRED', 'Sign in first.');
    return me;
  };

  /** The roles the person acts in on this room: theirs when they are on the room's deal team. */
  const rolesOn = (me: Me) => (team.has(me.login) ? me.roles : []);

  const open = (req: MockRequest, screen: string, write = false): Me => {
    const me = signedIn(req);
    if (req.params['roomId'] !== ROOM_ID) throw new Refusal('NOT-FOUND', 'There is no such room.');
    const modes = access.screenModes(screen, rolesOn(me));
    if (!modes.length) throw new Refusal('ACCESS-SCREEN', 'None of your roles opens this page.');
    if (write && !modes.includes('work')) throw new Refusal('ACCESS-SCREEN', 'Your roles read this page only.');
    return me;
  };

  const guard = (fn: (req: MockRequest, store: MockStore) => unknown) => (req: MockRequest, ctx: { store: MockStore }) => {
    try {
      return fn(req, ctx.store);
    } catch (e) {
      if (e instanceof Refusal) return problemOf(req, e);
      throw e;
    }
  };

  const etag = (body: { version: number }, status = 200, extra: Record<string, string> = {}) => new MockResponse(status, body, { ETag: `"${body.version}"`, ...extra });
  const issuedEtag = <T extends { guest: { version: number } }>(body: T, status = 200) => new MockResponse(status, body, { ETag: `"${body.guest.version}"` });

  const listRooms = (req: MockRequest, store: MockStore) => {
    const me = signedIn(req);
    if (!access.screenModes(SELLER_SCREENS.access, me.roles).length) throw new Refusal('ACCESS-SCREEN', 'None of your roles opens this page.');
    const d = db(store);
    const mine = access.screenModes(SELLER_SCREENS.access, rolesOn(me)).length > 0;
    return {
      items: mine
        ? [{
            ...ROOM_REF,
            snapshot: d.snapshot,
            guests: d.guests.filter((g) => g.state !== 'REMOVED').length,
            waiting: d.questions.filter((q) => !q.answer).length,
          }]
        : [],
    };
  };

  const guestList = (store: MockStore): GuestList => {
    const d = db(store);
    return {
      room: { ...ROOM_REF },
      businessDate: today,
      roles: GUEST_ROLE_CODES.map((code) => ({ code, title: ROOM_ROLE_TITLES[code] })),
      defaults: { linkDays: ROOM_LINK_DAYS, warnDays: ROOM_LINK_WARN_DAYS },
      items: d.guests.map((g) => guestView(g, today)),
    };
  };

  const listGuests = (req: MockRequest, store: MockStore) => {
    open(req, SELLER_SCREENS.access);
    return guestList(store);
  };

  /** Reads and checks an invite's details; the email is kept as written, compared without case. */
  const draftOf = (req: MockRequest, d: Db) => {
    const b = (req.body ?? {}) as { name?: unknown; email?: unknown; role?: unknown; linkDays?: unknown };
    const name = typeof b.name === 'string' ? b.name.trim() : '';
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    if (!name) throw new Refusal('VAL-REQ', 'Write their name.', 'name');
    if (name.length > 200) throw new Refusal('VAL-LEN', 'Keep the name under 200 characters.', 'name');
    if (!email) throw new Refusal('VAL-REQ', 'Write their work email.', 'email');
    if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Refusal('VAL-FMT', 'That does not look like an email address.', 'email');
    if (!GUEST_ROLE_CODES.includes(b.role as GuestRole)) throw new Refusal('VAL-RANGE', 'Choose their role on the prospect team.', 'role');
    let days: number;
    try {
      days = linkDays(b.linkDays);
    } catch {
      throw new Refusal('VAL-RANGE', 'Choose between 1 and 60 days.', 'linkDays');
    }
    const taken = d.guests.find((g) => g.email === email && g.state !== 'REMOVED');
    if (taken) throw new Refusal('ROOM-GUEST-EXISTS', `${taken.name} already has a seat in this room. Reissue their link instead.`, 'email');
    return { name, email, role: b.role as GuestRole, days };
  };

  const previewOf = (me: Me, x: { name: string; email: string; role: GuestRole; days: number }): InvitePreview => {
    const until = addDays(today, x.days);
    return {
      to: `${x.name} <${x.email}>`,
      subject: `Your deal room: ${ROOM_HOME.title}`,
      body: [
        `Dear ${x.name.split(/\s+/)[0]},`,
        `${me.name} has invited you to the ${ROOM_HOME.bank} deal room, as ${ROOM_ROLE_TITLES[x.role]}.`,
        'It holds what we heard from you, our answers to your requirements and the plan we agreed. You will see the pages for your role.',
        `Your personal link works until ${sayDate(until)}. Please do not forward it: it opens the room as you.`,
        me.name,
      ],
      linkExpiresOn: until,
    };
  };

  const preview = (req: MockRequest, store: MockStore) => {
    const me = open(req, SELLER_SCREENS.access, true);
    return previewOf(me, draftOf(req, db(store)));
  };

  const issue = (d: Db, guestId: number) => {
    const t = token(d, 'i');
    return { t, invites: [...d.invites.map((i) => (i.guestId === guestId ? { ...i, revoked: true } : i)), { token: t, guestId, revoked: false }] };
  };

  const invite = (req: MockRequest, store: MockStore) => {
    const me = open(req, SELLER_SCREENS.access, true);
    const d = db(store);
    const key = req.headers.get('Idempotency-Key') ?? undefined;
    const again = key ? d.guests.find((g) => g.key === key) : undefined;
    if (again) {
      const tok = d.invites.find((i) => i.guestId === again.id && !i.revoked)?.token ?? '';
      return issuedEtag({ guest: guestView(again, today), invite: { link: `${ROOM_LINK_BASE}?token=${tok}`, expiresOn: again.linkExpiresOn } }, 201);
    }
    const x = draftOf(req, d);
    // A removed person invited again takes their old seat back (one seat per email in a room), as the service does.
    const old = d.guests.find((y) => y.email === x.email && y.state === 'REMOVED');
    const g = {
      id: old?.id ?? d.guests.reduce((n, y) => Math.max(n, y.id), 0) + 1,
      name: x.name, email: x.email, role: x.role, state: 'INVITED' as const, linkExpiresOn: addDays(today, x.days),
      invitedBy: me.name, invitedAt: now().toISOString(), version: old ? old.version + 1 : 1, ...(key ? { key } : {}),
    };
    const { t, invites } = issue(d, g.id);
    const guests = old ? d.guests.map((y) => (y.id === old.id ? g : y)) : [...d.guests, g];
    store.setDoc(DB, { ...d, seq: d.seq + 1, guests, invites });
    return issuedEtag({ guest: guestView(g, today), invite: { link: `${ROOM_LINK_BASE}?token=${t}`, expiresOn: g.linkExpiresOn } }, 201);
  };

  /** One seat, at the version the seller saw. */
  const seat = (req: MockRequest, d: Db) => {
    const id = Number(req.params['guestId']);
    const g = d.guests.find((x) => x.id === id);
    if (!g) throw new Refusal('NOT-FOUND', 'That person is not on this room.');
    const expected = ifMatchVersion(req);
    if (expected !== undefined && expected !== g.version) throw new Refusal('VERSION-STALE', STALE);
    return g;
  };

  const change = (store: MockStore, d: Db, g: GuestRecord, patch: Partial<GuestRecord>, revokeLinks: boolean, endSessions: boolean): Db => {
    const next: Db = {
      ...d,
      guests: d.guests.map((x) => (x.id === g.id ? { ...x, ...patch, version: x.version + 1 } : x)),
      invites: revokeLinks ? d.invites.map((i) => (i.guestId === g.id ? { ...i, revoked: true } : i)) : d.invites,
      sessions: endSessions ? d.sessions.map((s) => (s.guestId === g.id ? { ...s, revoked: true } : s)) : d.sessions,
    };
    store.setDoc(DB, next);
    return next;
  };

  const viewOf = (d: Db, id: number) => guestView(d.guests.find((x) => x.id === id)!, today);

  const extend = (req: MockRequest, store: MockStore) => {
    open(req, SELLER_SCREENS.access, true);
    const d = db(store);
    const g = seat(req, d);
    if (g.state === 'REMOVED') throw new Refusal('ROOM-GUEST-STATE', 'This person was removed. Invite them again if they need access.');
    const days = linkDays((req.body as { days?: unknown } | null)?.days);
    const from = guestStatus(g, today) === 'expired' ? today : g.linkExpiresOn;
    const next = change(store, d, g, { linkExpiresOn: addDays(from, days), state: g.state === 'EXPIRED' ? (g.lastSeenAt ? 'ACTIVE' : 'INVITED') : g.state }, false, false);
    return etag(viewOf(next, g.id));
  };

  const expire = (req: MockRequest, store: MockStore) => {
    open(req, SELLER_SCREENS.access, true);
    const d = db(store);
    const g = seat(req, d);
    const st = guestStatus(g, today);
    if (st !== 'active' && st !== 'invited') throw new Refusal('ROOM-GUEST-STATE', st === 'removed' ? 'This person was removed.' : 'This link has already ended.');
    // Ends today: the link stops at once, and so does every session opened with it.
    const next = change(store, d, g, { linkExpiresOn: addDays(today, -1) }, false, true);
    return etag(viewOf(next, g.id));
  };

  const reissue = (req: MockRequest, store: MockStore) => {
    open(req, SELLER_SCREENS.access, true);
    const d = db(store);
    const g = seat(req, d);
    if (g.state === 'REMOVED') throw new Refusal('ROOM-GUEST-STATE', 'This person was removed. Invite them again if they need access.');
    const days = linkDays((req.body as { days?: unknown } | null)?.days);
    const { t, invites } = issue(d, g.id);
    const until = addDays(today, days);
    const next: Db = {
      ...d,
      seq: d.seq + 1,
      invites,
      // Sessions opened with an earlier link end too: a reissue is how a forwarded link is cut off.
      sessions: d.sessions.map((s) => (s.guestId === g.id ? { ...s, revoked: true } : s)),
      guests: d.guests.map((x) => (x.id === g.id ? { ...x, linkExpiresOn: until, state: x.state === 'EXPIRED' ? (x.lastSeenAt ? 'ACTIVE' : 'INVITED') : x.state, version: x.version + 1 } : x)),
    };
    store.setDoc(DB, next);
    return issuedEtag({ guest: viewOf(next, g.id), invite: { link: `${ROOM_LINK_BASE}?token=${t}`, expiresOn: until } });
  };

  const remove = (req: MockRequest, store: MockStore) => {
    open(req, SELLER_SCREENS.access, true);
    const d = db(store);
    const g = seat(req, d);
    if (g.state === 'REMOVED') throw new Refusal('ROOM-GUEST-STATE', 'This person was removed.');
    const next = change(store, d, g, { state: 'REMOVED' }, true, true);
    return etag(viewOf(next, g.id));
  };

  // ------------------------------------------------------------------ questions

  const sellerQuestion = (q: Db['questions'][number], works: boolean): SellerQuestion => ({
    ...questionView(q),
    version: q.version,
    access: { answer: works && !q.answer ? 'edit' : 'read' },
  });

  /** Waiting first, oldest first (first asked, first answered); then answered, newest first. */
  const order = (a: Db['questions'][number], b: Db['questions'][number]) =>
    Number(!!a.answer) - Number(!!b.answer) ||
    (a.answer ? b.askedAt.localeCompare(a.askedAt) || b.id - a.id : a.askedAt.localeCompare(b.askedAt) || a.id - b.id);

  const listSellerQuestions = (req: MockRequest, store: MockStore): SellerQuestionList => {
    const me = open(req, ROOM_SCREENS.questions);
    const works = access.screenModes(ROOM_SCREENS.questions, rolesOn(me)).includes('work');
    const qs = [...db(store).questions].sort(order);
    return { room: { ...ROOM_REF }, items: qs.map((q) => sellerQuestion(q, works)), waiting: qs.filter((q) => !q.answer).length, total: qs.length };
  };

  const answer = (req: MockRequest, store: MockStore) => {
    const me = open(req, ROOM_SCREENS.questions, true);
    const d = db(store);
    const id = Number(req.params['questionId']);
    const q = d.questions.find((x) => x.id === id);
    if (!q) throw new Refusal('NOT-FOUND', 'That question is not in this room.');
    const expected = ifMatchVersion(req);
    if (expected !== undefined && expected !== q.version) throw new Refusal('VERSION-STALE', STALE);
    const raw = (req.body as { text?: unknown } | null)?.text;
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (!text) throw new Refusal('VAL-REQ', 'Write your answer.', 'text');
    if (text.length > MAX_ANSWER) throw new Refusal('VAL-LEN', `Keep the answer under ${MAX_ANSWER} characters.`, 'text');
    if (q.answer) throw new Refusal('ROOM-QUESTION-STATE', 'This question already has an answer.');
    const next = { ...q, answer: { text, by: { name: me.name, role: ourRole(me.name) }, at: now().toISOString() }, version: q.version + 1 };
    store.setDoc(DB, { ...d, questions: d.questions.map((x) => (x.id === id ? next : x)) });
    return etag(sellerQuestion(next, true));
  };

  // ------------------------------------------------------------------ our side of the plan

  const sellerPlan = (d: Db, works: boolean): Plan => ({
    version: d.plan.version,
    businessDate: ROOM_BUSINESS_DATE,
    steps: d.plan.steps.map(({ stepVersion: _v, ...s }) => ({ ...s, canTick: works && s.side === 'intellect' })),
  });

  const getSellerPlan = (req: MockRequest, store: MockStore) => {
    const me = open(req, ROOM_SCREENS.plan);
    return sellerPlan(db(store), access.screenModes(ROOM_SCREENS.plan, rolesOn(me)).includes('work'));
  };

  const sellerTick = (done: boolean) => (req: MockRequest, store: MockStore) => {
    const me = open(req, ROOM_SCREENS.plan, true);
    const d = db(store);
    const step = d.plan.steps.find((s) => s.id === req.params['stepId']);
    if (!step) throw new Refusal('NOT-FOUND', 'That step is not in this plan.');
    if (step.side !== 'intellect') throw new Refusal('ROOM-STEP-OWNER', 'The bank ticks its own steps.');
    const expected = ifMatchVersion(req);
    if (expected !== undefined && expected !== d.plan.version) throw new Refusal('VERSION-STALE', STALE);
    if (step.done === done) throw new Refusal('ROOM-STEP-STATE', done ? 'This step is already done.' : 'This step is still open.');
    const next = tickStep(d, step, done, me.name, now());
    store.setDoc(DB, next);
    return sellerPlan(next, true);
  };

  // ------------------------------------------------------------------ publish

  const publish = (req: MockRequest, store: MockStore) => {
    open(req, SELLER_SCREENS.publish, true);
    const d = db(store);
    const snapshot = { version: d.snapshot.version + 1, publishedAt: now().toISOString() };
    store.setDoc(DB, { ...d, snapshot });
    return { snapshot };
  };

  const r = `${base}/:roomId`;
  return [
    { method: 'GET', path: base, operationId: 'listSellerRooms', handle: guard(listRooms) },
    { method: 'GET', path: `${r}/guests`, operationId: 'listRoomGuests', handle: guard(listGuests) },
    { method: 'POST', path: `${r}/guests/actions/preview`, operationId: 'previewRoomInvite', handle: guard(preview) },
    { method: 'POST', path: `${r}/guests`, operationId: 'inviteRoomGuest', handle: guard(invite) },
    { method: 'POST', path: `${r}/guests/:guestId/actions/extend`, operationId: 'extendRoomGuest', handle: guard(extend) },
    { method: 'POST', path: `${r}/guests/:guestId/actions/expire`, operationId: 'expireRoomGuest', handle: guard(expire) },
    { method: 'POST', path: `${r}/guests/:guestId/actions/reissue`, operationId: 'reissueRoomGuest', handle: guard(reissue) },
    { method: 'POST', path: `${r}/guests/:guestId/actions/remove`, operationId: 'removeRoomGuest', handle: guard(remove) },
    { method: 'GET', path: `${r}/questions`, operationId: 'listSellerQuestions', handle: guard(listSellerQuestions) },
    { method: 'POST', path: `${r}/questions/:questionId/actions/answer`, operationId: 'answerRoomQuestion', handle: guard(answer) },
    { method: 'GET', path: `${r}/plan`, operationId: 'getSellerPlan', handle: guard(getSellerPlan) },
    { method: 'POST', path: `${r}/plan/steps/:stepId/actions/complete`, operationId: 'completeOurPlanStep', handle: guard(sellerTick(true)) },
    { method: 'POST', path: `${r}/plan/steps/:stepId/actions/reopen`, operationId: 'reopenOurPlanStep', handle: guard(sellerTick(false)) },
    { method: 'POST', path: `${r}/actions/publish`, operationId: 'publishRoom', handle: guard(publish) },
  ];
}
