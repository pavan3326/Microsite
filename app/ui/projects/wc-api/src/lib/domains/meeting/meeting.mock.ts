/**
 * The meetings stand-in (`contracts/meetings.yaml`, 12 operations), for running the UI without the service.
 *
 * The real service is app/api (MeetingController, MeetingService, RulesMinutesReader, TextExtractor). This file
 * mirrors it so the UI sees the same JSON and the same refusals for the same person:
 * - the same checks in the same order: the meeting permission, the deal team, then visibility (a meeting a person may
 *   not see answers 404, so its existence is not disclosed), the screen, the field policy, the version, the state;
 * - commercial-in-confidence meetings reach only attendees, commercial and the BU head; named-attendee meetings only
 *   attendees; a role that only reads the meetings screen sees what it attended (decision D7);
 * - the same minutes reader (minutes.ts), the same blockers, and confirm only by the person who recorded the meeting;
 * - closing an action needs a note; a stale version is 412 VERSION-STALE; hidden fields are left out, nulls dropped;
 * - the draft keeps the numbered source lines it was read from and the drafted attendees; a name that matches nobody
 *   is flagged but does not block confirm, and matched attendees join the meeting on confirm (8 Dec 2026);
 * - the deal team (`GET /bids/{ref}/team`) and the meeting lists (`GET /lists/{code}`), from the same seed.
 * Not mirrored: the audit trail and outbox events, the business-unit and product-line scope check, PDF reading, and
 * the database's byte-length limits beyond the service's own text limits. When the two disagree, the service is right.
 */
import { WcScreenFieldPolicy, resolveFieldMode } from '@wc/core';
import type { MockStore } from '../../mock/mock-store';
import { MockHandler, MockRequest, MockResponse } from '../../mock/mock-types';
import { ifMatchVersion } from '../../mock/mock-helpers';
import type { WcFieldPolicyEntry } from '@wc/core';
import type { ActionRecord, DecisionRecord, MeetingPersonRecord, MeetingRecord, MeetingSeed } from './meeting.records';
import { MinutesFileError, MinutesLine, READER_CODE, extractMinutes, minutesKindOf, plainMinutes, readMinutes } from './minutes';

// ------------------------------------------------------------------ the service's constants

const SCREEN_MEETING = 'DS-MTG-01';
const SCREEN_MINUTES = 'DS-MTG-02';
const SCREEN_ACTIONS = 'DS-MTG-03';
const SCREEN_DECISIONS = 'DS-MTG-04';
const VIS_TEAM = 'DEAL_TEAM';
const VIS_ATTENDEES = 'NAMED_ATTENDEES_ONLY';
const VIS_CIC = 'COMMERCIAL_IN_CONFIDENCE';
const CIC_READERS = new Set(['COM', 'BUH']);
const CLOSED = new Set(['DONE', 'DROPPED']);
const WHOLE_SCOPE = new Set(['BUH', 'ADM', 'SEC', 'SOP']);
const MEETING_STRUCTURAL = new Set(['id', 'title', 'status', 'version', 'confirmedVersion', 'recordedBy', 'access']);
const DRAFT_STRUCTURAL = new Set(['minutesId', 'meetingId', 'version', 'status', 'source', 'reader', 'createdAt', 'canConfirm', 'confirmBlockers', 'access']);
const ACTION_STRUCTURAL = new Set(['id', 'bidRef', 'dealName', 'version', 'closed', 'closedBy', 'closedAt', 'overdue', 'access']);
/**
 * Fields the service adds to a scope field's policy (app/db/tools/generate_seed.py MTG_KEYS): the source lines follow
 * the document's field, the drafted attendees follow the draft's. The scope policy the web app generates does not
 * name them, so the stand-in adds them the same way.
 */
const SERVICE_FIELDS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'DS-MTG-02': { sourceLines: 'document', attendees: 'summary' },
};
/** Team screens (BidService.TEAM_SCREENS): anyone who reaches one of them may see who is on the deal. */
const TEAM_SCREENS = ['DS-BID-01', 'DS-BID-04', 'DS-BID-07', 'DS-MTG-01', 'DS-MTG-02', 'DS-MTG-03', 'DS-MTG-04'];
const MAX_TEXT = 4000;
const MAX_TYPED = 1_000_000;
const STATUS_TEXT: Record<number, string> = {
  401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict', 412: 'Precondition Failed', 422: 'Unprocessable Entity',
};
const CODE_STATUS: Record<string, number> = {
  'AUTH-REQUIRED': 401, 'AUTH-INVALID': 401, 'ACCESS-NO-PERMISSION': 403, 'ACCESS-NOT-ON-TEAM': 403, 'ACCESS-SCREEN': 403, 'FIELD-READ-ONLY': 403,
  'FIELD-HIDDEN': 403, 'MEETING-OWNER': 403, 'NOT-FOUND': 404, 'MINUTES-STATE': 409, 'VERSION-STALE': 412,
  'MINUTES-INCOMPLETE': 422, 'VAL-REQ': 422, 'VAL-RANGE': 422, 'VAL-FMT': 422, 'VAL-UNKNOWN': 422,
};

// ------------------------------------------------------------------ what the app tells the stand-in

/** The caller, as the service resolves it from a verified token. */
export interface MeetingCaller {
  readonly login: string;
  readonly name: string;
  readonly roles: readonly string[];
}

export interface MeetingMockAccess {
  /** Null when the request carries no usable sign-in (401). */
  caller(req: MockRequest): MeetingCaller | null;
  /** True when the request's session was signed out (401 AUTH-INVALID, as CallerService refuses it). */
  signedOut?(req: MockRequest): boolean;
  /** The modes ('work' | 'review' | 'read') the roles hold on a screen (the screen policy). */
  screenModes(screenId: string, roles: readonly string[]): readonly string[];
  /** The generated field policies of DS-MTG-01, -02 and -03. */
  readonly policies: Readonly<Record<string, WcScreenFieldPolicy>>;
  /** The demo bid's reference, title (the deal's name) and team (logins). */
  readonly bid: { readonly ref: string; readonly title: string; readonly team: readonly string[] };
}

// ------------------------------------------------------------------ problems, as ProblemHandler writes them

class Refusal extends Error {
  constructor(readonly code: string, detail: string, readonly field?: string) {
    super(detail);
  }
}

function problemOf(req: MockRequest, e: Refusal): MockResponse {
  const status = CODE_STATUS[e.code] ?? 500;
  return new MockResponse(
    status,
    {
      type: `urn:dealstudio:problem:${e.code.toLowerCase()}`, title: STATUS_TEXT[status] ?? 'Error', status, detail: e.message,
      instance: req.path, errors: [e.field ? { code: e.code, field: e.field } : { code: e.code }],
    },
    { 'Content-Type': 'application/problem+json' },
  );
}

