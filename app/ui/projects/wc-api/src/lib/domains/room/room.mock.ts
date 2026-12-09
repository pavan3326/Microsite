/**
 * The deal room stand-in (`contracts/deal-room.yaml`, 23 operations), for building the room before the Room API exists.
 * The Room API implements the contract later; when the two disagree, the contract is right and this file changes.
 *
 * Checks, in order: a usable sign-in (401), the guest's own room (404 otherwise, existence not disclosed), the screen
 * policy for the guest's role (403 ACCESS-SCREEN with no access, 403 ROOM-READ-ONLY on a write to a read page), the
 * version (412), then the input (422) and the state (409).
 *
 * The snapshot (room, requirements, journeys, catalogue) is fixed; only the selection, questions and plan live in the
 * store, so "Reset demo data" puts them back.
 */
import type { MockStore } from '../../mock/mock-store';
import { MockHandler, MockRequest, MockResponse } from '../../mock/mock-types';
import { ifMatchVersion } from '../../mock/mock-helpers';
import { bankScale } from './room.publish';
import type {
  BrandProfile, BrandUpdate, CapabilityMap, DatabaseOption, DocumentDownload, DocumentRoom, EnvironmentOption,
  FeatureBoard, HostingOption, InfrastructureChoices, InfrastructureEstimate, InfrastructurePlan, Plan,
  ProposalStatus, QuestionTopic, RegionOption, RequirementArea, RequirementList, ResilienceOption, Room,
  RoomDocument, RoomProposal, RoomQuestion, RoomSandbox,
} from './room.models';
import { QUESTION_TOPICS } from './room.models';
import {
  PlanStepRecord, QuestionRecord, ROOM_BASE_WEEKS, ROOM_BRAND_DEFAULT, ROOM_BRAND_PALETTES, ROOM_BUSINESS_DATE,
  ROOM_CAPABILITY_DOMAINS, ROOM_DOCUMENTS_DEFAULT, ROOM_FEATURE_GROUPS, ROOM_FEATURES, ROOM_HOME, ROOM_ID,
  ROOM_INFRA_DEFAULT, ROOM_JOURNEYS, ROOM_NDA_DEFAULT, ROOM_OPPORTUNITY, ROOM_PLAN, ROOM_PROPOSAL_DEFAULT,
  ROOM_QUESTIONS, ROOM_REQUIREMENTS, ROOM_SANDBOX_ROLES, ROOM_SANDBOX_STAGES, ROOM_SELECTION, ROOM_SNAPSHOT,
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

/** The guest, as the Room API resolves them from a verified invite token. */
export interface RoomCaller {
  readonly name: string;
  /** The buying-team role: PBE, PSP, PIT or PPR. */
  readonly persona: string;
  /** Written for the guest, e.g. "Business evaluator". */
  readonly roleTitle: string;
  readonly roomId: string;
}

export interface RoomMockAccess {
  caller(req: MockRequest): RoomCaller | null;
  /** The role's mode on a room screen from the screen policy, or null when it has none. */
  screenMode(screenId: string, persona: string): 'work' | 'review' | 'read' | null;
}

const MAX_QUESTION = 2000;
const STATUS_TEXT: Record<number, string> = { 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict', 412: 'Precondition Failed', 422: 'Unprocessable Entity' };
const CODE_STATUS: Record<string, number> = {
  'AUTH-REQUIRED': 401, 'ACCESS-SCREEN': 403, 'ROOM-READ-ONLY': 403, 'ROOM-STEP-OWNER': 403, 'ROOM-NDA-REQUIRED': 403,
  'NOT-FOUND': 404, 'ROOM-STEP-STATE': 409, 'ROOM-NDA-STATE': 409, 'ROOM-PROPOSAL-STATE': 409, 'VERSION-STALE': 412,
  'VAL-REQ': 422, 'VAL-LEN': 422, 'VAL-RANGE': 422, 'VAL-UNKNOWN': 422, 'ROOM-REQUIRES': 422,
};
const DB = 'room-db';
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

function problemOf(req: MockRequest, e: Refusal): MockResponse {
  const status = CODE_STATUS[e.code] ?? 500;
  return new MockResponse(
    status,
    {
      type: `https://dealstudio.example/problems/${e.code.toLowerCase()}`,
      title: STATUS_TEXT[status] ?? 'Error',
      status,
      detail: e.message,
      instance: req.path,
      errors: [{ code: e.code, message: e.message, ...(e.field ? { field: e.field } : {}), ...(e.params ? { params: e.params } : {}) }],
    },
    { 'Content-Type': 'application/problem+json' },
  );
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
  readonly selection: { featureIds: readonly string[]; version: number; updatedBy?: string; updatedAt?: string };
  readonly plan: { version: number; steps: readonly PlanStepRecord[] };
  readonly questions: readonly QuestionRecord[];
  readonly brand: BrandRecord;
  readonly infra: InfraRecord;
  readonly nda: NdaRecord;
  readonly documents: readonly RoomDocument[];
  readonly proposal: ProposalRecord;
  readonly sandbox: SandboxRecord;
}

function db(store: MockStore): Db {
  return store.getDoc<Db>(DB, () => ({
    selection: { ...ROOM_SELECTION },
    plan: { ...ROOM_PLAN },
    questions: [...ROOM_QUESTIONS],
    brand: { ...ROOM_BRAND_DEFAULT },
    infra: { ...ROOM_INFRA_DEFAULT, choices: { ...ROOM_INFRA_DEFAULT.choices } },
    nda: { ...ROOM_NDA_DEFAULT, terms: [...ROOM_NDA_DEFAULT.terms] },
    documents: ROOM_DOCUMENTS_DEFAULT.map((d) => ({ ...d })),
    proposal: { version: ROOM_PROPOSAL_DEFAULT.version, status: ROOM_PROPOSAL_DEFAULT.status },
    sandbox: { version: 1 },
  }));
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

/** Every feature a picked one needs, transitively, that is optional and not yet picked. */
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

export function roomMockHandlersFor(apiBasePath: string, access: RoomMockAccess, now: () => Date): MockHandler[] {
  const base = `${apiBasePath}/rooms/:roomId`;

  /** The caller in their own room with a mode on the screen; refuses otherwise. */
  const open = (req: MockRequest, screen: string, write = false): RoomCaller => {
    const me = access.caller(req);
    if (!me) throw new Refusal('AUTH-REQUIRED', 'Please sign in again.');
    if (req.params['roomId'] !== me.roomId || me.roomId !== ROOM_ID) throw new Refusal('NOT-FOUND', 'This room is not available to you.');
    const mode = access.screenMode(screen, me.persona);
    if (!mode) throw new Refusal('ACCESS-SCREEN', 'This page is not part of your invitation.');
    if (write && mode !== 'work') throw new Refusal('ROOM-READ-ONLY', 'You can read this page, but changes are made by a colleague.');
    return me;
  };

  const checkVersion = (req: MockRequest, version: number) => {
    const expected = ifMatchVersion(req);
    if (expected !== undefined && expected !== version) throw new Refusal('VERSION-STALE', 'A colleague changed this a moment ago. We have loaded the latest.');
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
      steps: d.plan.steps.map((s) => ({ ...s, canTick: works && s.side === 'bank' })),
    };
  };

  const boardView = (d: Db, me: RoomCaller): FeatureBoard => ({
    snapshot: ROOM_SNAPSHOT,
    groups: ROOM_FEATURE_GROUPS.map((g) => ({ ...g })),
    items: ROOM_FEATURES.map((f) => ({ ...f, covers: onlyShared(f.covers) })),
    selection: { ...d.selection },
    scope: scopeOf(d.selection.featureIds),
    access: { selection: access.screenMode(ROOM_SCREENS.features, me.persona) === 'work' ? 'edit' : 'read' },
  });

  const questionView = (q: QuestionRecord): RoomQuestion => ({ ...q, status: q.answer ? 'answered' : 'waiting' });

  const getRoom = (req: MockRequest, store: MockStore): Room => {
    open(req, ROOM_SCREENS.home);
    const next = db(store).plan.steps.find((s) => !s.done);
    return {
      ...ROOM_HOME,
      snapshot: ROOM_SNAPSHOT,
      ...(next ? { nextStep: { id: next.id, title: next.title, due: next.due, side: next.side, owner: next.owner } } : {}),
    };
  };

  const listRequirements = (req: MockRequest): RequirementList => {
    const me = open(req, ROOM_SCREENS.requirements);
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
      snapshot: ROOM_SNAPSHOT,
      scale,
      summary: { total: mine.length, byCode: scale.map((c) => ({ ...c, count: mine.filter((r) => r.code === c.code).length })) },
      areas: areasFor(me.persona),
      items,
      total: items.length,
    };
  };

  const listJourneys = (req: MockRequest) => {
    open(req, ROOM_SCREENS.journeys);
    return {
      snapshot: ROOM_SNAPSHOT,
      opportunity: ROOM_OPPORTUNITY,
      items: ROOM_JOURNEYS.map((j) => ({ ...j, requirements: onlyShared(j.requirements) })),
    };
  };

  const withEtag = <T extends { selection: { version: number } }>(b: T) => new MockResponse(200, b, { ETag: `"${b.selection.version}"` });

  const getFeatures = (req: MockRequest, store: MockStore) => withEtag(boardView(db(store), open(req, ROOM_SCREENS.features)));

  const updateSelection = (req: MockRequest, store: MockStore) => {
    const me = open(req, ROOM_SCREENS.features, true);
    const d = db(store);
    const body = (req.body ?? {}) as { featureIds?: unknown; version?: unknown };
    // If-Match, or `version` in the body when no header came; neither means "apply to the current version".
    const expected = ifMatchVersion(req) ?? (typeof body.version === 'number' ? body.version : undefined);
    if (expected !== undefined && expected !== d.selection.version) throw new Refusal('VERSION-STALE', 'A colleague changed this a moment ago. We have loaded the latest.');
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
    open(req, ROOM_SCREENS.questions);
    const items = [...db(store).questions].sort((a, b) => b.askedAt.localeCompare(a.askedAt) || b.id - a.id).map(questionView);
    return { items, total: items.length };
  };

  const askQuestion = (req: MockRequest, store: MockStore) => {
    const me = open(req, ROOM_SCREENS.questions, true);
    const body = (req.body ?? {}) as { text?: unknown; topic?: unknown };
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) throw new Refusal('VAL-REQ', 'Write your question.', 'text');
    if (text.length > MAX_QUESTION) throw new Refusal('VAL-LEN', `Keep your question under ${MAX_QUESTION} characters.`, 'text');
    if (!QUESTION_TOPICS.includes(body.topic as QuestionTopic)) throw new Refusal('VAL-RANGE', 'Choose what your question is about.', 'topic');
    const d = db(store);
    const q: QuestionRecord = {
      id: d.questions.reduce((n, x) => Math.max(n, x.id), 0) + 1,
      topic: body.topic as QuestionTopic,
      text,
      askedBy: { name: me.name, role: me.roleTitle },
      askedAt: now().toISOString(),
    };
    store.setDoc(DB, { ...d, questions: [...d.questions, q] });
    return new MockResponse(201, questionView(q), { Location: `${apiBasePath}/rooms/${ROOM_ID}/questions/${q.id}` });
  };

  const getPlan = (req: MockRequest, store: MockStore) => planView(db(store), open(req, ROOM_SCREENS.plan));

  const tick = (done: boolean) => (req: MockRequest, store: MockStore) => {
    const me = open(req, ROOM_SCREENS.plan, true);
    const d = db(store);
    const step = d.plan.steps.find((s) => s.id === req.params['stepId']);
    if (!step) throw new Refusal('NOT-FOUND', 'That step is not in your plan.');
    if (step.side !== 'bank') throw new Refusal('ROOM-STEP-OWNER', 'We tick our own steps. Ask us if one looks stuck.');
    checkVersion(req, d.plan.version);
    if (step.done === done) throw new Refusal('ROOM-STEP-STATE', done ? 'This step is already done.' : 'This step is still open.');
    const nextStep: PlanStepRecord = done
      ? { ...step, done: true, doneBy: me.name, doneAt: now().toISOString() }
      : { id: step.id, title: step.title, side: step.side, owner: step.owner, due: step.due, done: false };
    const next: Db = { ...d, plan: { version: d.plan.version + 1, steps: d.plan.steps.map((s) => (s.id === step.id ? nextStep : s)) } };
    store.setDoc(DB, next);
    return planView(next, me);
  };

  const getCapabilities = (req: MockRequest): CapabilityMap => {
    open(req, ROOM_SCREENS.capabilities);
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
    const me = open(req, ROOM_SCREENS.brand);
    const v = brandView(db(store), me);
    return new MockResponse(200, v, { ETag: `"${v.version}"` });
  };

  const updateBrand = (req: MockRequest, store: MockStore) => {
    const me = open(req, ROOM_SCREENS.brand, true);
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
    const me = open(req, ROOM_SCREENS.infrastructure);
    const v = infraView(db(store), me);
    return new MockResponse(200, v, { ETag: `"${v.version}"` });
  };

  const updateInfrastructure = (req: MockRequest, store: MockStore) => {
    const me = open(req, ROOM_SCREENS.infrastructure, true);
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

  const getDocuments = (req: MockRequest, store: MockStore) => documentsView(db(store), open(req, ROOM_SCREENS.documents));

  const acceptNda = (req: MockRequest, store: MockStore) => {
    const me = open(req, ROOM_SCREENS.documents, true);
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
    open(req, ROOM_SCREENS.documents);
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
    const me = open(req, ROOM_SCREENS.proposal);
    const v = proposalView(db(store), me);
    return new MockResponse(200, v, { ETag: `"${v.version}"` });
  };

  const requestProposalChange = (req: MockRequest, store: MockStore) => {
    const me = open(req, ROOM_SCREENS.proposal, true);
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
    const me = open(req, ROOM_SCREENS.proposal, true);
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
    const me = open(req, ROOM_SCREENS.sandboxSetup);
    return sandboxView(db(store), me);
  };

  const launchSandbox = (req: MockRequest, store: MockStore) => {
    const me = open(req, ROOM_SCREENS.sandboxTry, true);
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
    { method: 'POST', path: `${base}/documents/:docId/actions/download`, operationId: 'downloadRoomDocument', handle: guard(downloadDocument) },
    { method: 'GET', path: `${base}/proposal`, operationId: 'getRoomProposal', handle: guard(getProposal) },
    { method: 'POST', path: `${base}/proposal/actions/request-change`, operationId: 'requestProposalChange', handle: guard(requestProposalChange) },
    { method: 'POST', path: `${base}/proposal/actions/accept`, operationId: 'acceptProposal', handle: guard(acceptProposal) },
    { method: 'GET', path: `${base}/sandbox`, operationId: 'getRoomSandbox', handle: guard(getSandbox) },
    { method: 'POST', path: `${base}/sandbox/actions/launch`, operationId: 'launchRoomSandbox', handle: guard(launchSandbox) },
  ];
}
