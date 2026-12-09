/**
 * The knowledge library stand-in (`contracts/library.yaml`, 23 operations), for running DS-KNW-06, DS-KNW-13 and
 * DS-KNW-07 without the service.
 *
 * It mirrors app/api AnswerService, PromotionService, ProofService, LibraryAccess, AnswerSearch and NameCheck: the same
 * checks in the same order (permission, scope, screen, field policy; no deal-team check, as a library record belongs to
 * a product line), the same rules (readers see approved answers only; an answer past its review date is stale and
 * cannot be used; a security answer's wording is its owner's; a change to approved wording takes the approval away; a
 * promoted answer goes to the approver; proof is usable only while legal has confirmed it and it is in date), the same
 * client-name check and scrub, and the same refusals and wording. Decisions are dated on the business date, as the
 * service dates them. Not mirrored: the audit trail and outbox events. When the two disagree, the service is right.
 */
import { WcScreenFieldPolicy, resolveFieldMode } from '@wc/core';
import type { MockStore } from '../../mock/mock-store';
import { MockHandler, MockRequest, MockResponse } from '../../mock/mock-types';
import { BID_SEEDS, Line, bidLines } from '../bid/bid.mock';
import { LIBRARY_ANSWERS, LIBRARY_PROMOTIONS, LIBRARY_PROOF } from './library.seed';

// ------------------------------------------------------------------ stored rows

export interface AnswerRow {
  ref: string; kind: 'STANDARD' | 'SECURITY'; topic: string; question: string; answerText: string;
  status: 'DRAFT' | 'IN_REVIEW' | 'APPROVED' | 'RETIRED'; owner: string; sourceText: string | null; sourceRelease: string | null;
  reviewDue: string; reviewedBy: string | null; reviewedAt: string | null; submittedBy: string | null; approvedBy: string | null;
  approvedAt: string | null; approvalNote: string | null; retireReason: string | null; useCount: number; bu: string;
  productLine: string; region: string | null; version: number;
}

export interface ProofRow {
  ref: string; kind: 'CASE_STUDY' | 'REFERENCE' | 'AWARD'; title: string; summary: string; client: string | null;
  clientLabel: string | null; consent: string | null; useUntil: string; segment: string | null;
  status: 'DRAFT' | 'WITH_LEGAL' | 'CONFIRMED' | 'NOT_COVERED' | 'RETIRED'; owner: string; legalNote: string | null;
  legalBy: string | null; legalAt: string | null; retireReason: string | null; useCount: number; bu: string; productLine: string;
  region: string | null; version: number;
}

export interface PromotionRow {
  bidRef: string; lineRef: string; answerRef: string; lineOwner: string | null; promotedBy: string; promotedAt: string;
  namesRemoved: string | null; bu: string; productLine: string;
}

// ------------------------------------------------------------------ what the app tells the stand-in

export interface LibraryGrant {
  readonly role: string;
  readonly bu?: string | null;
  readonly productLine?: string | null;
  readonly region?: string | null;
}

export interface LibraryPerson {
  readonly login: string;
  readonly name: string;
  readonly grants: readonly LibraryGrant[];
}

export interface LibraryMockAccess {
  /** The signed-in person's login; null when the request carries no usable sign-in (401). */
  caller(req: MockRequest): { login: string } | null;
  /** True when one of the roles is listed for one of the screens (the screen policy). */
  screenAllowed(screenIds: readonly string[], roles: readonly string[]): boolean;
  readonly policies: Readonly<Record<'DS-KNW-06' | 'DS-KNW-13' | 'DS-KNW-07', WcScreenFieldPolicy>>;
  /** Every demo person with their role grants and each grant's scope (DS_IAM_ROLE_GRANT). */
  people(): readonly LibraryPerson[];
  /** The business date, YYYY-MM-DD. */
  today(): string;
}

// ------------------------------------------------------------------ fixed facts (V3, V107, V112, V140)

const SCREEN_ANSWERS = 'DS-KNW-06';
const SCREEN_PROMOTE = 'DS-KNW-13';
const SCREEN_PROOF = 'DS-KNW-07';
const SCREEN_WORKBENCH = 'DS-BID-04';

/** V140 DS_IAM_ROLE_PERMISSION, library rows. */
const PERMISSIONS: Readonly<Record<string, readonly string[]>> = {
  LIBRARY_READ: ['CED', 'TEC', 'FNL', 'PLP', 'PLA', 'LEG', 'SEL', 'SIZ', 'PRV'],
  LIBRARY_ANSWER_EDIT: ['CED', 'TEC'],
  LIBRARY_APPROVE: ['PLP'],
  LIBRARY_PROMOTE: ['CED'],
  PROOF_EDIT: ['CED'],
  PROOF_LEGAL_REVIEW: ['LEG'],
  PROOF_USE: ['SEL'],
};

/** DS_CFG_SCOPE regions, by name (AnswerService.regions). */
const REGIONS: readonly { code: string; name: string }[] = [
  { code: 'APAC', name: 'Asia Pacific' }, { code: 'IN', name: 'India' }, { code: 'ME', name: 'Middle East' }, { code: 'UK', name: 'United Kingdom' },
];
const PRODUCT_LINE_BU: Readonly<Record<string, string>> = { EMACH_WEALTH: 'WEALTH', EMACH_LENDING: 'WEALTH', EMACH_CUSTODY: 'CAPITAL_MARKETS' };
/** The opportunity accounts (V112) and where they are; a bid on one of them sits in its region. */
const OPPORTUNITY_REGIONS: Readonly<Record<string, string>> = {
  'Ashcombe & Hale Private Bank': 'UK', 'Harrowgate & Pryce Wealth': 'UK', 'Al Waha Private Bank': 'ME', 'Kestrel Trust Bank': 'UK',
  'Brookmere Building Society': 'UK', 'Northgate Mutual Bank': 'UK',
};
/** Library people the app's demo directory does not have (the lending line's functional lead). */
const SERVICE_ONLY: Readonly<Record<string, string>> = { 'noor.haddad': 'Noor Haddad' };

/** library.reviewMonths and library.staleBlocksUse, as V140 seeds them. */
const REVIEW_MONTHS: Readonly<Record<string, number>> = { STANDARD: 12, SECURITY: 6 };
const STALE_BLOCKS_USE = true;
const MAX_MONTHS_AHEAD = 36;

const ANSWERS = 'library.answers';
const PROOF = 'library.proof';
const PROMOTIONS = 'library.promotions';
const IDEM = 'library.idempotency';

// ------------------------------------------------------------------ problems

const STATUS_TEXT: Record<number, string> = {
  400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict', 412: 'Precondition Failed', 422: 'Unprocessable Entity',
};
const CODE_STATUS: Record<string, number> = {
  'AUTH-REQUIRED': 401, 'ACCESS-NO-PERMISSION': 403, 'ACCESS-OUT-OF-SCOPE': 403, 'ACCESS-SCREEN': 403, 'FIELD-READ-ONLY': 403,
  'FIELD-HIDDEN': 403, 'LINE-FOUR-EYES': 403, 'LIBRARY-OWNER': 403, 'NOT-FOUND': 404, 'LIBRARY-STATE': 409, 'LIBRARY-STALE': 409,
  'LIBRARY-PROMOTED': 409, 'PROOF-NOT-USABLE': 409, 'VERSION-STALE': 412, 'VAL-REQ': 422, 'VAL-RANGE': 422, 'VAL-FMT': 422,
  'VAL-UNKNOWN': 422, 'VAL-IDEMPOTENCY': 422, 'LIBRARY-NAME-FOUND': 422,
};

class Refusal extends Error {
  constructor(readonly code: string, detail: string, readonly field?: string | null, readonly status?: number) {
    super(detail);
  }
}

function problemOf(req: MockRequest, e: Refusal): MockResponse {
  const status = e.status ?? CODE_STATUS[e.code] ?? 500;
  return new MockResponse(
    status,
    {
      type: `urn:dealstudio:problem:${e.code.toLowerCase()}`, title: STATUS_TEXT[status] ?? 'Error', status, detail: e.message, instance: req.path,
      errors: [e.field ? { code: e.code, field: e.field } : { code: e.code }],
    },
    { 'Content-Type': 'application/problem+json' },
  );
}

const NO_STORE = { 'Cache-Control': 'no-store', Vary: 'Authorization' };
const plain = (body: unknown) => new MockResponse(200, body, NO_STORE);
const withEtag = (body: Record<string, unknown>, status = 200, extra: Record<string, string> = {}) =>
  new MockResponse(status, body, { ...NO_STORE, ETag: `"${body['version']}"`, ...extra });

// ------------------------------------------------------------------ small helpers (LibrarySupport)

type Mode = 'edit' | 'read';
type Access = Record<string, Mode>;
type Json = Record<string, unknown>;