/** The service drops null values everywhere (Jackson non_absent), in nested maps too. */
function compact<T>(v: T): T {
  if (Array.isArray(v)) return v.map((x) => compact(x)) as T;
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== null && x !== undefined).map(([k, x]) => [k, compact(x)])) as T;
  }
  return v;
}

const withEtag = (body: Record<string, unknown>) => new MockResponse(200, compact(body), { ETag: `"${body['version']}"` });
const items = (list: unknown[]) => new MockResponse(200, compact({ items: list, total: list.length }));

// ------------------------------------------------------------------ stored rows

interface StoredMeeting extends MeetingRecord {
  readonly status: 'RECORDED' | 'DRAFTED' | 'CONFIRMED';
  readonly version: number;
  readonly confirmedVersion: number;
}

interface DraftRow {
  id: string;
  text: string;
  [k: string]: unknown;
}

/** A drafted attendee row: id, the name as written, the matched userId and the source line. */
interface AttendeeRow {
  id: string;
  [k: string]: unknown;
}

interface StoredDraft {
  minutesId: number;
  meetingId: number;
  status: 'DRAFT' | 'CONFIRMED' | 'SUPERSEDED';
  source: string;
  fileName: string | null;
  mimeType: string | null;
  size: number | null;
  sha256: string | null;
  createdAt: string;
  version: number;
  draft: { summary: string | null; decisions: DraftRow[]; actions: DraftRow[]; attendees?: AttendeeRow[]; sourceLines?: { number: number; text: string }[] };
}

interface StoredAction extends ActionRecord {
  readonly version: number;
}

interface Db {
  meetings: StoredMeeting[];
  minutes: StoredDraft[];
  decisions: DecisionRecord[];
  actions: StoredAction[];
  nextMinutes: number;
}

const DB = 'meeting.db';

function db(store: MockStore, seed: MeetingSeed): Db {
  return store.getDoc<Db>(DB, () => ({
    // A seeded meeting is confirmed, or held with no minutes yet (V161's solution review: status RECORDED).
    meetings: seed.meetings.map((m) => ({ ...m, status: m.status ?? 'CONFIRMED', version: 1, confirmedVersion: m.minutesId === null ? 0 : 1 })),
    minutes: [],
    decisions: seed.decisions.map((d) => ({ ...d })),
    actions: seed.actions.map((a) => ({ ...a, version: 1 })),
    nextMinutes: seed.meetings.filter((m) => m.minutesId !== null).length + 1,
  }));
}

// ------------------------------------------------------------------ field policy, the service's way

type Access = Record<string, 'edit' | 'read'>;

function resolve(policy: WcScreenFieldPolicy | undefined, resources: readonly string[], roles: readonly string[], isOwner = false): Access {
  const out: Access = {};
  for (const f of policy?.fields ?? []) {
    if (!resources.includes(f.resource ?? '')) continue;
    const mode = resolveFieldMode(policy!, f.field, { personas: roles, isOwner, isHolder: false });
    if (mode !== 'hidden') out[f.field] = mode;
  }
  return out;
}

function visible(full: Record<string, unknown>, access: Access, structural: Set<string>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(full).filter(([k]) => structural.has(k) || k in access));
}

// ------------------------------------------------------------------ handlers

/** The field policies with the service's extra fields added (SERVICE_FIELDS). Exported for the unit tests. */
export function withServiceFields(policies: Readonly<Record<string, WcScreenFieldPolicy>>): Record<string, WcScreenFieldPolicy> {
  const out: Record<string, WcScreenFieldPolicy> = { ...policies };
  for (const [screen, extra] of Object.entries(SERVICE_FIELDS)) {
    const p = policies[screen];
    if (!p) continue;
    const fields: WcFieldPolicyEntry[] = [...p.fields];
    for (const [field, from] of Object.entries(extra)) {
      const src = p.fields.find((f) => f.field === from);
      if (src && !fields.some((f) => f.field === field)) fields.push({ ...src, field });
    }
    out[screen] = { ...p, fields };
  }
  return out;
}

