/**
 * The deal room stand-in (`contracts/deal-room.yaml`, 10 operations), for building the room before the Room API exists.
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
import type { FeatureBoard, Plan, QuestionTopic, RequirementArea, RequirementList, Room, RoomQuestion } from './room.models';
import { QUESTION_TOPICS } from './room.models';
import {
  PlanStepRecord, QuestionRecord, ROOM_BASE_WEEKS, ROOM_BUSINESS_DATE, ROOM_FEATURE_GROUPS, ROOM_FEATURES, ROOM_HOME, ROOM_ID,
  ROOM_JOURNEYS, ROOM_OPPORTUNITY, ROOM_PLAN, ROOM_QUESTIONS, ROOM_REQUIREMENTS, ROOM_SELECTION, ROOM_SNAPSHOT,
} from './room.seed';
import { BID_DEMO } from '../bid/bid.seed';

export const ROOM_SCREENS = {
  home: 'DR-ROOM-01',
  journeys: 'DR-ROOM-02',
  requirements: 'DR-ROOM-04',
  features: 'DR-ROOM-05',
  questions: 'DR-ROOM-09',
  plan: 'DR-ROOM-10',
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
  'AUTH-REQUIRED': 401, 'ACCESS-SCREEN': 403, 'ROOM-READ-ONLY': 403, 'ROOM-STEP-OWNER': 403, 'NOT-FOUND': 404,
  'ROOM-STEP-STATE': 409, 'VERSION-STALE': 412, 'VAL-REQ': 422, 'VAL-LEN': 422, 'VAL-RANGE': 422, 'VAL-UNKNOWN': 422, 'ROOM-REQUIRES': 422,
};
const DB = 'room-db';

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

interface Db {
  readonly selection: { featureIds: readonly string[]; version: number; updatedBy?: string; updatedAt?: string };
  readonly plan: { version: number; steps: readonly PlanStepRecord[] };
  readonly questions: readonly QuestionRecord[];
}

function db(store: MockStore): Db {
  return store.getDoc<Db>(DB, () => ({ selection: { ...ROOM_SELECTION }, plan: { ...ROOM_PLAN }, questions: [...ROOM_QUESTIONS] }));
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
  ];
}