/** A map that skips null and undefined values, so absent facts are absent keys. */
function map(...kv: unknown[]): Json {
  const m: Json = {};
  for (let i = 0; i < kv.length; i += 2) if (kv[i + 1] !== null && kv[i + 1] !== undefined) m[kv[i] as string] = kv[i + 1];
  return m;
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const isMap = (o: unknown): o is Json => !!o && typeof o === 'object' && !Array.isArray(o);
const verdict = (ok: boolean, reason: string | null) => (ok ? { ok: true } : { ok: false, reason });

function label(key: string): string {
  return ({
    topic: 'the topic', question: 'the question', answerText: 'the answer', kind: 'the kind', region: 'the region', owner: 'the owner',
    source: 'the source', reviewDate: 'the review date', approvalNote: 'the approval note', wording: 'the library wording',
    title: 'the title', summary: 'the summary', client: 'the client', clientLabel: 'how we describe the client', consent: 'the consent',
    useUntil: 'the use-until date', segment: 'the segment', legalNote: 'the legal note', knowledgeFile: 'the knowledge file',
    rejectedRows: 'the rejected rows',
  } as Record<string, string>)[key] ?? key;
}

/** UTF-16 length, as Java's String.length(). */
function text(o: unknown, field: string, max: number): string | null {
  if (o === null || o === undefined) return null;
  if (typeof o !== 'string' && typeof o !== 'number') throw new Refusal('VAL-FMT', `Send ${label(field)} as text.`, field);
  const t = String(o).trim();
  if (t.length > max) throw new Refusal('VAL-RANGE', `Shorten ${label(field)} to ${max} characters or fewer.`, field);
  return t === '' ? null : t;
}

function required(o: unknown, field: string, max: number, ask: string): string {
  const t = text(o, field, max);
  if (t === null) throw new Refusal('VAL-REQ', ask, field);
  return t;
}

function validDay(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

function date(o: unknown, field: string): string | null {
  const t = text(o, field, 10);
  if (t === null) return null;
  if (!validDay(t)) throw new Refusal('VAL-FMT', `Give ${label(field)} as a date, for example 2027-06-30.`, field);
  return t;
}

/** LocalDate.plusMonths: the same day of a later month, or that month's last day. */
function plusMonths(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = total % 12;
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return `${String(ny).padStart(4, '0')}-${String(nm + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

function oneOf(o: unknown, field: string, ask: string, ...allowed: string[]): string | null {
  const t = text(o, field, 40);
  if (t === null) return null;
  const u = t.toUpperCase().replace(/ /g, '_');
  if (allowed.includes(u)) return u;
  throw new Refusal('VAL-RANGE', ask, field);
}

function requireVersion(ifMatch: number | null, current: number, what: string): void {
  if (ifMatch === null) throw new Refusal('VAL-REQ', `Send the ${what}'s version as If-Match.`, 'If-Match');
  if (ifMatch !== current) throw new Refusal('VERSION-STALE', `Someone changed this ${what} since you opened it. Reload to see their change.`);
}

/** The controller's If-Match: the record's version, null when absent. */
function ifMatchOf(req: MockRequest): number | null {
  const raw = req.headers.get('If-Match');
  if (raw === null || raw.trim() === '') return null;
  let v = raw.trim();
  if (v.startsWith('W/')) v = v.slice(2);
  v = v.replace(/"/g, '');
  if (!/^[+-]?\d+$/.test(v)) throw new Refusal('VAL-FMT', 'If-Match must be the record\'s version, for example "3".', 'version');
  return Number(v);
}

function asVersion(o: unknown): number | null {
  if (o === null || o === undefined) return null;
  const s = String(o).trim();
  if (!/^[+-]?\d+$/.test(s)) throw new Refusal('VAL-FMT', 'The version must be a number.', 'version');
  return Number(s);
}

const bodyOf = (req: MockRequest): Json => (isMap(req.body) ? { ...req.body } : {});

/** Jackson-style canonical form of a request body: top-level keys sorted, as LibrarySupport.hash reads it. */
function hashOf(body: Json): string {
  const sorted: Json = {};
  for (const k of Object.keys(body).sort(cmp)) sorted[k] = body[k];
  return JSON.stringify(sorted);
}

// ------------------------------------------------------------------ search (AnswerSearch)

type SearchMode = 'ALL' | 'ANY';
const STOP = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'shall', 'should', 'must', 'will', 'can', 'are', 'its', 'our', 'your', 'from',
  'each', 'any', 'all', 'not', 'has', 'have', 'able', 'support', 'system', 'solution', 'provide', 'allow', 'allows', 'bank', "bank's", 'you',
  'does', 'how', 'what', 'which', 'who', 'when', 'where', 'into', 'per', 'also', 'than', 'them', 'they', 'their', 'there', 'been', 'being']);

export function searchWords(query: string | null | undefined, mode: SearchMode): string[] {
  if (query === null || query === undefined) return [];
  const out: string[] = [];
  for (const w of query.toLowerCase().split(/[^\p{L}\p{N}'-]+/u)) {
    const t = w.replace(/^['-]+|['-]+$/g, '');
    const keep = mode === 'ALL' ? t.length >= 2 : t.length >= 3 && !STOP.has(t);
    if (keep && !out.includes(t)) out.push(t);
    if (out.length === 8) break;
  }
  return out;
}

function hits(words: readonly string[], mode: SearchMode, ...fields: (string | null)[]): boolean {
  if (!words.length) return true;
  const hay = fields.map((f) => (f ?? '').toLowerCase());
  const has = (w: string) => hay.some((h) => h.includes(w));
  return mode === 'ALL' ? words.every(has) : words.some(has);
}

function score(words: readonly string[], topic: string | null, question: string | null, answer: string | null): number {
  const head = `${topic ?? ''} ${question ?? ''}`.toLowerCase();
  const body = (answer ?? '').toLowerCase();
  return words.reduce((s, w) => s + (head.includes(w) ? 2 : body.includes(w) ? 1 : 0), 0);
}

// ------------------------------------------------------------------ the client-name check (NameCheck)

const ENDING = /\s+(private bank|mutual bank|trust bank|merchant bank|cooperative bank|co-operative bank|building society|bank plc|bank|wealth|plc|limited|ltd|group)$/i;

export function nameForms(name: string | null | undefined): string[] {
  if (!name || !name.trim()) return [];
  const full = name.trim().replace(/\s+/g, ' ');
  let short = full;
  for (let m = ENDING.exec(short); m; m = ENDING.exec(short)) short = short.slice(0, m.index).trim();
  const out = [full];
  if (short !== full && short.replace(/[^\p{L}]/gu, '').length >= 4) out.push(short);
  return out;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const patternOf = (form: string, global = false) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${form.toLowerCase().split(' ').map(escapeRe).join('\\s+')}(?![\\p{L}\\p{N}])`, global ? 'giu' : 'iu');

export function findNames(textIn: string | null | undefined, known: readonly string[]): string[] {
  if (!textIn || !textIn.trim()) return [];
  const out: string[] = [];
  for (const name of known) {
    if (nameForms(name).some((f) => patternOf(f).test(textIn)) && !out.includes(name.trim())) out.push(name.trim());
  }
  return out;
}

export function scrubNames(textIn: string | null, known: readonly string[]): string | null {
  if (textIn === null) return null;
  const forms = known.flatMap((n) => nameForms(n));
  forms.sort((a, b) => b.length - a.length);
  let out = textIn;
  for (const f of forms) {
    const before = out;
    out = before.replace(patternOf(f, true), (...args: unknown[]) => {
      const at = args[args.length - 2] as number;
      let i = at - 1;
      while (i >= 0 && /\s/.test(before[i])) i--;
      return i < 0 || '.!?:'.includes(before[i]) ? 'The bank' : 'the bank';
    });
  }
  return out.split("the bank's bank").join('the bank').split("The bank's bank").join('The bank');
}

// ------------------------------------------------------------------ the handlers

interface Caller {
  readonly login: string;
  readonly name: string;
  readonly grants: readonly LibraryGrant[];
  readonly roles: readonly string[];
}

interface BidLineRow {
  bidRef: string; bidTitle: string; account: string; bu: string; productLine: string; region: string | null; lineRef: string;
  sectionCode: string; sectionName: string; requirement: string; answer: string | null; status: string; origin: string;
  sourceWhere: string | null; sourceRelease: string | null; owner: string | null; approvedAt: string | null; nameFound: string | null;
}

interface Idem {
  readonly operation: string;
  readonly hash: string;
  readonly ref: string;
}

export function libraryMockHandlersFor(apiBasePath: string, access: LibraryMockAccess): MockHandler[] {
  const BASE = `${apiBasePath}/library`;
  const today = () => access.today();
  const stamp = () => `${today()}T00:00:00Z`;

  const answers = (s: MockStore) => s.getDoc<AnswerRow[]>(ANSWERS, () => LIBRARY_ANSWERS.map((a) => ({ ...a })));
  const proofs = (s: MockStore) => s.getDoc<ProofRow[]>(PROOF, () => LIBRARY_PROOF.map((p) => ({ ...p })));
  const promotions = (s: MockStore) => s.getDoc<PromotionRow[]>(PROMOTIONS, () => LIBRARY_PROMOTIONS.map((p) => ({ ...p })));
  const idem = (s: MockStore) => s.getDoc<Record<string, Idem>>(IDEM, () => ({}));

  // ---------------------------------------------------------------- people and access (LibraryAccess)

  const people = () => access.people();
  const nameOf = (login: string | null) => (login ? people().find((p) => p.login === login)?.name ?? SERVICE_ONLY[login] ?? login : null);
  const personOf = (login: string | null) => (login ? { login, name: nameOf(login) } : null);
  const isPerson = (login: string) => people().some((p) => p.login === login) || login in SERVICE_ONLY;

  const callerOf = (req: MockRequest): Caller => {
    const c = access.caller(req);
    if (!c) throw new Refusal('AUTH-REQUIRED', 'Sign in to continue.');
    const p = people().find((x) => x.login === c.login);
    const grants = p?.grants ?? [];
    return { login: c.login, name: p?.name ?? c.login, grants, roles: [...new Set(grants.map((g) => g.role))] };
  };

  const permits = (g: LibraryGrant, perm: string) => (PERMISSIONS[perm] ?? []).includes(g.role);
  const matches = (grant: string | null | undefined, rec: string | null) => grant === null || grant === undefined || grant === rec;
  /** A record with no region is in every region of its line. */
  const contains = (g: LibraryGrant, bu: string, pl: string, region: string | null) =>
    matches(g.bu, bu) && matches(g.productLine, pl) && matches(g.region, region === null ? g.region ?? null : region);
  const rolesOn = (c: Caller, bu: string, pl: string, region: string | null) =>
    [...new Set(c.grants.filter((g) => contains(g, bu, pl, region)).map((g) => g.role))].sort(cmp);
  const may = (c: Caller, perm: string, bu: string, pl: string, region: string | null) =>
    c.grants.some((g) => permits(g, perm) && contains(g, bu, pl, region));
  const holds = (c: Caller, perm: string) => c.grants.some((g) => permits(g, perm));
  const require = (c: Caller, perm: string, bu: string, pl: string, region: string | null) => {
    const withPerm = c.grants.filter((g) => permits(g, perm));
    if (!withPerm.length) throw new Refusal('ACCESS-NO-PERMISSION', 'None of your roles allows this.');
    if (!withPerm.some((g) => contains(g, bu, pl, region))) {
      throw new Refusal('ACCESS-OUT-OF-SCOPE', 'This record is outside the business unit, product line or region your roles cover.');
    }
  };
  const requireHeld = (c: Caller, perm: string) => {
    if (!holds(c, perm)) throw new Refusal('ACCESS-NO-PERMISSION', 'None of your roles allows this.');
  };
  const requireScreen = (screens: readonly string[], roles: readonly string[]) => {
    if (!access.screenAllowed(screens, roles)) throw new Refusal('ACCESS-SCREEN', 'This screen is not part of your role. Ask an administrator if you need it.');
  };
  const fields = (screen: 'DS-KNW-06' | 'DS-KNW-13' | 'DS-KNW-07', resource: string, roles: readonly string[], owner: boolean): Access => {
    const policy = access.policies[screen];
    const out: Access = {};
    for (const f of policy.fields) {
      if ((f.resource ?? '') !== resource) continue;
      const mode = resolveFieldMode(policy, f.field, { personas: roles, isOwner: owner, isHolder: false });
      if (mode !== 'hidden') out[f.field] = mode;
    }
    return out;
  };
  /** LibraryAccess.requireEdit: the first field, in sorted order, the person may not change. */
  const requireEdit = (fa: Access, keys: Iterable<string>) => {
    for (const k of [...new Set(keys)].sort(cmp)) {
      const a = fa[k];
      if (a === 'read') throw new Refusal('FIELD-READ-ONLY', `You can see ${label(k)} but not change it.`, k);
      if (!a) throw new Refusal('FIELD-HIDDEN', `You cannot change ${label(k)}.`, k);
    }
  };
  const visible = (full: Json, fa: Access, structural: ReadonlySet<string>) =>
    Object.fromEntries(Object.entries(full).filter(([k]) => structural.has(k) || k in fa));

  // ---------------------------------------------------------------- idempotency (LibrarySupport.replay)

  const replay = (s: MockStore, c: Caller, req: MockRequest, operation: string, body: Json): string | null => {
    const key = req.headers.get('Idempotency-Key');
    if (key === null || !key.trim()) throw new Refusal('VAL-REQ', 'Send an Idempotency-Key header with this request.', 'Idempotency-Key', 400);
    const k = key.trim();
    if (k.length < 8 || k.length > 64) throw new Refusal('VAL-FMT', 'The Idempotency-Key must be 8 to 64 characters.', 'Idempotency-Key');
    const seen = idem(s)[`${c.login}|${k}`];
    if (!seen) return null;
    if (seen.operation !== operation || seen.hash !== hashOf(body)) {
      throw new Refusal('VAL-IDEMPOTENCY', 'This Idempotency-Key was used for a different request. Use a new key.', 'Idempotency-Key');
    }
    return seen.ref;
  };
  const remember = (s: MockStore, c: Caller, req: MockRequest, operation: string, body: Json, ref: string) => {
    s.setDoc(IDEM, { ...idem(s), [`${c.login}|${req.headers.get('Idempotency-Key')!.trim()}`]: { operation, hash: hashOf(body), ref } });
  };

  // ---------------------------------------------------------------- known names and bid lines (LibraryDao)

  const bidLineRows = (s: MockStore): BidLineRow[] => {
    const out: BidLineRow[] = [];
    for (const seed of [...BID_SEEDS].sort((a, b) => cmp(a.bid.ref, b.bid.ref))) {
      const bid = seed.bid;
      const lines = bidLines(s, bid.ref);
      const order = (l: Line) => bid.sections.findIndex((x) => x.code === l.sectionCode);
      const sorted = lines.map((l, i) => ({ l, i })).sort((a, b) => order(a.l) - order(b.l) || a.i - b.i || cmp(a.l.ref, b.l.ref));
      for (const { l } of sorted) {
        out.push({
          bidRef: bid.ref, bidTitle: bid.title, account: bid.account, bu: PRODUCT_LINE_BU[bid.productLine] ?? 'WEALTH', productLine: bid.productLine,
          region: OPPORTUNITY_REGIONS[bid.account] ?? null, lineRef: l.ref, sectionCode: l.sectionCode,
          sectionName: bid.sections.find((x) => x.code === l.sectionCode)?.name ?? l.sectionCode, requirement: l.requirement, answer: l.answer,
          status: l.status, origin: l.origin, sourceWhere: l.source?.where ?? null, sourceRelease: l.source?.release ?? null, owner: l.owner,
          approvedAt: l.approvedAt, nameFound: l.nameFound,
        });
      }
    }
    return out;
  };
  const bidLine = (s: MockStore, bidRef: string, lineRef: string) => bidLineRows(s).find((l) => l.bidRef === bidRef && l.lineRef === lineRef);

  /** Every client name we know, in one sorted list without repeats (LibraryDao.knownClientNames). */
  const known = (s: MockStore): string[] => {
    const all = new Set<string>();
    for (const seed of BID_SEEDS) all.add(seed.bid.account);
    for (const a of Object.keys(OPPORTUNITY_REGIONS)) if (a !== 'Northgate Mutual Bank') all.add(a);
    for (const l of bidLineRows(s)) if (l.nameFound) all.add(l.nameFound);
    for (const p of proofs(s)) if (p.client) all.add(p.client);
    return [...all].sort(cmp);
  };

  // ================================================================ answers (AnswerService)

  const ANSWER_STRUCTURAL = new Set(['ref', 'status', 'stale', 'version', 'access', 'actions', 'useCount', 'productLine', 'reviewedOn', 'reviewedBy',
    'submittedBy', 'approvedBy', 'approvedOn', 'retireReason', 'promotedFrom', 'score', 'usable']);
  const ANSWER_WRITABLE = new Set(['topic', 'question', 'answerText', 'kind', 'region', 'owner', 'source', 'reviewDate']);
  const CONTENT = new Set(['topic', 'question', 'answerText', 'source', 'sourceRelease']);
  const VIEWS = ['all', 'current', 'stale', 'in_review', 'draft', 'retired', 'mine'];

  const isStale = (a: AnswerRow) => a.reviewDue < today();
  const answerAccess = (roles: readonly string[], kind: string, owner: boolean): Access => {
    const fa = fields(SCREEN_ANSWERS, 'answer', roles, owner);
    if (kind === 'SECURITY' && !owner) {
      for (const k of ['topic', 'question', 'answerText', 'source', 'reviewDate']) if (fa[k] === 'edit') fa[k] = 'read';
    }
    return fa;
  };
  const accessOf = (c: Caller, a: AnswerRow) => answerAccess(rolesOn(c, a.bu, a.productLine, a.region), a.kind, a.owner === c.login);
  const answerVisible = (c: Caller, a: AnswerRow) =>
    may(c, 'LIBRARY_READ', a.bu, a.productLine, a.region) &&
    (a.status === 'APPROVED' || may(c, 'LIBRARY_ANSWER_EDIT', a.bu, a.productLine, a.region) || may(c, 'LIBRARY_APPROVE', a.bu, a.productLine, a.region));
  const inView = (c: Caller, a: AnswerRow, view: string) => {
    const stale = a.status === 'APPROVED' && isStale(a);
    switch (view) {
      case 'current': return a.status === 'APPROVED' && !stale;
      case 'stale': return stale;
      case 'in_review': return a.status === 'IN_REVIEW';
      case 'draft': return a.status === 'DRAFT';
      case 'retired': return a.status === 'RETIRED';
      case 'mine': return a.owner === c.login && a.status !== 'RETIRED';
      default: return a.status !== 'RETIRED';
    }
  };
  const sourceOf = (a: AnswerRow) => (a.sourceText === null ? null : map('text', a.sourceText, 'release', a.sourceRelease));
  const sourceIn = (raw: unknown): [string | null, string | null] => {
    if (raw === null || raw === undefined) return [null, null];
    if (isMap(raw)) return [text(raw['text'], 'source', 400), text(raw['release'], 'source', 20)];
    return [text(raw, 'source', 400), null];
  };
  const regionIn = (raw: unknown): string | null => {
    const r = text(raw, 'region', 40);
    if (r === null) return null;
    if (!REGIONS.some((x) => x.code === r)) throw new Refusal('VAL-RANGE', 'Pick a region from the list, or leave it empty for every region.', 'region');
    return r;
  };
  const ownerChoices = (kind: string, bu: string, pl: string): [string, string][] => {
    const role = kind === 'SECURITY' ? 'TEC' : 'CED';
    const rows: { login: string; name: string; role: string; bu?: string | null; productLine?: string | null }[] = [];
    for (const p of people()) for (const g of p.grants) if (g.role === role) rows.push({ login: p.login, name: p.name, role: g.role, bu: g.bu, productLine: g.productLine });
    rows.sort((a, b) => cmp(a.name, b.name) || cmp(a.role, b.role));
    const out = new Map<string, string>();
    for (const h of rows) if ((h.bu == null || h.bu === bu) && (h.productLine == null || h.productLine === pl) && !out.has(h.login)) out.set(h.login, h.name);
    return [...out.entries()];
  };
  const ownerFor = (login: string, kind: string, bu: string, pl: string): string => {
    if (!ownerChoices(kind, bu, pl).some(([l]) => l === login)) {
      throw new Refusal('VAL-RANGE', kind === 'SECURITY'
        ? "A security answer's owner must be a technical lead on this product line."
        : "An answer's owner must be a content editor on this product line.", 'owner');
    }
    if (!isPerson(login)) throw new Refusal('VAL-RANGE', `There is no active person ${login}.`, 'owner');
    return login;
  };

  interface Check { code: string; reason: string; field?: string }

  const check = (c: Caller, a: AnswerRow, action: string): Check | null => {
    const editor = may(c, 'LIBRARY_ANSWER_EDIT', a.bu, a.productLine, a.region);
    const approver = may(c, 'LIBRARY_APPROVE', a.bu, a.productLine, a.region);
    const owner = a.owner === c.login;
    const security = a.kind === 'SECURITY';
    const ownerName = nameOf(a.owner);
    switch (action) {
      case 'submit':
        if (!editor) return { code: 'ACCESS-NO-PERMISSION', reason: 'Only the answer\'s editors send it for approval.' };
        if (security && !owner) return { code: 'LIBRARY-OWNER', reason: `Only ${ownerName}, the owner, sends a security answer for approval.` };
        if (a.status !== 'DRAFT') return { code: 'LIBRARY-STATE', reason: 'Only a draft can be sent for approval.' };
        if (a.sourceText === null) return { code: 'VAL-REQ', reason: 'Add the source before sending it for approval.', field: 'source' };
        return null;
      case 'approve':
      case 'return':
        if (!approver) return { code: 'ACCESS-NO-PERMISSION', reason: 'Only the product line approver approves or returns answers.' };
        if (a.status !== 'IN_REVIEW') return { code: 'LIBRARY-STATE', reason: 'Only an answer waiting for approval can be approved or returned.' };
        if (owner) return { code: 'LINE-FOUR-EYES', reason: 'You own this answer, so someone else approves it.' };
        return null;
      case 'review':
        if (!editor) return { code: 'ACCESS-NO-PERMISSION', reason: 'Only the answer\'s owner or a content editor reviews it.' };
        if (security ? !owner : !(owner || rolesOn(c, a.bu, a.productLine, a.region).includes('CED'))) {
          return { code: 'LIBRARY-OWNER', reason: `Only ${ownerName}, the owner, reviews this answer.` };
        }
        if (a.status !== 'APPROVED') return { code: 'LIBRARY-STATE', reason: 'Only an approved answer is reviewed. A draft goes for approval instead.' };
        return null;
      case 'retire':
        if (!editor) return { code: 'ACCESS-NO-PERMISSION', reason: 'Only the answer\'s editors retire it.' };
        if (security && !owner) return { code: 'LIBRARY-OWNER', reason: `Only ${ownerName}, the owner, retires a security answer.` };
        if (a.status === 'RETIRED') return { code: 'LIBRARY-STATE', reason: 'This answer is already retired.' };
        return null;
      default:
        return null;
    }
  };
  const checkUse = (a: AnswerRow): Check | null => {
    if (a.status !== 'APPROVED') return { code: 'LIBRARY-STATE', reason: 'Only an approved answer can be used in a bid.' };
    if (isStale(a) && STALE_BLOCKS_USE) {
      return { code: 'LIBRARY-STALE', reason: `This answer was due for review on ${a.reviewDue}. Ask ${nameOf(a.owner)} to review it before it is used.` };
    }
    return null;
  };
  const requireNoNames = (s: MockStore, t: string) => {
    const found = findNames(t, known(s));
    if (found.length) throw new Refusal('LIBRARY-NAME-FOUND', `The answer names ${found.join(', ')}. Take the client's name out first.`, 'answerText');
  };

  const promotionOf = (s: MockStore, ref: string) => promotions(s).find((p) => p.answerRef === ref);

  const answerView = (s: MockStore, c: Caller, a: AnswerRow): Json => {
    const p = promotionOf(s, a.ref);
    const full = map(
      'ref', a.ref, 'kind', a.kind, 'topic', a.topic, 'question', a.question, 'answerText', a.answerText, 'status', a.status,
      'stale', a.status === 'APPROVED' && isStale(a), 'owner', personOf(a.owner), 'source', sourceOf(a), 'reviewDate', a.reviewDue,
      'region', a.region, 'productLine', a.productLine,
      'reviewedOn', a.reviewedAt?.slice(0, 10), 'reviewedBy', a.reviewedAt ? personOf(a.reviewedBy) : null,
      'submittedBy', personOf(a.submittedBy), 'approvedBy', personOf(a.approvedBy), 'approvedOn', a.approvedBy ? a.approvedAt?.slice(0, 10) : null,
      'approvalNote', a.approvalNote, 'retireReason', a.retireReason, 'useCount', a.useCount,
      'promotedFrom', p ? { bidRef: p.bidRef, lineRef: p.lineRef } : null, 'version', a.version,
    );
    const fa = accessOf(c, a);
    const out: Json = visible(full, fa, ANSWER_STRUCTURAL);
    out['access'] = fa;
    const editable = a.status !== 'RETIRED' && Object.values(fa).includes('edit') && may(c, 'LIBRARY_ANSWER_EDIT', a.bu, a.productLine, a.region);
    const actions: Json = { edit: verdict(editable, a.status === 'RETIRED' ? 'This answer is retired.' : 'You can read this answer but not change it.') };
    for (const act of ['submit', 'approve', 'return', 'review', 'retire']) {
      const ch = check(c, a, act);
      actions[act] = verdict(ch === null, ch?.reason ?? null);
    }
    const use = checkUse(a);
    actions['use'] = verdict(use === null, use?.reason ?? null);
    out['actions'] = actions;
    return out;
  };

  const createInfo = (c: Caller): Json => {
    if (!holds(c, 'LIBRARY_ANSWER_EDIT')) return { ok: false, reason: 'You can find answers here but not add them.' };
    const g = c.grants.find((x) => permits(x, 'LIBRARY_ANSWER_EDIT') && x.productLine);
    if (!g) return { ok: false, reason: 'Your editing role is not held at a product line.' };
    const pl = g.productLine!;
    const bu = g.bu ?? PRODUCT_LINE_BU[pl];
    const roles = rolesOn(c, bu, pl, null);
    const kind = roles.includes('CED') ? 'STANDARD' : 'SECURITY';
    return {
      ok: true, productLine: pl, kind, access: answerAccess(roles, kind, true),
      owners: ownerChoices(kind, bu, pl).map(([login, name]) => ({ login, name })),
      reviewDate: plusMonths(today(), REVIEW_MONTHS[kind]), regions: REGIONS.map((r) => ({ ...r })),
    };
  };

  const openAnswer = (s: MockStore, c: Caller, ref: string): AnswerRow => {
    const a = answers(s).find((x) => x.ref === ref);
    if (!a) throw new Refusal('NOT-FOUND', `There is no answer ${ref}.`);
    require(c, 'LIBRARY_READ', a.bu, a.productLine, a.region);
    requireScreen([SCREEN_ANSWERS], rolesOn(c, a.bu, a.productLine, a.region));
    if (!answerVisible(c, a)) throw new Refusal('NOT-FOUND', `There is no answer ${ref}.`);
    return a;
  };
  const saveAnswer = (s: MockStore, next: AnswerRow) => s.setDoc(ANSWERS, answers(s).map((x) => (x.ref === next.ref ? next : x)));

  const listAnswers = (req: MockRequest, s: MockStore): MockResponse => {
    const c = callerOf(req);
    requireHeld(c, 'LIBRARY_READ');
    requireScreen([SCREEN_ANSWERS], c.roles);
    const status = req.query.get('status');
    const view = status === null || !status.trim() ? 'all' : status.trim().toLowerCase();
    if (!VIEWS.includes(view)) throw new Refusal('VAL-RANGE', 'Filter by all, current, stale, in_review, draft, retired or mine.', 'status');
    const kindQ = req.query.get('kind');
    const k = kindQ === null || !kindQ.trim() ? null : oneOf(kindQ, 'kind', 'Filter by standard or security answers.', 'STANDARD', 'SECURITY');
    const words = searchWords(req.query.get('q'), 'ALL');
    const sorted = [...answers(s)].sort((a, b) => cmp(a.topic, b.topic) || cmp(a.question, b.question) || cmp(a.ref, b.ref));
    const seen = sorted.filter((a) => hits(words, 'ALL', a.topic, a.question, a.answerText) && answerVisible(c, a) && (k === null || a.kind === k));
    const counts: Record<string, number> = {};
    for (const v of VIEWS) counts[v] = seen.filter((a) => inView(c, a, v)).length;
    const rows = seen.filter((a) => inView(c, a, view));
    if (words.length) {
      rows.sort((a, b) => score(words, b.topic, b.question, b.answerText) - score(words, a.topic, a.question, a.answerText) || cmp(a.topic, b.topic) || cmp(a.question, b.question));
    }
    const items = rows.map((a) => answerView(s, c, a));
    return plain({ items, total: items.length, counts, create: createInfo(c) });
  };

  const findAnswers = (req: MockRequest, s: MockStore): MockResponse => {
    const c = callerOf(req);
    requireHeld(c, 'LIBRARY_READ');
    requireScreen([SCREEN_ANSWERS, SCREEN_WORKBENCH], c.roles);
    let query = req.query.get('q');
    let productLine: string | null = null;
    const bidRef = req.query.get('bidRef');
    const lineRef = req.query.get('lineRef');
    if (bidRef !== null && bidRef.trim()) {
      if (lineRef === null || !lineRef.trim()) throw new Refusal('VAL-REQ', 'Name the line as well as the bid.', 'lineRef');
      const line = bidLine(s, bidRef.trim(), lineRef.trim());
      if (!line) throw new Refusal('NOT-FOUND', `There is no line ${lineRef} on bid ${bidRef}.`);
      require(c, 'LIBRARY_READ', line.bu, line.productLine, line.region);
      productLine = line.productLine;
      if (query === null || !query.trim()) query = line.requirement;
    }
    if (query === null || !query.trim()) throw new Refusal('VAL-REQ', 'Type what to look for, or name a bid line.', 'q');
    const kindQ = req.query.get('kind');
    const k = kindQ === null || !kindQ.trim() ? null : oneOf(kindQ, 'kind', 'Look for standard or security answers.', 'STANDARD', 'SECURITY');
    const limitQ = req.query.get('limit');
    let max = 5;
    if (limitQ !== null) {
      if (!/^[+-]?\d+$/.test(limitQ.trim())) throw new Refusal('VAL-FMT', 'limit must be a whole number.', 'limit');
      max = Number(limitQ.trim());
    }
    if (max < 1 || max > 20) throw new Refusal('VAL-RANGE', 'Ask for between 1 and 20 answers.', 'limit');
    const words = searchWords(query, 'ANY');
    const scored: [AnswerRow, number][] = [];
    for (const a of answers(s)) {
      if (!words.length || !hits(words, 'ANY', a.topic, a.question, a.answerText)) continue;
      if (a.status !== 'APPROVED' || (k !== null && a.kind !== k) || (productLine !== null && a.productLine !== productLine)
        || !may(c, 'LIBRARY_READ', a.bu, a.productLine, a.region)) continue;
      const sc = score(words, a.topic, a.question, a.answerText);
      if (sc > 0) scored.push([a, sc]);
    }
    scored.sort((x, y) => y[1] - x[1] || Number(isStale(x[0])) - Number(isStale(y[0])) || y[0].useCount - x[0].useCount || cmp(x[0].ref, y[0].ref));
    const items = scored.slice(0, max).map(([a, sc]) => {
      const use = checkUse(a);
      return map('ref', a.ref, 'kind', a.kind, 'topic', a.topic, 'question', a.question, 'answerText', a.answerText, 'owner', personOf(a.owner),
        'source', sourceOf(a), 'reviewDate', a.reviewDue, 'stale', isStale(a), 'score', sc, 'usable', verdict(use === null, use?.reason ?? null),
        'version', a.version);
    });
    return plain({ items, words });
  };

  const unknownAnswerKeys = (keys: Iterable<string>) => {
    for (const k of keys) if (!ANSWER_WRITABLE.has(k)) throw new Refusal('VAL-UNKNOWN', `An answer has no field ${k} that can be written.`, k);
  };

  const nextRef = (prefix: string, refs: readonly string[]) =>
    `${prefix}-${String(Math.max(0, ...refs.map((r) => Number(r.split('-')[1]) || 0)) + 1).padStart(4, '0')}`;

  const createAnswer = (req: MockRequest, s: MockStore): MockResponse => {
    const body = bodyOf(req);
    const c = callerOf(req);
    requireHeld(c, 'LIBRARY_ANSWER_EDIT');
    const replayed = replay(s, c, req, 'createAnswer', body);
    if (replayed) return withEtag(answerView(s, c, openAnswer(s, c, replayed)), 201, { Location: `${BASE}/answers/${replayed}`, 'Idempotent-Replayed': 'true' });
    let pl = text(body['productLine'], 'productLine', 60);
    if (pl === null) {
      const g = c.grants.find((x) => permits(x, 'LIBRARY_ANSWER_EDIT') && x.productLine);
      if (!g) throw new Refusal('VAL-REQ', 'Pick the product line the answer belongs to.', 'productLine');
      pl = g.productLine!;
    }
    const bu = PRODUCT_LINE_BU[pl];
    if (!bu) throw new Refusal('VAL-RANGE', `There is no product line ${pl}.`, 'productLine');
    const region = regionIn(body['region']);
    require(c, 'LIBRARY_ANSWER_EDIT', bu, pl, region);
    const roles = rolesOn(c, bu, pl, region);
    requireScreen([SCREEN_ANSWERS], roles);
    const kind = roles.includes('CED') ? 'STANDARD' : 'SECURITY';
    const ownerLogin = text(body['owner'], 'owner', 120);
    const owner = ownerLogin === null ? c.login : ownerFor(ownerLogin, kind, bu, pl);
    const fa = answerAccess(roles, kind, owner === c.login);
    const keys = new Set(Object.keys(body));
    keys.delete('productLine');
    unknownAnswerKeys([...keys].sort(cmp));
    if (ownerLogin === null) keys.delete('owner');
    requireEdit(fa, keys);
    if (kind === 'SECURITY' && owner !== c.login) throw new Refusal('LIBRARY-OWNER', 'A security answer is written by its owner. Make yourself the owner.', 'owner');
    const topic = required(body['topic'], 'topic', 120, 'Give the answer a topic, for example Client onboarding.');
    const question = required(body['question'], 'question', 1000, 'Write the question this answer answers.');
    const answerText = required(body['answerText'], 'answerText', 8000, 'Write the answer.');
    const [src, rel] = sourceIn(body['source']);
    const due = futureDate(body['reviewDate'], 'reviewDate') ?? plusMonths(today(), REVIEW_MONTHS[kind]);
    const ref = nextRef('ANS', answers(s).map((a) => a.ref));
    const row: AnswerRow = {
      ref, kind, topic, question, answerText, status: 'DRAFT', owner, sourceText: src, sourceRelease: rel, reviewDue: due, reviewedBy: null,
      reviewedAt: null, submittedBy: null, approvedBy: null, approvedAt: null, approvalNote: null, retireReason: null, useCount: 0, bu,
      productLine: pl, region, version: 1,
    };
    s.setDoc(ANSWERS, [...answers(s), row]);
    remember(s, c, req, 'createAnswer', body, ref);
    return withEtag(answerView(s, c, openAnswer(s, c, ref)), 201, { Location: `${BASE}/answers/${ref}` });
  };

  /** A date after the business date and no more than three years ahead. */
  function futureDate(o: unknown, field: string): string | null {
    const d = date(o, field);
    if (d === null) return null;
    if (d <= today()) throw new Refusal('VAL-RANGE', `Pick a date after today for ${label(field)}.`, field);
    if (d > plusMonths(today(), MAX_MONTHS_AHEAD)) throw new Refusal('VAL-RANGE', `Pick a date within three years for ${label(field)}.`, field);
    return d;
  }

  const updateAnswer = (req: MockRequest, s: MockStore): MockResponse => {
    const body = bodyOf(req);
    const bodyVersion = body['version'];
    delete body['version'];
    const c = callerOf(req);
    const a = openAnswer(s, c, req.params['ref']);
    require(c, 'LIBRARY_ANSWER_EDIT', a.bu, a.productLine, a.region);
    const im = ifMatchOf(req);
    requireVersion(im !== null ? im : asVersion(bodyVersion), a.version, 'answer');
    const keys = Object.keys(body).sort(cmp);
    unknownAnswerKeys(keys);
    requireEdit(accessOf(c, a), keys);
    if (a.status === 'RETIRED') throw new Refusal('LIBRARY-STATE', 'This answer is retired. It can no longer change.');
    if (keys.includes('reviewDate') && a.status === 'APPROVED') {
      throw new Refusal('LIBRARY-STATE', 'Mark the answer as reviewed to move the review date of an approved answer.', 'reviewDate');
    }
    const next: AnswerRow = { ...a };
    const changed = new Set<string>();
    const put = <K extends keyof AnswerRow>(col: K, key: string, to: AnswerRow[K]) => {
      if (next[col] !== to) {
        next[col] = to;
        changed.add(key);
      }
    };
    if (keys.includes('topic')) put('topic', 'topic', required(body['topic'], 'topic', 120, 'Give the answer a topic.'));
    if (keys.includes('question')) put('question', 'question', required(body['question'], 'question', 1000, 'Write the question this answer answers.'));
    if (keys.includes('answerText')) put('answerText', 'answerText', required(body['answerText'], 'answerText', 8000, 'Write the answer.'));
    if (keys.includes('source')) {
      const [t, r] = sourceIn(body['source']);
      put('sourceText', 'source', t);
      put('sourceRelease', 'sourceRelease', r);
    }
    if (keys.includes('region')) {
      const r = regionIn(body['region']);
      if (r !== null && !may(c, 'LIBRARY_ANSWER_EDIT', a.bu, a.productLine, r)) throw new Refusal('ACCESS-OUT-OF-SCOPE', 'That region is outside the scope your roles cover.', 'region');
      put('region', 'region', r);
    }
    if (keys.includes('owner')) {
      const login = required(body['owner'], 'owner', 120, "Pick the answer's owner.");
      put('owner', 'owner', ownerFor(login, a.kind, a.bu, a.productLine));
    }
    if (keys.includes('reviewDate')) {
      const d = futureDate(body['reviewDate'], 'reviewDate');
      if (d === null) throw new Refusal('VAL-REQ', 'Pick a review date.', 'reviewDate');
      put('reviewDue', 'reviewDate', d);
    }
    if (!changed.size) return withEtag(answerView(s, c, a));
    const approvalLost = [...changed].some((k) => CONTENT.has(k)) && (a.status === 'APPROVED' || a.status === 'IN_REVIEW');
    if (approvalLost) Object.assign(next, { status: 'DRAFT', approvedBy: null, approvedAt: null, submittedBy: null });
    next.version = a.version + 1;
    saveAnswer(s, next);
    return withEtag(answerView(s, c, openAnswer(s, c, a.ref)));
  };

  const answerAction = (req: MockRequest, s: MockStore, action: string): MockResponse => {
    const body = bodyOf(req);
    const c = callerOf(req);
    const a = openAnswer(s, c, req.params['ref']);
    const refused = check(c, a, action);
    if (refused) throw new Refusal(refused.code, refused.reason, refused.field);
    const im = ifMatchOf(req);
    requireVersion(im !== null ? im : asVersion(body['version']), a.version, 'answer');
    const next: AnswerRow = { ...a, version: a.version + 1 };
    if (action === 'submit') {
      requireNoNames(s, `${a.question}\n${a.answerText}`);
      Object.assign(next, { status: 'IN_REVIEW', submittedBy: c.login, approvalNote: null });
    } else if (action === 'approve') {
      const note = text(body['note'], 'approvalNote', 2000);
      if (note !== null) requireEdit(accessOf(c, a), ['approvalNote']);
      requireNoNames(s, `${a.question}\n${a.answerText}`);
      Object.assign(next, { status: 'APPROVED', approvedBy: c.login, approvedAt: stamp(), approvalNote: note });
      if (!(a.reviewDue > today())) next.reviewDue = plusMonths(today(), REVIEW_MONTHS[a.kind]);
    } else if (action === 'return') {
      requireEdit(accessOf(c, a), ['approvalNote']);
      const note = required(body['note'], 'approvalNote', 2000, 'Say what needs to change. The owner sees your note.');
      Object.assign(next, { status: 'DRAFT', approvalNote: note, submittedBy: null });
    } else if (action === 'review') {
      const due = futureDate(body['reviewDate'], 'reviewDate') ?? plusMonths(today(), REVIEW_MONTHS[a.kind]);
      Object.assign(next, { reviewDue: due, reviewedBy: c.login, reviewedAt: stamp() });
    } else {
      const reason = required(body['reason'], 'retireReason', 2000, 'Say why the answer is retired, for example what replaces it.');
      Object.assign(next, { status: 'RETIRED', retireReason: reason });
    }
    saveAnswer(s, next);
    return withEtag(answerView(s, c, openAnswer(s, c, a.ref)));
  };

  const useAnswer = (req: MockRequest, s: MockStore): MockResponse => {
    const body = bodyOf(req);
    const c = callerOf(req);
    const ref = req.params['ref'];
    const a = answers(s).find((x) => x.ref === ref);
    if (!a) throw new Refusal('NOT-FOUND', `There is no answer ${ref}.`);
    require(c, 'LIBRARY_READ', a.bu, a.productLine, a.region);
    requireScreen([SCREEN_ANSWERS, SCREEN_WORKBENCH], rolesOn(c, a.bu, a.productLine, a.region));
    if (!answerVisible(c, a)) throw new Refusal('NOT-FOUND', `There is no answer ${ref}.`);
    const refused = checkUse(a);
    if (refused) throw new Refusal(refused.code, refused.reason);
    text(body['bidRef'], 'bidRef', 40);
    text(body['lineRef'], 'lineRef', 40);
    saveAnswer(s, { ...a, useCount: a.useCount + 1 });
    return plain(map('ref', a.ref, 'question', a.question, 'answerText', a.answerText, 'source', sourceOf(a), 'reviewDate', a.reviewDue, 'useCount', a.useCount + 1));
  };

  // ================================================================ promotions (PromotionService)

  const PROMO_STRUCTURAL = new Set(['bidRef', 'bidTitle', 'lineRef', 'section', 'requirement', 'lineStatus', 'origin', 'approvedAt', 'answerRef',
    'answerStatus', 'promotedOn', 'lineOwner', 'suggested']);
  const PROMO_WRITABLE = new Set(['question', 'wording', 'topic', 'kind', 'owner', 'source', 'reviewDate']);

  const defaultSource = (l: BidLineRow): [string, string | null] => {
    const where = `Bid ${l.bidRef}, line ${l.lineRef}${l.sourceWhere === null ? '' : `, from ${l.sourceWhere}`}`;
    return [where.length > 400 ? where.slice(0, 400) : where, l.sourceRelease];
  };

  const candidateView = (c: Caller, l: BidLineRow, names: readonly string[]): Json => {
    const fa = fields(SCREEN_PROMOTE, 'promotion', rolesOn(c, l.bu, l.productLine, l.region), false);
    const [src, rel] = defaultSource(l);
    const full = map(
      'bidRef', l.bidRef, 'bidTitle', l.bidTitle, 'lineRef', l.lineRef, 'section', { code: l.sectionCode, name: l.sectionName },
      'requirement', l.requirement, 'lineStatus', l.status, 'origin', l.origin, 'approvedAt', l.approvedAt, 'lineOwner', personOf(l.owner),
      'bidAnswer', l.answer, 'namesFound', findNames(l.answer, names),
      'suggested', map('wording', scrubNames(l.answer, names), 'topic', l.sectionName,
        'kind', l.sectionName.toLowerCase().includes('security') ? 'SECURITY' : 'STANDARD', 'source', map('text', src, 'release', rel)),
    );
    const out: Json = visible(full, fa, PROMO_STRUCTURAL);
    out['access'] = fa;
    return out;
  };

  const promotedRows = (s: MockStore) =>
    [...promotions(s)].sort((a, b) => cmp(b.promotedAt, a.promotedAt) || promotions(s).indexOf(b) - promotions(s).indexOf(a));

  const promotedView = (s: MockStore, c: Caller, p: PromotionRow): Json => {
    const fa = fields(SCREEN_PROMOTE, 'promotion', rolesOn(c, p.bu, p.productLine, null), false);
    const l = bidLine(s, p.bidRef, p.lineRef);
    const a = answers(s).find((x) => x.ref === p.answerRef);
    const full = map(
      'bidRef', p.bidRef, 'bidTitle', l?.bidTitle, 'lineRef', p.lineRef, 'requirement', l?.requirement, 'lineOwner', personOf(p.lineOwner),
      'bidAnswer', l?.answer, 'namesFound', p.namesRemoved === null ? [] : p.namesRemoved.split('; '), 'answerRef', p.answerRef,
      'answerStatus', a?.status, 'question', a?.question, 'promotedBy', personOf(p.promotedBy), 'promotedOn', p.promotedAt.slice(0, 10),
    );
    const out: Json = visible(full, fa, PROMO_STRUCTURAL);
    out['access'] = fa;
    return out;
  };

  const promotableRows = (s: MockStore) => {
    const done = new Set(promotions(s).map((p) => `${p.bidRef}/${p.lineRef}`));
    return bidLineRows(s).filter((l) => (l.status === 'APPROVED' || l.status === 'LOCKED') && l.answer !== null && !done.has(`${l.bidRef}/${l.lineRef}`));
  };

  const listCandidates = (req: MockRequest, s: MockStore): MockResponse => {
    const c = callerOf(req);
    requireHeld(c, 'LIBRARY_PROMOTE');
    requireScreen([SCREEN_PROMOTE], c.roles);
    const only = req.query.get('bidRef');
    const names = known(s);
    const items: Json[] = [];
    const bids = new Map<string, { ref: string; title: string; count: number }>();
    for (const l of promotableRows(s)) {
      if (!may(c, 'LIBRARY_PROMOTE', l.bu, l.productLine, l.region)) continue;
      const b = bids.get(l.bidRef) ?? { ref: l.bidRef, title: l.bidTitle, count: 0 };
      b.count++;
      bids.set(l.bidRef, b);
      if (only !== null && only.trim() && only.trim() !== l.bidRef) continue;
      items.push(candidateView(c, l, names));
    }
    const owners: Json = {};
    const reviewDates: Json = {};
    const g = c.grants.find((x) => permits(x, 'LIBRARY_PROMOTE') && x.productLine);
    if (g) {
      for (const kind of ['STANDARD', 'SECURITY']) {
        owners[kind] = ownerChoices(kind, g.bu ?? PRODUCT_LINE_BU[g.productLine!], g.productLine!).map(([login, name]) => ({ login, name }));
        reviewDates[kind] = plusMonths(today(), REVIEW_MONTHS[kind]);
      }
    }
    return plain({ items, total: items.length, bids: [...bids.values()], owners, reviewDates });
  };

  const listPromotions = (req: MockRequest, s: MockStore): MockResponse => {
    const c = callerOf(req);
    requireHeld(c, 'LIBRARY_READ');
    requireScreen([SCREEN_PROMOTE], c.roles);
    const items: Json[] = [];
    for (const p of promotedRows(s)) {
      if (!may(c, 'LIBRARY_READ', p.bu, p.productLine, null)) continue;
      const editor = may(c, 'LIBRARY_PROMOTE', p.bu, p.productLine, null);
      if (!editor && p.lineOwner !== c.login) continue;
      items.push(promotedView(s, c, p));
    }
    return plain({ items, total: items.length, scope: holds(c, 'LIBRARY_PROMOTE') ? 'all' : 'mine' });
  };

  const promote = (req: MockRequest, s: MockStore): MockResponse => {
    const body = bodyOf(req);
    const c = callerOf(req);
    requireHeld(c, 'LIBRARY_PROMOTE');
    const result = (ref: string, replayed: boolean) => {
      const p = promotions(s).find((x) => x.answerRef === ref);
      if (!p) throw new Refusal('NOT-FOUND', `There is no promotion for ${ref}.`);
      const answer = answerView(s, c, openAnswer(s, c, ref));
      return new MockResponse(201, { promotion: promotedView(s, c, p), answer }, {
        ...NO_STORE, Location: `${BASE}/answers/${ref}`, ...(replayed ? { 'Idempotent-Replayed': 'true' } : {}),
      });
    };
    const replayed = replay(s, c, req, 'promoteAnswer', body);
    if (replayed) return result(replayed, true);
    const bidRef = required(body['bidRef'], 'bidRef', 40, 'Name the bid.');
    const lineRef = required(body['lineRef'], 'lineRef', 40, 'Name the line.');
    const l = bidLine(s, bidRef, lineRef);
    if (!l) throw new Refusal('NOT-FOUND', `There is no line ${lineRef} on bid ${bidRef}.`);
    require(c, 'LIBRARY_PROMOTE', l.bu, l.productLine, l.region);
    const roles = rolesOn(c, l.bu, l.productLine, l.region);
    requireScreen([SCREEN_PROMOTE], roles);
    const keys = Object.keys(body).filter((k) => k !== 'bidRef' && k !== 'lineRef').sort(cmp);
    for (const k of keys) if (!PROMO_WRITABLE.has(k)) throw new Refusal('VAL-UNKNOWN', `A promotion has no field ${k} that can be written.`, k);
    requireEdit(fields(SCREEN_PROMOTE, 'promotion', roles, false), keys);
    if (l.status !== 'APPROVED' && l.status !== 'LOCKED') throw new Refusal('LIBRARY-STATE', 'Only an approved or locked bid answer can be promoted.');
    if (l.answer === null || !l.answer.trim()) throw new Refusal('LIBRARY-STATE', 'This line has no answer to promote.');
    if (promotions(s).some((p) => p.bidRef === bidRef && p.lineRef === lineRef)) throw new Refusal('LIBRARY-PROMOTED', 'This answer is already in the library.');
    const question = required(body['question'], 'question', 1000, 'Write the question this answer answers.');
    const wording = required(body['wording'], 'wording', 8000, 'Write the library wording.');
    let topic = text(body['topic'], 'topic', 120);
    if (topic === null) topic = l.sectionName.length > 120 ? l.sectionName.slice(0, 120) : l.sectionName;
    const kind = (oneOf(body['kind'], 'kind', 'Pick standard or security.', 'STANDARD', 'SECURITY') ?? 'STANDARD') as AnswerRow['kind'];
    const ownerLogin = required(body['owner'], 'owner', 120, 'Pick who owns the answer in the library.');
    const owner = ownerFor(ownerLogin, kind, l.bu, l.productLine);
    let [src, rel] = sourceIn(body['source']);
    if (src === null) [src, rel] = defaultSource(l);
    const due = futureDate(body['reviewDate'], 'reviewDate') ?? plusMonths(today(), REVIEW_MONTHS[kind]);
    const names = known(s);
    const left = findNames(`${question}\n${wording}`, names);
    if (left.length) throw new Refusal('LIBRARY-NAME-FOUND', `The wording still names ${left.join(', ')}. Take the client's name out first.`, 'wording');
    const removed = findNames(l.answer, names);
    const ref = nextRef('ANS', answers(s).map((a) => a.ref));
    s.setDoc(ANSWERS, [...answers(s), {
      ref, kind, topic, question, answerText: wording, status: 'IN_REVIEW', owner, sourceText: src, sourceRelease: rel, reviewDue: due,
      reviewedBy: null, reviewedAt: null, submittedBy: c.login, approvedBy: null, approvedAt: null, approvalNote: null, retireReason: null,
      useCount: 0, bu: l.bu, productLine: l.productLine, region: null, version: 1,
    }]);
    s.setDoc(PROMOTIONS, [...promotions(s), {
      bidRef, lineRef, answerRef: ref, lineOwner: l.owner, promotedBy: c.login, promotedAt: stamp(), namesRemoved: removed.length ? removed.join('; ') : null,
      bu: l.bu, productLine: l.productLine,
    }]);
    remember(s, c, req, 'promoteAnswer', body, ref);
    return result(ref, false);
  };

  // ================================================================ proof (ProofService)

  const PROOF_STRUCTURAL = new Set(['ref', 'status', 'state', 'usable', 'version', 'access', 'actions', 'useCount', 'productLine', 'legalBy', 'legalOn', 'retireReason']);
  const PROOF_WRITABLE = new Set(['title', 'kind', 'summary', 'client', 'clientLabel', 'consent', 'useUntil', 'segment', 'region', 'owner']);
  const LEGAL_FIELDS = new Set(['title', 'kind', 'summary', 'client', 'clientLabel', 'consent', 'useUntil']);
  const PROOF_VIEWS = ['all', 'usable', 'with_legal', 'draft', 'not_covered', 'expired', 'retired'];
  const KINDS = ['CASE_STUDY', 'REFERENCE', 'AWARD'];

  const usable = (p: ProofRow): Check | null => {
    if (p.status === 'RETIRED') return { code: 'PROOF-NOT-USABLE', reason: 'This proof is retired.' };
    if (p.status !== 'CONFIRMED') return { code: 'PROOF-NOT-USABLE', reason: "Legal has not confirmed the client's consent for this proof." };
    if (p.useUntil < today()) return { code: 'PROOF-NOT-USABLE', reason: `This proof could be used until ${p.useUntil}. It has expired.` };
    return null;
  };
  const stateOf = (p: ProofRow) =>
    p.status === 'CONFIRMED' ? (p.useUntil < today() ? 'expired' : 'usable')
      : p.status === 'WITH_LEGAL' ? 'with_legal' : p.status === 'NOT_COVERED' ? 'not_covered' : p.status === 'RETIRED' ? 'retired' : 'draft';
  const proofVisible = (c: Caller, p: ProofRow) =>
    may(c, 'LIBRARY_READ', p.bu, p.productLine, p.region) &&
    (usable(p) === null || may(c, 'PROOF_EDIT', p.bu, p.productLine, p.region) || may(c, 'PROOF_LEGAL_REVIEW', p.bu, p.productLine, p.region));
  const proofAccess = (c: Caller, p: ProofRow) => fields(SCREEN_PROOF, 'proof', rolesOn(c, p.bu, p.productLine, p.region), p.owner === c.login);

  const proofCheck = (c: Caller, p: ProofRow, action: string): Check | null => {
    const editor = may(c, 'PROOF_EDIT', p.bu, p.productLine, p.region);
    const legal = may(c, 'PROOF_LEGAL_REVIEW', p.bu, p.productLine, p.region);
    switch (action) {
      case 'send-to-legal':
        if (!editor) return { code: 'ACCESS-NO-PERMISSION', reason: 'Only a content editor sends proof to legal.' };
        if (p.status !== 'DRAFT' && p.status !== 'NOT_COVERED') return { code: 'LIBRARY-STATE', reason: 'Only a draft, or proof legal sent back, goes to legal.' };
        if (p.client !== null && p.consent === null) return { code: 'VAL-REQ', reason: 'Record what the client agreed to before legal reviews it.', field: 'consent' };
        if (p.useUntil < today()) return { code: 'LIBRARY-STATE', reason: 'The use-until date has passed. Set a new one first.', field: 'useUntil' };
        return null;
      case 'confirm':
      case 'decline':
        if (!legal) return { code: 'ACCESS-NO-PERMISSION', reason: 'Only legal confirms that the consent covers the use.' };
        if (p.status !== 'WITH_LEGAL') return { code: 'LIBRARY-STATE', reason: 'Only proof waiting for legal can be confirmed or sent back.' };
        if (action === 'confirm' && p.useUntil < today()) return { code: 'LIBRARY-STATE', reason: 'The use-until date has passed, so this proof cannot be confirmed.' };
        return null;
      case 'retire':
        if (!editor) return { code: 'ACCESS-NO-PERMISSION', reason: 'Only a content editor retires proof.' };
        if (p.status === 'RETIRED') return { code: 'LIBRARY-STATE', reason: 'This proof is already retired.' };
        return null;
      default:
        return null;
    }
  };

  const proofView = (c: Caller, p: ProofRow): Json => {
    const full = map(
      'ref', p.ref, 'kind', p.kind, 'title', p.title, 'summary', p.summary, 'client', p.client, 'clientLabel', p.clientLabel, 'consent', p.consent,
      'useUntil', p.useUntil, 'segment', p.segment, 'region', p.region, 'productLine', p.productLine, 'status', p.status, 'state', stateOf(p),
      'usable', usable(p) === null, 'owner', personOf(p.owner), 'legalNote', p.legalNote, 'legalBy', p.legalBy ? personOf(p.legalBy) : null,
      'legalOn', p.legalBy ? p.legalAt?.slice(0, 10) : null, 'retireReason', p.retireReason, 'useCount', p.useCount, 'version', p.version,
    );
    const fa = proofAccess(c, p);
    const out: Json = visible(full, fa, PROOF_STRUCTURAL);
    out['access'] = fa;
    const editable = p.status !== 'RETIRED' && may(c, 'PROOF_EDIT', p.bu, p.productLine, p.region);
    const actions: Json = { edit: verdict(editable, p.status === 'RETIRED' ? 'This proof is retired.' : 'You can read this proof but not change it.') };
    for (const a of ['send-to-legal', 'confirm', 'decline', 'retire']) {
      const ch = proofCheck(c, p, a);
      actions[a === 'send-to-legal' ? 'sendToLegal' : a] = verdict(ch === null, ch?.reason ?? null);
    }
    const pick = may(c, 'PROOF_USE', p.bu, p.productLine, p.region) ? usable(p) : { code: 'ACCESS-NO-PERMISSION', reason: 'Sellers pick proof for their pursuits.' };
    actions['pick'] = verdict(pick === null, pick?.reason ?? null);
    out['actions'] = actions;
    return out;
  };

  const openProof = (s: MockStore, c: Caller, ref: string): ProofRow => {
    const p = proofs(s).find((x) => x.ref === ref);
    if (!p) throw new Refusal('NOT-FOUND', `There is no proof ${ref}.`);
    require(c, 'LIBRARY_READ', p.bu, p.productLine, p.region);
    requireScreen([SCREEN_PROOF], rolesOn(c, p.bu, p.productLine, p.region));
    if (!proofVisible(c, p)) throw new Refusal('NOT-FOUND', `There is no proof ${ref}.`);
    return p;
  };
  const saveProof = (s: MockStore, next: ProofRow) => s.setDoc(PROOF, proofs(s).map((x) => (x.ref === next.ref ? next : x)));
  const unknownProofKeys = (keys: Iterable<string>) => {
    for (const k of keys) if (!PROOF_WRITABLE.has(k)) throw new Refusal('VAL-UNKNOWN', `Proof has no field ${k} that can be written.`, k);
  };

  const listProof = (req: MockRequest, s: MockStore): MockResponse => {
    const c = callerOf(req);
    requireHeld(c, 'LIBRARY_READ');
    requireScreen([SCREEN_PROOF], c.roles);
    const st = req.query.get('state');
    const view = st === null || !st.trim() ? 'all' : st.trim().toLowerCase();
    if (!PROOF_VIEWS.includes(view)) throw new Refusal('VAL-RANGE', 'Filter by all, usable, with_legal, draft, not_covered, expired or retired.', 'state');
    const kq = req.query.get('kind');
    const k = kq === null || !kq.trim() ? null : oneOf(kq, 'kind', 'Filter by case study, reference or award.', ...KINDS);
    const words = searchWords(req.query.get('q'), 'ALL');
    const sorted = [...proofs(s)].sort((a, b) => cmp(a.title, b.title) || cmp(a.ref, b.ref));
    const seen = sorted.filter((p) => proofVisible(c, p) && (k === null || p.kind === k)
      && words.every((w) => [p.title, p.summary, p.client ?? '', p.clientLabel ?? '', p.segment ?? ''].join(' ').toLowerCase().includes(w)));
    const counts: Record<string, number> = {};
    const inProofView = (p: ProofRow, v: string) => (v === 'all' ? stateOf(p) !== 'retired' : stateOf(p) === v);
    for (const v of PROOF_VIEWS) counts[v] = seen.filter((p) => inProofView(p, v)).length;
    const items = seen.filter((p) => inProofView(p, view)).map((p) => proofView(c, p));
    const g = c.grants.find((x) => permits(x, 'PROOF_EDIT') && x.productLine);
    const create = g
      ? { ok: true, productLine: g.productLine, access: fields(SCREEN_PROOF, 'proof', rolesOn(c, g.bu ?? PRODUCT_LINE_BU[g.productLine!], g.productLine!, null), true), regions: REGIONS.map((r) => ({ ...r })) }
      : { ok: false, reason: 'You can find proof here but not add it.' };
    return plain({ items, total: items.length, counts, create });
  };

  const createProof = (req: MockRequest, s: MockStore): MockResponse => {
    const body = bodyOf(req);
    const c = callerOf(req);
    requireHeld(c, 'PROOF_EDIT');
    const replayed = replay(s, c, req, 'createProof', body);
    if (replayed) return withEtag(proofView(c, openProof(s, c, replayed)), 201, { Location: `${BASE}/proof/${replayed}`, 'Idempotent-Replayed': 'true' });
    const g = c.grants.find((x) => permits(x, 'PROOF_EDIT') && x.productLine);
    if (!g) throw new Refusal('ACCESS-NO-PERMISSION', 'Your editing role is not held at a product line.');
    const pl = g.productLine!;
    const bu = g.bu ?? PRODUCT_LINE_BU[pl];
    const region = regionIn(body['region']);
    require(c, 'PROOF_EDIT', bu, pl, region);
    const roles = rolesOn(c, bu, pl, region);
    requireScreen([SCREEN_PROOF], roles);
    const keys = Object.keys(body).sort(cmp);
    unknownProofKeys(keys);
    requireEdit(fields(SCREEN_PROOF, 'proof', roles, true), keys);
    const kind = oneOf(body['kind'], 'kind', 'Pick case study, reference or award.', ...KINDS) as ProofRow['kind'] | null;
    if (kind === null) throw new Refusal('VAL-REQ', 'Pick what kind of proof this is.', 'kind');
    const title = required(body['title'], 'title', 300, 'Give the proof a title.');
    const summary = required(body['summary'], 'summary', 4000, 'Say what the proof shows, with its figures.');
    const client = text(body['client'], 'client', 300);
    const clientLabel = text(body['clientLabel'], 'clientLabel', 300);
    const consent = text(body['consent'], 'consent', 2000);
    const segment = text(body['segment'], 'segment', 120);
    const until = futureDate(body['useUntil'], 'useUntil');
    if (until === null) throw new Refusal('VAL-REQ', 'Set the date after which the proof can no longer be used.', 'useUntil');
    let owner = c.login;
    if (body['owner'] !== null && body['owner'] !== undefined) owner = ownerFor(text(body['owner'], 'owner', 120) ?? '', 'STANDARD', bu, pl);
    const ref = nextRef('PRF', proofs(s).map((p) => p.ref));
    s.setDoc(PROOF, [...proofs(s), {
      ref, kind, title, summary, client, clientLabel, consent, useUntil: until, segment, status: 'DRAFT', owner, legalNote: null, legalBy: null,
      legalAt: null, retireReason: null, useCount: 0, bu, productLine: pl, region, version: 1,
    }]);
    remember(s, c, req, 'createProof', body, ref);
    return withEtag(proofView(c, openProof(s, c, ref)), 201, { Location: `${BASE}/proof/${ref}` });
  };

  const updateProof = (req: MockRequest, s: MockStore): MockResponse => {
    const body = bodyOf(req);
    delete body['version'];
    const c = callerOf(req);
    const p = openProof(s, c, req.params['ref']);
    require(c, 'PROOF_EDIT', p.bu, p.productLine, p.region);
    requireVersion(ifMatchOf(req), p.version, 'proof');
    const keys = Object.keys(body).sort(cmp);
    unknownProofKeys(keys);
    requireEdit(proofAccess(c, p), keys);
    if (p.status === 'RETIRED') throw new Refusal('LIBRARY-STATE', 'This proof is retired. It can no longer change.');
    const next: ProofRow = { ...p };
    const changed = new Set<string>();
    const put = <K extends keyof ProofRow>(col: K, to: ProofRow[K]) => {
      if (next[col] !== to) {
        next[col] = to;
        changed.add(col);
      }
    };
    if (keys.includes('title')) put('title', required(body['title'], 'title', 300, 'Give the proof a title.'));
    if (keys.includes('kind')) {
      const kind = oneOf(body['kind'], 'kind', 'Pick case study, reference or award.', ...KINDS) as ProofRow['kind'] | null;
      if (kind === null) throw new Refusal('VAL-REQ', 'Pick what kind of proof this is.', 'kind');
      put('kind', kind);
    }
    if (keys.includes('summary')) put('summary', required(body['summary'], 'summary', 4000, 'Say what the proof shows, with its figures.'));
    if (keys.includes('client')) put('client', text(body['client'], 'client', 300));
    if (keys.includes('clientLabel')) put('clientLabel', text(body['clientLabel'], 'clientLabel', 300));
    if (keys.includes('consent')) put('consent', text(body['consent'], 'consent', 2000));
    if (keys.includes('segment')) put('segment', text(body['segment'], 'segment', 120));
    if (keys.includes('useUntil')) {
      const d = futureDate(body['useUntil'], 'useUntil');
      if (d === null) throw new Refusal('VAL-REQ', 'Set the date after which the proof can no longer be used.', 'useUntil');
      put('useUntil', d);
    }
    if (keys.includes('region')) {
      const r = regionIn(body['region']);
      if (r !== null && !may(c, 'PROOF_EDIT', p.bu, p.productLine, r)) throw new Refusal('ACCESS-OUT-OF-SCOPE', 'That region is outside the scope your roles cover.', 'region');
      put('region', r);
    }
    if (keys.includes('owner')) put('owner', ownerFor(required(body['owner'], 'owner', 120, "Pick the proof's owner."), 'STANDARD', p.bu, p.productLine));
    if (!changed.size) return withEtag(proofView(c, p));
    const legalLost = [...changed].some((k) => LEGAL_FIELDS.has(k)) && ['WITH_LEGAL', 'CONFIRMED', 'NOT_COVERED'].includes(p.status);
    if (legalLost) Object.assign(next, { status: 'DRAFT', legalBy: null, legalAt: null });
    next.version = p.version + 1;
    saveProof(s, next);
    return withEtag(proofView(c, openProof(s, c, p.ref)));
  };

  const proofAction = (req: MockRequest, s: MockStore, action: string): MockResponse => {
    const body = bodyOf(req);
    const c = callerOf(req);
    const p = openProof(s, c, req.params['ref']);
    const refused = proofCheck(c, p, action);
    if (refused) throw new Refusal(refused.code, refused.reason, refused.field);
    requireVersion(ifMatchOf(req), p.version, 'proof');
    const next: ProofRow = { ...p, version: p.version + 1 };
    if (action === 'send-to-legal') {
      Object.assign(next, { status: 'WITH_LEGAL', legalNote: null });
    } else if (action === 'confirm' || action === 'decline') {
      const note = action === 'decline'
        ? required(body['note'], 'legalNote', 2000, 'Say what the consent does not cover. The editor sees your note.')
        : text(body['note'], 'legalNote', 2000);
      if (note !== null) requireEdit(proofAccess(c, p), ['legalNote']);
      Object.assign(next, { status: action === 'confirm' ? 'CONFIRMED' : 'NOT_COVERED', legalNote: note, legalBy: c.login, legalAt: stamp() });
    } else {
      const reason = required(body['reason'], 'retireReason', 2000, 'Say why the proof is retired.');
      Object.assign(next, { status: 'RETIRED', retireReason: reason });
    }
    saveProof(s, next);
    return withEtag(proofView(c, openProof(s, c, p.ref)));
  };

  const pickProof = (req: MockRequest, s: MockStore): MockResponse => {
    const body = bodyOf(req);
    const c = callerOf(req);
    const p = openProof(s, c, req.params['ref']);
    require(c, 'PROOF_USE', p.bu, p.productLine, p.region);
    const refused = usable(p);
    if (refused) throw new Refusal(refused.code, refused.reason);
    required(body['usedFor'], 'usedFor', 200, 'Say which pursuit or bid the proof is for.');
    saveProof(s, { ...p, useCount: p.useCount + 1 });
    return withEtag(proofView(c, openProof(s, c, p.ref)));
  };

  // ---------------------------------------------------------------- routing

  const guard = (req: MockRequest, fn: () => MockResponse): MockResponse => {
    try {
      return fn();
    } catch (e) {
      if (e instanceof Refusal) return problemOf(req, e);
      throw e;
    }
  };
  const ANSWER_ACTIONS = ['submit', 'approve', 'return', 'review', 'retire'] as const;
  const PROOF_ACTIONS = ['send-to-legal', 'confirm', 'decline', 'retire'] as const;
  const OP_IDS: Record<string, string> = {
    submit: 'submitAnswer', approve: 'approveAnswer', return: 'returnAnswer', review: 'reviewAnswer', retire: 'retireAnswer',
    'send-to-legal': 'sendProofToLegal', confirm: 'confirmProof', decline: 'declineProof', 'proof-retire': 'retireProof',
  };

  return [
    { method: 'GET', path: `${BASE}/answers/search`, operationId: 'findAnswers', handle: (req, ctx) => guard(req, () => findAnswers(req, ctx.store)) },
    { method: 'GET', path: `${BASE}/answers`, operationId: 'listAnswers', handle: (req, ctx) => guard(req, () => listAnswers(req, ctx.store)) },
    { method: 'POST', path: `${BASE}/answers`, operationId: 'createAnswer', handle: (req, ctx) => guard(req, () => createAnswer(req, ctx.store)) },
    { method: 'POST', path: `${BASE}/answers/:ref/actions/use`, operationId: 'useAnswer', handle: (req, ctx) => guard(req, () => useAnswer(req, ctx.store)) },
    ...ANSWER_ACTIONS.map((a): MockHandler => ({
      method: 'POST', path: `${BASE}/answers/:ref/actions/${a}`, operationId: OP_IDS[a], handle: (req, ctx) => guard(req, () => answerAction(req, ctx.store, a)),
    })),
    { method: 'GET', path: `${BASE}/answers/:ref`, operationId: 'getAnswer', handle: (req, ctx) => guard(req, () => withEtag(answerView(ctx.store, callerOf(req), openAnswer(ctx.store, callerOf(req), req.params['ref'])))) },
    { method: 'PUT', path: `${BASE}/answers/:ref`, operationId: 'updateAnswer', handle: (req, ctx) => guard(req, () => updateAnswer(req, ctx.store)) },
    { method: 'GET', path: `${BASE}/promotions/candidates`, operationId: 'listPromotionCandidates', handle: (req, ctx) => guard(req, () => listCandidates(req, ctx.store)) },
    { method: 'GET', path: `${BASE}/promotions`, operationId: 'listPromotions', handle: (req, ctx) => guard(req, () => listPromotions(req, ctx.store)) },
    { method: 'POST', path: `${BASE}/promotions`, operationId: 'promoteAnswer', handle: (req, ctx) => guard(req, () => promote(req, ctx.store)) },
    { method: 'GET', path: `${BASE}/proof`, operationId: 'listProof', handle: (req, ctx) => guard(req, () => listProof(req, ctx.store)) },
    { method: 'POST', path: `${BASE}/proof`, operationId: 'createProof', handle: (req, ctx) => guard(req, () => createProof(req, ctx.store)) },
    { method: 'POST', path: `${BASE}/proof/:ref/actions/pick`, operationId: 'pickProof', handle: (req, ctx) => guard(req, () => pickProof(req, ctx.store)) },
    ...PROOF_ACTIONS.map((a): MockHandler => ({
      method: 'POST', path: `${BASE}/proof/:ref/actions/${a}`, operationId: OP_IDS[a === 'retire' ? 'proof-retire' : a],
      handle: (req, ctx) => guard(req, () => proofAction(req, ctx.store, a)),
    })),
    { method: 'GET', path: `${BASE}/proof/:ref`, operationId: 'getProof', handle: (req, ctx) => guard(req, () => withEtag(proofView(callerOf(req), openProof(ctx.store, callerOf(req), req.params['ref'])))) },
    { method: 'PUT', path: `${BASE}/proof/:ref`, operationId: 'updateProof', handle: (req, ctx) => guard(req, () => updateProof(req, ctx.store)) },
  ];
}