export function meetingMockHandlersFor(apiBasePath: string, seed: MeetingSeed, rawAccess: MeetingMockAccess, now: () => Date): MockHandler[] {
  const API = apiBasePath;
  const access: MeetingMockAccess = { ...rawAccess, policies: withServiceFields(rawAccess.policies) };
  const bid = access.bid;

  const personOf = (login: string): MeetingPersonRecord | undefined => seed.people.find((p) => p.login === login);
  const ref = (login: string | null | undefined) => {
    const p = login ? personOf(login) : undefined;
    return p ? { userId: p.userId, login: p.login, name: p.name } : null;
  };
  const byId = (id: unknown) => seed.people.find((p) => p.userId === id);
  /** The deal team as MeetingDao.bidTeam lists it: by display name. */
  const team = () => bid.team.map((l) => personOf(l)).filter((p): p is MeetingPersonRecord => !!p).sort((a, b) => a.name.localeCompare(b.name));
  const teamIds = () => new Set(team().map((p) => p.userId));
  const permsOf = (roles: readonly string[]) => new Set(roles.flatMap((r) => seed.permissions[r] ?? []));

  interface Opened {
    me: MeetingCaller;
    roles: string[];
  }

  const who = (req: MockRequest): MeetingCaller => {
    if (access.signedOut?.(req)) throw new Refusal('AUTH-INVALID', 'You signed out. Sign in again.');
    const me = access.caller(req);
    if (!me) throw new Refusal('AUTH-REQUIRED', 'Sign in to continue.');
    return me;
  };

  /** AccessService.require plus rolesOn: the permission, then the deal team unless the role reads its whole scope. */
  const openBid = (me: MeetingCaller, permission: string): Opened => {
    const withPerm = me.roles.filter((r) => (seed.permissions[r] ?? []).includes(permission));
    if (!withPerm.length) throw new Refusal('ACCESS-NO-PERMISSION', 'None of your roles allows this.');
    const onTeam = bid.team.includes(me.login);
    const teamFilter = (roles: readonly string[]) => {
      if (roles.some((r) => WHOLE_SCOPE.has(r))) {
        const t = !roles.every((r) => WHOLE_SCOPE.has(r)) && onTeam;
        return roles.filter((r) => WHOLE_SCOPE.has(r) || t);
      }
      return roles.length && onTeam ? [...roles] : [];
    };
    if (!teamFilter(withPerm).length) throw new Refusal('ACCESS-NOT-ON-TEAM', "You are not on this deal's team. Ask the bid manager to add you.");
    return { me, roles: [...new Set(teamFilter(me.roles))].sort() };
  };

  const requireScreen = (screen: string, roles: readonly string[]) => {
    if (!access.screenModes(screen, roles).length) throw new Refusal('ACCESS-SCREEN', 'This screen is not part of your role. Ask an administrator if you need it.');
  };

  const requireBid = (bidRef: string) => {
    if (bidRef !== bid.ref) throw new Refusal('NOT-FOUND', `There is no bid ${bidRef}.`);
  };

  const myId = (me: MeetingCaller) => personOf(me.login)?.userId ?? -1;

  const readsAllTeamMeetings = (roles: readonly string[]) => {
    if (roles.includes('BUH')) return true;
    const modes = access.screenModes(SCREEN_MEETING, roles);
    return modes.includes('work') || modes.includes('review');
  };

  /** MeetingService.canSee. */
  const canSee = (m: StoredMeeting, me: MeetingCaller, roles: readonly string[]) => {
    if (m.attendees.includes(me.login) || m.recordedBy === me.login) return true;
    if (m.visibility === VIS_ATTENDEES) return false;
    if (m.visibility === VIS_CIC) return roles.some((r) => CIC_READERS.has(r));
    return readsAllTeamMeetings(roles);
  };

  const notFound = (id: number | string) => new Refusal('NOT-FOUND', `There is no meeting ${id} you can open.`);

  const visibleMeeting = (store: MockStore, me: MeetingCaller, id: number, permission: string): { m: StoredMeeting; o: Opened } => {
    const m = db(store, seed).meetings.find((x) => x.id === id);
    if (!m) throw notFound(id);
    const o = openBid(me, permission);
    if (!canSee(m, me, o.roles)) throw notFound(id);
    return { m, o };
  };

  const meetingId = (req: MockRequest): number => {
    const n = Number(req.params['meetingId']);
    if (!Number.isInteger(n)) throw new Refusal('VAL-FMT', 'meetingId must be a number.', 'meetingId');
    return n;
  };

  const save = (store: MockStore, d: Db) => store.setDoc(DB, d);

  const refuseUnlessEditable = (policyScreen: string, resources: string[], roles: readonly string[], isOwner: boolean, keys: Iterable<string>) => {
    const fa = resolve(access.policies[policyScreen], resources, roles, isOwner);
    for (const k of [...keys].sort()) {
      const a = fa[k];
      if (a === 'read') throw new Refusal('FIELD-READ-ONLY', `You can read ${k} here but not change it.`, k);
      if (a !== 'edit') throw new Refusal('FIELD-HIDDEN', `You cannot change ${k} here.`, k);
    }
  };

  // ---------------------------------------------------------------- views

  const decisionMap = (d: DecisionRecord, store: MockStore) => {
    const m = db(store, seed).meetings.find((x) => x.id === d.meetingId)!;
    return {
      id: d.id, bidRef: bid.ref, dealName: bid.title, text: d.text, decidedBy: ref(d.decidedBy), reason: d.reason,
      sourceMeeting: { id: m.id, title: m.title, meetingAt: m.at }, sourceLine: d.sourceLine, recordedAt: d.recordedAt,
    };
  };

  const actionBrief = (a: StoredAction) => ({ id: a.id, text: a.text, owner: ref(a.owner), dueDate: a.dueDate, status: a.status, sourceLine: a.sourceLine });

  const meetingView = (store: MockStore, o: Opened, m: StoredMeeting, withRows: boolean) => {
    const fa = resolve(access.policies[SCREEN_MEETING], ['meeting', 'minutes'], o.roles, m.recordedBy === o.me.login);
    const d = db(store, seed);
    const attendees = m.attendees.map((l) => ref(l)!).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
    const full: Record<string, unknown> = {
      id: m.id, title: m.title, status: m.status.toLowerCase(), version: m.version, confirmedVersion: m.confirmedVersion,
      recordedBy: ref(m.recordedBy), bidRef: bid.ref, meetingType: m.type, meetingAt: m.at, visibility: m.visibility, attendees, summary: m.summary,
    };
    if (withRows) {
      full['decisions'] = d.decisions.filter((x) => x.meetingId === m.id).sort((a, b) => a.id - b.id).map((x) => decisionMap(x, store));
      full['actions'] = d.actions.filter((x) => x.meetingId === m.id).sort((a, b) => a.id - b.id).map(actionBrief);
    }
    full['pricePoints'] = m.pricePoints;
    full['access'] = fa;
    return visible(full, fa, MEETING_STRUCTURAL);
  };

  const today = () => now().toISOString().slice(0, 10);

  const actionView = (store: MockStore, me: MeetingCaller, roles: readonly string[], a: StoredAction) => {
    const fa = resolve(access.policies[SCREEN_ACTIONS], ['action'], roles, a.owner === me.login);
    const m = db(store, seed).meetings.find((x) => x.id === a.meetingId)!;
    const full: Record<string, unknown> = {
      id: a.id, bidRef: bid.ref, dealName: bid.title, version: a.version, text: a.text, owner: ref(a.owner), dueDate: a.dueDate, status: a.status,
      closingNote: a.closingNote, closed: CLOSED.has(a.status), closedBy: ref(a.closedBy), closedAt: a.closedAt,
      overdue: !CLOSED.has(a.status) && !!a.dueDate && a.dueDate < today(), sourceMeeting: { id: m.id, title: m.title },
      sourceLine: a.sourceLine, access: fa,
    };
    return visible(full, fa, ACTION_STRUCTURAL);
  };

  const unmatched = (draft: StoredDraft['draft'], ids: Set<number>) => {
    const out: Record<string, unknown>[] = [];
    for (const r of draft.actions) {
      const owner = typeof r['ownerId'] === 'number' ? (r['ownerId'] as number) : null;
      if (owner === null || !ids.has(owner)) out.push({ item: r.id, field: 'owner', value: r['ownerRaw'] ?? null, sourceLine: r['sourceLine'] ?? null });
      if (r['dueDate'] == null) out.push({ item: r.id, field: 'dueDate', value: r['dueRaw'] ?? null, sourceLine: r['sourceLine'] ?? null });
    }
    // Attendee names that match nobody on the team: flagged for review, never a blocker.
    for (const r of draft.attendees ?? []) {
      const u = typeof r['userId'] === 'number' ? (r['userId'] as number) : null;
      if (u === null || !ids.has(u)) out.push({ item: r.id, field: 'attendee', value: r['name'] ?? null, sourceLine: r['sourceLine'] ?? null });
    }
    return out;
  };

  const blockers = (draft: StoredDraft['draft'], ids: Set<number>) => {
    const out: string[] = [];
    if (!draft.summary || !String(draft.summary).trim()) out.push('the summary');
    for (const r of draft.actions) {
      const owner = typeof r['ownerId'] === 'number' ? (r['ownerId'] as number) : null;
      const where = `action ${r.id}${r['sourceLine'] == null ? '' : ` (line ${r['sourceLine']})`}`;
      if (owner === null || !ids.has(owner)) out.push(`an owner for ${where}`);
      if (r['dueDate'] == null) out.push(`a due date for ${where}`);
    }
    return out;
  };

  const draftView = (o: Opened, m: StoredMeeting, d: StoredDraft) => {
    const fa = resolve(access.policies[SCREEN_MINUTES], ['draft', 'upload'], o.roles);
    const ids = teamIds();
    const person = (id: unknown) => {
      const p = byId(id);
      return p && ids.has(p.userId) ? { userId: p.userId, login: p.login, name: p.name } : null;
    };
    const full: Record<string, unknown> = {
      minutesId: d.minutesId, meetingId: m.id, version: d.version, status: d.status.toLowerCase(), source: d.source, reader: READER_CODE,
      createdAt: d.createdAt,
    };
    if (d.fileName !== null) full['document'] = { fileName: d.fileName, mimeType: d.mimeType, size: d.size, sha256: d.sha256 };
    full['summary'] = d.draft.summary;
    full['decisions'] = d.draft.decisions.map((r) => ({ ...r, decidedBy: person(r['decidedById']) }));
    full['actions'] = d.draft.actions.map((r) => ({ ...r, owner: person(r['ownerId']) }));
    full['attendees'] = (d.draft.attendees ?? []).map((r) => {
      const p = person(r['userId']);
      return { ...r, person: p, matched: p !== null };
    });
    full['sourceLines'] = d.draft.sourceLines ?? [];
    full['unmatched'] = unmatched(d.draft, ids);
    const b = blockers(d.draft, ids);
    full['canConfirm'] = b.length === 0 && m.recordedBy === o.me.login;
    full['confirmBlockers'] = b;
    full['access'] = fa;
    return visible(full, fa, DRAFT_STRUCTURAL);
  };

  // ---------------------------------------------------------------- input checks (MeetingService plumbing)

  const utf8Len = (s: string) => new TextEncoder().encode(s).length;
  const text = (raw: unknown, field: string, max: number, required: boolean): string | null => {
    if (raw === null || raw === undefined || (typeof raw === 'string' && !raw.trim())) {
      if (required) throw new Refusal('VAL-REQ', `${field} is required.`, field);
      return null;
    }
    if (typeof raw !== 'string') throw new Refusal('VAL-FMT', `${field} must be text.`, field);
    const v = raw.trim();
    if (utf8Len(v) > max) throw new Refusal('VAL-RANGE', `${field} is too long.`, field);
    return v;
  };
  const code = (raw: unknown, field: string, list: string, required: boolean): string | null => {
    const v = text(raw, field, 60, required);
    if (v === null) return null;
    if (!(seed.lists[list] ?? []).some((x) => x.code === v)) throw new Refusal('VAL-UNKNOWN', `${v} is not a value of ${field}.`, field);
    return v;
  };
  const date = (raw: unknown, field: string): string | null => {
    if (raw === null || raw === undefined || (typeof raw === 'string' && !raw.trim())) return null;
    if (typeof raw !== 'string') throw new Refusal('VAL-FMT', `${field} must be a date, for example 2026-12-18.`, field);
    const s = raw.trim();
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    const valid = m && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
    if (!valid) throw new Refusal('VAL-FMT', `${field} must be a date, for example 2026-12-18.`, field);
    const y = Number(m![1]);
    if (y < 2000 || y > 2100) throw new Refusal('VAL-RANGE', `${field} is out of range.`, field);
    return s;
  };
  const instant = (raw: unknown, field: string): string => {
    const v = text(raw, field, 40, true)!;
    const withZone = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(v);
    const local = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(v);
    const t = withZone ? Date.parse(v) : local ? Date.parse(`${v}Z`) : NaN;
    if (Number.isNaN(t)) throw new Refusal('VAL-FMT', `${field} must be a date and time, for example 2026-12-09T10:00:00Z.`, field);
    return new Date(t).toISOString().replace('.000Z', 'Z');
  };
  const requireVersion = (req: MockRequest): number => {
    const raw = req.headers.get('If-Match');
    if (raw === null || !raw.trim()) throw new Refusal('VAL-REQ', 'Send If-Match with the version you read, so you act on what you saw.', 'version');
    const v = ifMatchVersion(req);
    if (v === undefined) throw new Refusal('VAL-FMT', 'If-Match must be the version you read, for example "3".', 'version');
    return v;
  };
  const stale = () => new Refusal('VERSION-STALE', 'Someone changed this since you opened it. Open it again.');
  const asId = (v: unknown, field: string): number | null => {
    if (v === null || v === undefined) return null;
    if (typeof v === 'number' && Number.isInteger(v)) return v;
    throw new Refusal('VAL-FMT', `${field} must be a person's id.`, field);
  };

  const guard = (req: MockRequest, fn: () => MockResponse | Promise<MockResponse>): MockResponse | Promise<MockResponse> => {
    const fail = (e: unknown) => {
      if (e instanceof Refusal) return problemOf(req, e);
      throw e;
    };
    try {
      const r = fn();
      return r instanceof Promise ? r.catch(fail) : r;
    } catch (e) {
      return fail(e);
    }
  };

  // ---------------------------------------------------------------- operations

  const listMeetings = (req: MockRequest, store: MockStore) => {
    requireBid(req.params['bidRef']);
    const me = who(req);
    const o = openBid(me, 'MEETING_READ');
    requireScreen(SCREEN_MEETING, o.roles);
    const list = [...db(store, seed).meetings]
      .sort((a, b) => (a.at === b.at ? b.id - a.id : a.at < b.at ? 1 : -1))
      .filter((m) => canSee(m, me, o.roles))
      .map((m) => meetingView(store, o, m, false));
    return items(list);
  };

  const createMeeting = (req: MockRequest, store: MockStore) => {
    requireBid(req.params['bidRef']);
    const me = who(req);
    const o = openBid(me, 'MEETING_RECORD');
    requireScreen(SCREEN_MEETING, o.roles);
    const input = { ...((req.body as Record<string, unknown> | null) ?? {}) };
    const allowed = new Set(['title', 'meetingType', 'meetingAt', 'attendees', 'visibility', 'summary', 'pricePoints']);
    for (const k of Object.keys(input)) if (!allowed.has(k)) throw new Refusal('VAL-UNKNOWN', `A meeting has no field called ${k}.`, k);
    const keys = new Set(Object.keys(input));
    keys.delete('title');
    keys.add('bidRef');
    refuseUnlessEditable(SCREEN_MEETING, ['meeting', 'minutes'], o.roles, true, keys);
    const title = text(input['title'], 'title', 300, true)!;
    const type = code(input['meetingType'], 'meetingType', 'MEETING_TYPE', true)!;
    const at = instant(input['meetingAt'], 'meetingAt');
    const visibility = input['visibility'] == null ? (type === 'PRICING_REVIEW' ? VIS_CIC : VIS_TEAM) : code(input['visibility'], 'visibility', 'MEETING_VISIBILITY', true)!;
    const summary = text(input['summary'], 'summary', MAX_TYPED, false);
    const price = text(input['pricePoints'], 'pricePoints', MAX_TEXT, false);
    const raw = input['attendees'];
    let logins: string[] = [];
    if (raw !== null && raw !== undefined) {
      if (!Array.isArray(raw) || raw.some((x) => typeof x !== 'string')) throw new Refusal('VAL-FMT', 'attendees must be a list of logins.', 'attendees');
      if (raw.length > 100) throw new Refusal('VAL-RANGE', 'Keep attendees to 100 people.', 'attendees');
      logins = [...new Set((raw as string[]).map((x) => x.trim()))];
    }
    const attendees = new Set([me.login]);
    for (const l of logins) {
      if (!bid.team.includes(l)) throw new Refusal('VAL-UNKNOWN', `${l} is not on this deal's team.`, 'attendees');
      attendees.add(l);
    }
    const d = db(store, seed);
    const id = Math.max(0, ...d.meetings.map((m) => m.id)) + 1;
    const m: StoredMeeting = {
      id, minutesId: null, type, title, at, visibility, recordedBy: me.login, attendees: [...attendees], summary, pricePoints: price,
      status: 'RECORDED', version: 1, confirmedVersion: 0,
    };
    save(store, { ...d, meetings: [...d.meetings, m] });
    return withEtag(meetingView(store, o, m, true));
  };

  const getMeeting = (req: MockRequest, store: MockStore) => {
    const { m, o } = visibleMeeting(store, who(req), meetingId(req), 'MEETING_READ');
    requireScreen(SCREEN_MEETING, o.roles);
    return withEtag(meetingView(store, o, m, true));
  };

  const openForMinutes = (store: MockStore, me: MeetingCaller, id: number, writes: string[]) => {
    const { m, o } = visibleMeeting(store, me, id, 'MEETING_RECORD');
    if (m.status === 'CONFIRMED') throw new Refusal('MINUTES-STATE', 'These minutes are confirmed. Change the actions directly, or record a follow-up meeting.');
    requireScreen(SCREEN_MINUTES, o.roles);
    refuseUnlessEditable(SCREEN_MINUTES, ['upload', 'draft'], o.roles, false, writes);
    return { m, o };
  };

  const openDraft = (store: MockStore, id: number) =>
    db(store, seed).minutes.filter((x) => x.meetingId === id && x.status === 'DRAFT').sort((a, b) => b.minutesId - a.minutesId)[0];

  const draftFrom = (store: MockStore, o: Opened, m: StoredMeeting, lines: MinutesLine[], source: string, file: { name: string | null; type: string | null; size: number; sha: string } | null) => {
    const members = team().map((p) => ({ userId: p.userId, login: p.login, name: p.name }));
    const read = readMinutes(lines, members, m.at.slice(0, 10));
    const cut = (s: string | null) => (s === null ? null : cutBytes(s));
    const draft = {
      summary: read.summary,
      decisions: read.decisions.map((x, i) => ({ id: `d${i + 1}`, text: cut(x.text)!, decidedById: x.decidedById, decidedByRaw: cut(x.decidedByRaw), reason: cut(x.reason), sourceLine: x.sourceLine })),
      actions: read.actions.map((x, i) => ({ id: `a${i + 1}`, text: cut(x.text)!, ownerId: x.ownerId, ownerRaw: cut(x.ownerRaw), dueDate: x.dueDate, dueRaw: cut(x.dueRaw), sourceLine: x.sourceLine })),
      attendees: read.attendees.map((x, i) => ({ id: `p${i + 1}`, name: cut(x.name)!, userId: x.userId, sourceLine: x.sourceLine })),
      // The lines as read (MeetingService.draftJson), so the check screen shows each row's source.
      sourceLines: lines.map((l) => ({ number: l.number, text: cutBytes(l.text ?? '') })),
    };
    const d = db(store, seed);
    const minutes = d.minutes.map((x) => (x.meetingId === m.id && x.status === 'DRAFT' ? { ...x, status: 'SUPERSEDED' as const, version: x.version + 1 } : x));
    const row: StoredDraft = {
      minutesId: d.nextMinutes, meetingId: m.id, status: 'DRAFT', source, fileName: file?.name ?? null, mimeType: file?.type ?? null,
      size: file ? file.size : null, sha256: file?.sha ?? null, createdAt: now().toISOString(), version: 1, draft: compact(draft) as StoredDraft['draft'],
    };
    const meetings = d.meetings.map((x) => (x.id === m.id && x.status !== 'DRAFTED' ? { ...x, status: 'DRAFTED' as const, version: x.version + 1 } : x));
    save(store, { ...d, minutes: [...minutes, row], meetings, nextMinutes: d.nextMinutes + 1 });
    return withEtag(draftView(o, meetings.find((x) => x.id === m.id)!, row));
  };

  const postMinutes = (req: MockRequest, store: MockStore): MockResponse | Promise<MockResponse> => {
    const me = who(req);
    const id = meetingId(req);
    const body = req.body;
    if (typeof FormData !== 'undefined' && body instanceof FormData) {
      const file = body.get('document');
      if (!(file instanceof Blob)) throw new Refusal('VAL-REQ', 'Attach the minutes file as the form field "document".', 'document');
      if (file.size > 10 * 1024 * 1024) throw new Refusal('VAL-RANGE', 'Minutes files can be up to 10 MB.', 'document');
      const { m, o } = openForMinutes(store, me, id, ['document']);
      const name = (file as File).name ?? null;
      return file.arrayBuffer().then(async (buf) => {
        const bytes = new Uint8Array(buf);
        try {
          const kind = minutesKindOf(name, bytes);
          const lines = await extractMinutes(kind, bytes);
          const sha = await sha256(bytes);
          const safe = name === null ? null : name.replace(/\\/g, '/').split('/').pop()!.trim().slice(-200);
          return draftFrom(store, o, m, lines, kind === 'VTT' ? 'MEETING_TRANSCRIPT' : 'UPLOADED_DOCUMENT', { name: safe, type: file.type || null, size: bytes.length, sha });
        } catch (e) {
          if (e instanceof MinutesFileError) throw new Refusal(e.code, e.message, 'document');
          throw e;
        }
      });
    }
    const { m, o } = openForMinutes(store, me, id, ['summary']);
    const t = text((body as { text?: unknown } | null)?.text ?? null, 'text', MAX_TYPED, true)!;
    return draftFrom(store, o, m, plainMinutes(t), 'TYPED', null);
  };

  const getDraft = (req: MockRequest, store: MockStore) => {
    const id = meetingId(req);
    const { m, o } = visibleMeeting(store, who(req), id, 'MEETING_READ');
    requireScreen(SCREEN_MINUTES, o.roles);
    const d = openDraft(store, id);
    if (!d) throw new Refusal('NOT-FOUND', `Meeting ${id} has no draft minutes. Upload or type them first.`);
    return withEtag(draftView(o, m, d));
  };

  const editRows = (old: DraftRow[], raw: unknown, field: string, ids: Set<number>, isActions: boolean): DraftRow[] => {
    if (!Array.isArray(raw)) throw new Refusal('VAL-FMT', `${field} must be a list of rows.`, field);
    if (raw.length > 200) throw new Refusal('VAL-RANGE', `Keep ${field} to 200 rows.`, field);
    const before = new Map(old.map((r) => [String(r.id), r]));
    let next = Math.max(0, ...old.map((r) => String(r.id).slice(1)).filter((s) => /^\d{1,6}$/.test(s)).map(Number));
    const seen = new Set<string>();
    return raw.map((o: unknown) => {
      if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Refusal('VAL-FMT', `Each row in ${field} must be an object.`, field);
      const row = o as Record<string, unknown>;
      const prev = row['id'] == null ? undefined : before.get(String(row['id']));
      const id = prev ? String(row['id']) : `${isActions ? 'a' : 'd'}${++next}`;
      if (seen.has(id)) throw new Refusal('VAL-FMT', `Row ${id} appears twice in ${field}.`, field);
      seen.add(id);
      const r: DraftRow = { id, text: text(row['text'], `${field}.text`, MAX_TEXT, true)! };
      if (isActions) {
        const owner = asId(row['ownerId'], `${field}.ownerId`);
        if (owner !== null && !ids.has(owner)) throw new Refusal('VAL-UNKNOWN', `The owner of ${id} is not on this deal's team.`, `${field}.ownerId`);
        r['ownerId'] = owner;
        r['ownerRaw'] = prev ? prev['ownerRaw'] ?? null : null;
        r['dueDate'] = date(row['dueDate'], `${field}.dueDate`);
        r['dueRaw'] = prev ? prev['dueRaw'] ?? null : null;
      } else {
        const by = asId(row['decidedById'], `${field}.decidedById`);
        if (by !== null && !ids.has(by)) throw new Refusal('VAL-UNKNOWN', `The person who decided ${id} is not on this deal's team.`, `${field}.decidedById`);
        r['decidedById'] = by;
        r['decidedByRaw'] = prev ? prev['decidedByRaw'] ?? null : null;
        r['reason'] = text(row['reason'], `${field}.reason`, MAX_TEXT, false);
      }
      r['sourceLine'] = prev ? prev['sourceLine'] ?? null : null;
      return compact(r);
    });
  };

  /** MeetingService.editAttendees: a kept id keeps its name and line; a new row names a team member by userId. */
  const editAttendees = (old: AttendeeRow[], raw: unknown): AttendeeRow[] => {
    if (!Array.isArray(raw)) throw new Refusal('VAL-FMT', 'attendees must be a list of rows.', 'attendees');
    if (raw.length > 100) throw new Refusal('VAL-RANGE', 'Keep attendees to 100 people.', 'attendees');
    const byTeam = new Map(team().map((p) => [p.userId, p]));
    const before = new Map(old.map((r) => [String(r.id), r]));
    let next = Math.max(0, ...old.map((r) => String(r.id).slice(1)).filter((x) => /^\d{1,6}$/.test(x)).map(Number));
    const seen = new Set<string>();
    const people = new Set<number>();
    return raw.map((o: unknown) => {
      if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Refusal('VAL-FMT', 'Each row in attendees must be an object.', 'attendees');
      const row = o as Record<string, unknown>;
      const was = row['id'] == null ? undefined : before.get(String(row['id']));
      const id = was ? String(row['id']) : `p${++next}`;
      if (seen.has(id)) throw new Refusal('VAL-FMT', `Row ${id} appears twice in attendees.`, 'attendees');
      seen.add(id);
      const u = asId(row['userId'], 'attendees.userId');
      if (u !== null && !byTeam.has(u)) throw new Refusal('VAL-UNKNOWN', `Attendee ${id} is not on this deal's team.`, 'attendees.userId');
      if (u !== null && people.has(u)) throw new Refusal('VAL-FMT', `${byTeam.get(u)!.name} is listed twice in attendees.`, 'attendees');
      if (u !== null) people.add(u);
      const name = was ? (was['name'] as string) : u !== null ? byTeam.get(u)!.name : null;
      if (name == null) throw new Refusal('VAL-REQ', 'A new attendee needs a person from the deal team.', 'attendees.userId');
      return compact({ id, name, userId: u, sourceLine: was ? was['sourceLine'] ?? null : null }) as AttendeeRow;
    });
  };

  const editDraft = (req: MockRequest, store: MockStore) => {
    const id = meetingId(req);
    const { m, o } = visibleMeeting(store, who(req), id, 'MEETING_RECORD');
    requireScreen(SCREEN_MINUTES, o.roles);
    const version = requireVersion(req);
    const input = (req.body as Record<string, unknown> | null) ?? {};
    for (const k of Object.keys(input)) {
      if (!['summary', 'decisions', 'actions', 'attendees'].includes(k)) throw new Refusal('VAL-UNKNOWN', `Draft minutes have no field called ${k} that can be changed.`, k);
    }
    if (!Object.keys(input).length) throw new Refusal('VAL-REQ', 'Nothing to change was sent.');
    refuseUnlessEditable(SCREEN_MINUTES, ['draft'], o.roles, false, Object.keys(input));
    const d = openDraft(store, id);
    if (!d) throw new Refusal('MINUTES-STATE', `Meeting ${id} has no draft minutes to edit.`);
    if (d.version !== version) throw stale();
    const ids = teamIds();
    const draft = { ...d.draft };
    if ('summary' in input) draft.summary = text(input['summary'], 'summary', MAX_TYPED, false);
    if ('decisions' in input) draft.decisions = editRows(d.draft.decisions, input['decisions'], 'decisions', ids, false);
    if ('actions' in input) draft.actions = editRows(d.draft.actions, input['actions'], 'actions', ids, true);
    if ('attendees' in input) draft.attendees = editAttendees(d.draft.attendees ?? [], input['attendees']);
    const saved: StoredDraft = { ...d, draft: compact(draft), version: d.version + 1 };
    const all = db(store, seed);
    save(store, { ...all, minutes: all.minutes.map((x) => (x.minutesId === d.minutesId ? saved : x)) });
    return withEtag(draftView(o, m, saved));
  };

  const confirm = (req: MockRequest, store: MockStore) => {
    const id = meetingId(req);
    const me = who(req);
    const { m, o } = visibleMeeting(store, me, id, 'MEETING_RECORD');
    requireScreen(SCREEN_MINUTES, o.roles);
    const version = requireVersion(req);
    if (m.recordedBy !== me.login) throw new Refusal('MEETING-OWNER', `${ref(m.recordedBy)?.name ?? m.recordedBy} recorded this meeting and confirms its minutes.`);
    const d = openDraft(store, id);
    if (!d) throw new Refusal('MINUTES-STATE', `Meeting ${id} has no draft minutes to confirm.`);
    if (d.version !== version) throw stale();
    const b = blockers(d.draft, teamIds());
    if (b.length) throw new Refusal('MINUTES-INCOMPLETE', `Fill in before confirming: ${b.join('; ')}.`, 'actions');
    const all = db(store, seed);
    const confirmedVersion = m.confirmedVersion + 1;
    let nextDecision = Math.max(0, ...all.decisions.map((x) => x.id));
    let nextAction = Math.max(0, ...all.actions.map((x) => x.id));
    const stamp = now().toISOString();
    const decisions: DecisionRecord[] = d.draft.decisions.map((r) => ({
      id: ++nextDecision, meetingId: id, text: r.text, decidedBy: byId(r['decidedById'])?.login ?? null, reason: (r['reason'] as string) ?? null,
      sourceLine: (r['sourceLine'] as number) ?? null, recordedAt: stamp,
    }));
    const actions: StoredAction[] = d.draft.actions.map((r) => ({
      id: ++nextAction, meetingId: id, text: r.text, owner: byId(r['ownerId'])!.login, dueDate: r['dueDate'] as string, status: 'OPEN',
      closingNote: null, closedBy: null, closedAt: null, sourceLine: (r['sourceLine'] as number) ?? null, version: 1,
    }));
    // The drafted attendees the recorder kept, matched to the team, join the meeting's attendee list.
    const ids = teamIds();
    const attendees = [...m.attendees];
    for (const r of d.draft.attendees ?? []) {
      const p = byId(r['userId']);
      if (p && ids.has(p.userId) && !attendees.includes(p.login)) attendees.push(p.login);
    }
    const confirmed: StoredMeeting = { ...m, status: 'CONFIRMED', summary: d.draft.summary, attendees, confirmedVersion, version: m.version + 1, minutesId: d.minutesId };
    save(store, {
      ...all,
      meetings: all.meetings.map((x) => (x.id === id ? confirmed : x)),
      minutes: all.minutes.map((x) => (x.minutesId === d.minutesId ? { ...x, status: 'CONFIRMED' as const, version: x.version + 1 } : x)),
      decisions: [...all.decisions, ...decisions],
      actions: [...all.actions, ...actions],
    });
    return withEtag(meetingView(store, o, confirmed, true));
  };

  const rolesOnBid = (me: MeetingCaller): string[] => {
    const onTeam = bid.team.includes(me.login);
    const roles = me.roles;
    if (roles.some((r) => WHOLE_SCOPE.has(r))) {
      const t = !roles.every((r) => WHOLE_SCOPE.has(r)) && onTeam;
      return [...new Set(roles.filter((r) => WHOLE_SCOPE.has(r) || t))].sort();
    }
    return onTeam ? [...new Set(roles)].sort() : [];
  };

  const byDue = (a: StoredAction, b: StoredAction) => (a.dueDate === b.dueDate ? a.id - b.id : a.dueDate < b.dueDate ? -1 : 1);

  const myActions = (req: MockRequest, store: MockStore) => {
    const me = who(req);
    requireScreen(SCREEN_ACTIONS, me.roles);
    const roles = rolesOnBid(me);
    const list = db(store, seed).actions.filter((a) => a.owner === me.login).sort(byDue).map((a) => actionView(store, me, roles, a));
    return items(list);
  };

  const visibleMeetingIds = (store: MockStore, me: MeetingCaller, roles: readonly string[]) =>
    new Set(db(store, seed).meetings.filter((m) => canSee(m, me, roles)).map((m) => m.id));

  const bidActions = (req: MockRequest, store: MockStore) => {
    requireBid(req.params['bidRef']);
    const me = who(req);
    const o = openBid(me, 'MEETING_READ');
    requireScreen(SCREEN_ACTIONS, o.roles);
    const seen = visibleMeetingIds(store, me, o.roles);
    const list = db(store, seed).actions.filter((a) => a.owner === me.login || seen.has(a.meetingId)).sort(byDue).map((a) => actionView(store, me, o.roles, a));
    return items(list);
  };

  const decisions = (req: MockRequest, store: MockStore) => {
    requireBid(req.params['bidRef']);
    const me = who(req);
    const o = openBid(me, 'MEETING_READ');
    requireScreen(SCREEN_DECISIONS, o.roles);
    const seen = visibleMeetingIds(store, me, o.roles);
    const all = db(store, seed);
    const at = (d: DecisionRecord) => all.meetings.find((m) => m.id === d.meetingId)!.at;
    const list = [...all.decisions].filter((d) => seen.has(d.meetingId))
      .sort((a, b) => (at(a) === at(b) ? a.id - b.id : at(a) < at(b) ? 1 : -1)).map((d) => decisionMap(d, store));
    return items(list);
  };

  const updateAction = (req: MockRequest, store: MockStore, change?: Record<string, unknown>) => {
    const idRaw = Number(req.params['actionId']);
    const all = db(store, seed);
    const a = all.actions.find((x) => x.id === idRaw);
    const missing = () => new Refusal('NOT-FOUND', `There is no action ${req.params['actionId']} you can open.`);
    if (!a) throw missing();
    const me = who(req);
    const o = openBid(me, 'ACTION_WORK');
    requireScreen(SCREEN_ACTIONS, o.roles);
    const owner = a.owner === me.login;
    if (!owner && !visibleMeetingIds(store, me, o.roles).has(a.meetingId)) throw missing();
    const version = requireVersion(req);
    const input = change ?? ((req.body as Record<string, unknown> | null) ?? {});
    const writable = ['text', 'owner', 'dueDate', 'status', 'closingNote'];
    for (const k of Object.keys(input)) if (!writable.includes(k)) throw new Refusal('VAL-UNKNOWN', `An action has no field called ${k} that can be changed.`, k);
    if (!Object.keys(input).length) throw new Refusal('VAL-REQ', 'Nothing to change was sent.');
    refuseUnlessEditable(SCREEN_ACTIONS, ['action'], o.roles, owner, Object.keys(input));
    if (a.version !== version) throw stale();
    const txt = 'text' in input ? text(input['text'], 'text', MAX_TEXT, true)! : a.text;
    let ownerLogin = a.owner;
    if ('owner' in input) {
      const login = text(input['owner'], 'owner', 60, true)!;
      if (!bid.team.includes(login) || !personOf(login)) throw new Refusal('VAL-UNKNOWN', `${login} is not on this deal's team.`, 'owner');
      ownerLogin = login;
    }
    let due = a.dueDate;
    if ('dueDate' in input) {
      const d = date(input['dueDate'], 'dueDate');
      if (d === null) throw new Refusal('VAL-REQ', 'An action needs a due date.', 'dueDate');
      due = d;
    }
    const status = 'status' in input ? code(input['status'], 'status', 'ACTION_STATUS', true)! : a.status;
    const note = 'closingNote' in input ? text(input['closingNote'], 'closingNote', MAX_TEXT, false) : a.closingNote;
    const closing = CLOSED.has(status);
    if (closing && (!note || !note.trim())) throw new Refusal('VAL-REQ', 'Say what was done, or why it was dropped, before closing the action.', 'closingNote');
    const wasClosed = CLOSED.has(a.status);
    const closedBy = closing ? (wasClosed && a.closedBy ? a.closedBy : me.login) : null;
    const closedAt = closing && !wasClosed ? now().toISOString() : closing ? a.closedAt : null;
    const saved: StoredAction = { ...a, text: txt, owner: ownerLogin, dueDate: due, status, closingNote: note, closedBy, closedAt, version: a.version + 1 };
    save(store, { ...all, actions: all.actions.map((x) => (x.id === a.id ? saved : x)) });
    return withEtag(actionView(store, me, o.roles, saved));
  };

  const closeAction = (req: MockRequest, store: MockStore) => {
    const b = (req.body as { note?: unknown; status?: unknown } | null) ?? null;
    return updateAction(req, store, { status: b?.status == null ? 'DONE' : b.status, closingNote: b?.note ?? null });
  };

  /** BidService.team: MEETING_READ (else BID_READ, which the meeting roles cover here), then a team screen. */
  const dealTeam = (req: MockRequest) => {
    requireBid(req.params['bidRef']);
    const o = openBid(who(req), 'MEETING_READ');
    if (!TEAM_SCREENS.some((s) => access.screenModes(s, o.roles).length)) {
      throw new Refusal('ACCESS-SCREEN', 'This screen is not part of your role. Ask an administrator if you need it.');
    }
    const list = team().map((p) => ({
      userId: p.userId, login: p.login, name: p.name, jobTitle: p.jobTitle,
      bidRole: seed.team.find((t) => t.login === p.login)?.bidRole ?? null, roles: [...new Set(p.roles)].sort(),
    }));
    return items(list);
  };

  /** ListController: a configuration list and its active values. Signed-in people only. */
  const configList = (req: MockRequest) => {
    who(req);
    const code = req.params['listCode'];
    const l = seed.listInfo[code];
    if (!l) throw new Refusal('NOT-FOUND', `There is no list ${code}.`);
    return new MockResponse(200, { listCode: code, name: l.name, fixed: l.fixed, values: (seed.lists[code] ?? []).map((v) => ({ code: v.code, label: v.label })) });
  };

  const M = `${API}/meetings/:meetingId`;
  return [
    { method: 'GET', path: `${API}/bids/:bidRef/meetings`, operationId: 'listMeetings', handle: (req, ctx) => guard(req, () => listMeetings(req, ctx.store)) },
    { method: 'POST', path: `${API}/bids/:bidRef/meetings`, operationId: 'createMeeting', handle: (req, ctx) => guard(req, () => createMeeting(req, ctx.store)) },
    { method: 'GET', path: M, operationId: 'getMeeting', handle: (req, ctx) => guard(req, () => getMeeting(req, ctx.store)) },
    { method: 'POST', path: `${M}/minutes`, operationId: 'uploadMinutes', handle: (req, ctx) => guard(req, () => postMinutes(req, ctx.store)) },
    { method: 'GET', path: `${M}/draft`, operationId: 'getDraft', handle: (req, ctx) => guard(req, () => getDraft(req, ctx.store)) },
    { method: 'PUT', path: `${M}/draft`, operationId: 'editDraft', handle: (req, ctx) => guard(req, () => editDraft(req, ctx.store)) },
    { method: 'POST', path: `${M}/minutes/actions/confirm`, operationId: 'confirmMinutes', handle: (req, ctx) => guard(req, () => confirm(req, ctx.store)) },
    { method: 'GET', path: `${API}/actions/mine`, operationId: 'myActions', handle: (req, ctx) => guard(req, () => myActions(req, ctx.store)) },
    { method: 'GET', path: `${API}/bids/:bidRef/actions`, operationId: 'listDealActions', handle: (req, ctx) => guard(req, () => bidActions(req, ctx.store)) },
    { method: 'PUT', path: `${API}/actions/:actionId`, operationId: 'updateAction', handle: (req, ctx) => guard(req, () => updateAction(req, ctx.store)) },
    { method: 'POST', path: `${API}/actions/:actionId/actions/close`, operationId: 'closeAction', handle: (req, ctx) => guard(req, () => closeAction(req, ctx.store)) },
    { method: 'GET', path: `${API}/bids/:bidRef/decisions`, operationId: 'decisionLog', handle: (req, ctx) => guard(req, () => decisions(req, ctx.store)) },
    { method: 'GET', path: `${API}/bids/:bidRef/team`, operationId: 'dealTeam', handle: (req) => guard(req, () => dealTeam(req)) },
    { method: 'GET', path: `${API}/lists/:listCode`, operationId: 'getList', handle: (req) => guard(req, () => configList(req)) },
  ];
}

/** Keeps reader output within the 4000-byte columns, as MeetingService.cut does. */
function cutBytes(s: string): string {
  let v = s.length > MAX_TEXT ? s.slice(0, MAX_TEXT) : s;
  const enc = new TextEncoder();
  while (enc.encode(v).length > MAX_TEXT) v = v.slice(0, -1);
  return v;
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
