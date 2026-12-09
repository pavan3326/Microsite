/**
 * The admin area's stand-in (`contracts/admin.yaml`), answering as app/api AdminController does: people and access with
 * four eyes on every grant and the quarterly review (DS-ADM-01), lists (DS-ADM-03), the product line registry
 * (DS-ADM-11) and owner groups (DS-ADM-02). It also answers `GET /lists/{code}` from the same values, so the meeting
 * and bid screens pick from the lists the administrator keeps, with `?include=retired` for old records.
 *
 * Rows start from the service's own migrations (admin.seed.generated.ts). A grant approved or removed here changes the
 * signed-in person's session through `adminSessionGrants`, as the service's session reads its grants on every request.
 */
import type { WcScreenFieldPolicy } from '@wc/core';
import type { MockStore } from '../../mock/mock-store';
import { MockHandler, MockRequest, MockResponse } from '../../mock/mock-types';
import { ADMIN_SEED } from './admin.seed.generated';
import type { AdminSeed, GrantRec, PersonRec, RequestRec, ReviewItemRec, ReviewRec, ValueRec } from './admin.records';

// ------------------------------------------------------------------ problems, the service's way

const STATUS_TEXT: Record<number, string> = {
  400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict', 412: 'Precondition Failed', 422: 'Unprocessable Entity',
};
const CODE_STATUS: Record<string, number> = {
  'AUTH-REQUIRED': 401, 'ACCESS-NO-PERMISSION': 403, 'ACCESS-OUT-OF-SCOPE': 403, 'ACCESS-SCREEN': 403, 'FIELD-READ-ONLY': 403, 'FIELD-HIDDEN': 403,
  'ADMIN-FOUR-EYES': 403, 'NOT-FOUND': 404, 'GRANT-STATE': 409, 'GRANT-EXISTS': 409, 'PERSON-EXISTS': 409, 'REVIEW-STATE': 409, 'LIST-LOCKED': 409,
  'LIST-VALUE-EXISTS': 409, 'PRODUCT-LINE-EXISTS': 409, 'VERSION-STALE': 412, 'REVIEW-INCOMPLETE': 422, 'VAL-REQ': 422, 'VAL-FMT': 422,
  'VAL-RANGE': 422, 'VAL-UNKNOWN': 422, 'VAL-IDEMPOTENCY': 422,
};

class Refusal extends Error {
  constructor(readonly code: string, detail: string, readonly field?: string, readonly status?: number) {
    super(detail);
  }
}

function problemOf(req: MockRequest, e: Refusal): MockResponse {
  const status = e.status ?? CODE_STATUS[e.code] ?? 500;
  return new MockResponse(
    status,
    {
      type: `urn:dealstudio:problem:${e.code.toLowerCase()}`, title: STATUS_TEXT[status] ?? 'Error', status, detail: e.message, instance: req.path,
      errors: [e.field ? { field: e.field, code: e.code } : { code: e.code }],
    },
    { 'Content-Type': 'application/problem+json' },
  );
}

// ------------------------------------------------------------------ the store

interface AdminDb extends AdminSeed {
  seq: { person: number; grant: number; request: number; review: number; item: number; value: number; group: number };
  kept: Record<string, { fingerprint: string; body: unknown }>;
}

const DB = 'admin.db';
let current: AdminDb | null = null;
/** Logins whose grants changed here: their session takes its grants from this store from then on. */
const touched = new Set<string>();

function db(store: MockStore): AdminDb {
  const d = store.getDoc<AdminDb>(DB, () => {
    const s = structuredClone(ADMIN_SEED) as AdminSeed;
    return {
      ...s,
      seq: {
        person: s.people.length, grant: s.grants.length, request: s.requests.length, review: s.reviews.length, item: s.reviewItems.length,
        value: s.values.length, group: s.groups.length,
      },
      kept: {},
    };
  });
  current = d;
  return d;
}

/** The grants a person's session reads, once this store has changed them; null means the session's own seed stands. */
export function adminSessionGrants(login: string): { role: string; scope: Record<string, string> }[] | null {
  if (!current || !touched.has(login)) return null;
  const p = current.people.find((x) => x.login === login);
  if (!p) return null;
  const names = scopeNames(current);
  return current.grants.filter((g) => g.userId === p.userId && active(g)).map((g) => {
    const code = g.scopeType === 'BU' ? g.bu : g.scopeType === 'PRODUCT_LINE' ? g.productLine : g.scopeType === 'REGION' ? g.region : g.scopeType === 'DEAL' ? g.scopeValue : null;
    const scope: Record<string, string> = { kind: KIND[g.scopeType] ?? g.scopeType };
    if (code) scope['code'] = code;
    scope['name'] = g.scopeType === 'GLOBAL' ? 'Everything' : (names[`${g.scopeType}:${code}`] ?? code ?? '');
    if (g.bu && g.scopeType !== 'BU') scope['businessUnit'] = g.bu;
    return { role: g.role, scope };
  });
}

// ------------------------------------------------------------------ reference

const KIND: Record<string, string> = { GLOBAL: 'global', BU: 'businessUnit', PRODUCT_LINE: 'productLine', REGION: 'region', DEAL: 'deal' };
const TYPE: Record<string, string> = { global: 'GLOBAL', businessUnit: 'BU', productLine: 'PRODUCT_LINE', region: 'REGION', deal: 'DEAL' };
const GROUP_ROLES = ['PLA', 'CED', 'PLP', 'CMO', 'SBO', 'RGO'];
const PERMS: Record<string, readonly string[]> = {
  IAM_MANAGE: ['ADM'], IAM_REVIEW: ['SEC'], OWNER_GROUP_MANAGE: ['ADM', 'PLA'], CFG_MANAGE: ['ADM', 'SOP'],
};
const LABEL: Record<string, string> = {
  nameAndJobTitle: 'the name and job title', email: 'the email address', status: 'whether the person is active', roleAndScope: 'roles',
  reason: 'the reason', approval: 'approvals', keepOrRemove: 'review decisions', confirmation: "the review's confirmation", label: 'the label',
  scope: 'where the value applies', order: 'the order', retireOrRestore: 'whether the value is in use', name: "the line's name",
  businessUnit: 'the business unit', regions: 'the regions', opportunityTypes: 'the opportunity types', summary: 'the summary',
  currentRelease: 'the current release', knowledgeSource: 'the knowledge source', groupName: "the group's name", membersByRole: "the group's members",
  note: 'a note',
};
const label = (k: string) => LABEL[k] ?? k;
const SCREEN_PEOPLE = 'DS-ADM-01';
const SCREEN_GROUPS = 'DS-ADM-02';
const SCREEN_LISTS = 'DS-ADM-03';
const SCREEN_LINES = 'DS-ADM-11';

/** The stand-in's clock is the demo's: business date 11 Jan 2027. */
const TODAY = '2027-01-11';
const YESTERDAY = '2027-01-10';

const active = (g: GrantRec) => !g.validTo || g.validTo >= TODAY;
const cmp = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0);

function scopeNames(d: AdminDb): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of d.scopes) out[`${s.type}:${s.code}`] = s.name;
  return out;
}

function scopeView(type: string, code: string | null, productLine: string | null, names: Record<string, string>, dealName: string | null): Record<string, unknown> {
  const s: Record<string, unknown> = { kind: KIND[type] ?? type };
  if (type !== 'GLOBAL') s['code'] = code;
  let name = type === 'GLOBAL' ? 'Everything' : type === 'DEAL' ? (dealName ?? code) : (names[`${type}:${code}`] ?? code);
  if (type === 'REGION' && productLine) {
    name = `${names[`PRODUCT_LINE:${productLine}`] ?? productLine}, ${name}`;
    s['productLine'] = productLine;
  }
  s['name'] = name;
  return s;
}

const who = (login: string, d: AdminDb) => ({ login, name: d.people.find((p) => p.login === login)?.name ?? login });

// ------------------------------------------------------------------ the caller

export interface AdminMockAccess {
  /** The signed-in person (login only is used: their roles are read from this store, as the service reads its grants). */
  readonly caller: (req: MockRequest) => { login: string } | null;
  readonly screenAllowed: (screenId: string, roles: readonly string[]) => boolean;
  readonly policies: Readonly<Record<string, WcScreenFieldPolicy>>;
}

interface Caller { login: string; grants: GrantRec[]; roles: string[] }

function scoped(g: GrantRec, r: { bu?: string | null; pl?: string | null; region?: string | null; oppType?: string | null }): boolean {
  const m = (gv: string | null, rv: string | null | undefined) => gv == null || gv === (rv ?? null);
  return m(g.bu, r.bu) && m(g.productLine, r.pl) && m(g.region, r.region) && m(g.oppType, r.oppType);
}
const holds = (c: Caller, perm: string) => c.grants.some((g) => PERMS[perm]?.includes(g.role));
const holdsOn = (c: Caller, perm: string, r: Parameters<typeof scoped>[1]) => c.grants.some((g) => PERMS[perm]?.includes(g.role) && scoped(g, r));
const linesOf = (c: Caller) => new Set(c.grants.filter((g) => g.role === 'PLA' && g.productLine).map((g) => g.productLine as string));

type Mode = 'EDIT' | 'READ';
type Access = Record<string, Mode>;

// ------------------------------------------------------------------ handlers

export function adminMockHandlersFor(API: string, access: AdminMockAccess): MockHandler[] {
  const A = `${API}/admin`;

  const caller = (req: MockRequest, d: AdminDb): Caller => {
    const c = access.caller(req);
    if (!c) throw new Refusal('AUTH-REQUIRED', 'Sign in to continue.');
    const p = d.people.find((x) => x.login === c.login);
    const grants = p ? d.grants.filter((g) => g.userId === p.userId && active(g)) : [];
    return { login: c.login, grants, roles: [...new Set(grants.map((g) => g.role))] };
  };

  const screen = (c: Caller, id: string) => {
    if (!access.screenAllowed(id, c.roles)) throw new Refusal('ACCESS-SCREEN', 'This screen is not part of your role. Ask an administrator if you need it.');
  };

  const fields = (screenId: string, resource: string, roles: readonly string[], lineOwner: boolean): Access => {
    const out: Access = {};
    for (const f of access.policies[screenId]?.fields ?? []) {
      if ((f.resource ?? '') !== resource) continue;
      const rules = (f as { rules?: Record<string, string> }).rules ?? {};
      for (const r of roles) {
        const v = (rules[r] ?? '').trim();
        if (!v || v === 'H') continue;
        let m: Mode = v.startsWith('E') ? 'EDIT' : 'READ';
        if (m === 'EDIT' && v !== 'E' && !(v === 'E owner' && lineOwner)) m = 'READ';
        if (out[f.field] !== 'EDIT') out[f.field] = m;
      }
    }
    return out;
  };
  const modes = (a: Access) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v.toLowerCase()]));

  const requireEdit = (a: Access, keys: string[]) => {
    for (const k of [...keys].sort()) {
      const m = a[k];
      if (m === 'READ') throw new Refusal('FIELD-READ-ONLY', `You can see ${label(k)} but not change it.`, k);
      if (!m) throw new Refusal('FIELD-HIDDEN', `You cannot change ${label(k)}.`, k);
    }
  };

  const text = (inp: Record<string, unknown>, key: string, field: string, max: number, required: boolean): string | null => {
    const v = inp[key];
    if (v != null && typeof v !== 'string') throw new Refusal('VAL-FMT', `Send ${label(field)} as text.`, field);
    let s = v == null ? null : (v as string).trim();
    if (s === '') s = null;
    if (s == null && required) throw new Refusal('VAL-REQ', `Enter ${label(field)}.`, field);
    if (s != null && s.length > max) throw new Refusal('VAL-RANGE', `Keep ${label(field)} to ${max} characters.`, field);
    return s;
  };

  const ifMatch = (req: MockRequest): number | null => {
    const h = req.headers.get('If-Match');
    if (!h || !h.trim()) return null;
    const n = Number(h.trim().replace(/^W\//, '').replace(/"/g, ''));
    if (!Number.isInteger(n)) throw new Refusal('VAL-FMT', 'If-Match must be the record\'s version, for example "3".', 'version');
    return n;
  };
  const expect = (req: MockRequest, version: number) => {
    const m = ifMatch(req);
    if (m != null && m !== version) throw new Refusal('VERSION-STALE', 'Someone changed this since you opened it. Reload and try again.');
  };

  const body = (req: MockRequest): Record<string, unknown> => (req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {});

  /** The service's Idempotency-Key rule: per person and operation, 8 to 64 characters, same request or 422. */
  const once = (req: MockRequest, d: AdminDb, c: Caller, op: string, make: () => Record<string, unknown>): MockResponse => {
    const key = req.headers.get('Idempotency-Key')?.trim();
    if (!key) throw new Refusal('VAL-REQ', 'Send an Idempotency-Key with this request.', 'Idempotency-Key', 400);
    if (key.length < 8 || key.length > 64) throw new Refusal('VAL-FMT', 'The Idempotency-Key must be 8 to 64 characters.', 'Idempotency-Key');
    const id = `${c.login}|${op}|${key}`;
    const fingerprint = JSON.stringify(req.body ?? {});
    const seen = d.kept[id];
    if (seen) {
      if (seen.fingerprint !== fingerprint) throw new Refusal('VAL-IDEMPOTENCY', 'This request key was already used for a different request.', 'Idempotency-Key');
      return withEtag(structuredClone(seen.body) as Record<string, unknown>, 201, { 'Idempotent-Replayed': 'true' });
    }
    const out = make();
    d.kept[id] = { fingerprint, body: structuredClone(out) };
    return withEtag(out, 201);
  };

  const withEtag = (b: Record<string, unknown>, status = 200, extra: Record<string, string> = {}) =>
    new MockResponse(status, b, { 'Cache-Control': 'no-store', ...(b['version'] != null ? { ETag: `"${b['version']}"` } : {}), ...extra });

  const run = (fn: (d: AdminDb) => Record<string, unknown> | MockResponse, save = false) => (req: MockRequest, ctx: { store: MockStore }) => {
    const d = db(ctx.store);
    const before = structuredClone(d);
    try {
      const out = fn(d);
      if (save) ctx.store.setDoc(DB, d);
      return out instanceof MockResponse ? out : withEtag(out);
    } catch (e) {
      if (e instanceof Refusal) {
        // a refused write changes nothing (the service's transaction rolls back)
        Object.assign(d, before);
        ctx.store.setDoc(DB, d);
        current = d;
        return problemOf(req, e);
      }
      throw e;
    }
  };

  // ================================================================== people and access

  const view = (d: AdminDb, c: Caller) => {
    const manage = holds(c, 'IAM_MANAGE');
    const review = holds(c, 'IAM_REVIEW');
    return {
      c, manage, review, full: manage || review, lines: linesOf(c), names: scopeNames(d),
      person: fields(SCREEN_PEOPLE, 'person', c.roles, false), grant: fields(SCREEN_PEOPLE, 'grant', c.roles, false),
      rev: fields(SCREEN_PEOPLE, 'review', c.roles, false),
    };
  };
  type View = ReturnType<typeof view>;
  const sees = (v: View, pl: string | null) => v.full || (pl != null && v.lines.has(pl));
  const loginOf = (d: AdminDb, userId: number) => d.people.find((p) => p.userId === userId)?.login ?? '';
  const roleName = (d: AdminDb, code: string) => d.roles.find((r) => r.code === code)?.name ?? code;
  const personGrants = (d: AdminDb, userId: number) =>
    d.grants.filter((g) => g.userId === userId).sort((a, b) => cmp(a.role, b.role) || a.grantId - b.grantId);
  const peopleSorted = (d: AdminDb) => [...d.people].sort((a, b) => cmp(a.name, b.name) || cmp(a.login, b.login));

  const scopeOf = (d: AdminDb, v: View, type: string, value: string | null, bu: string | null, pl: string | null, region: string | null, bidId: number | null) => {
    const code = type === 'BU' ? bu : type === 'PRODUCT_LINE' ? pl : type === 'REGION' ? region : value;
    let dealName: string | null = null;
    if (type === 'DEAL' && bidId != null) {
      const deal = d.deals.find((x) => x.bidId === bidId);
      if (deal) dealName = `${deal.account}: ${deal.title}`;
    }
    return scopeView(type, code, type === 'REGION' ? pl : null, v.names, dealName);
  };

  const currentPeriod = () => {
    const [y, m] = TODAY.split('-').map(Number);
    return `${y}-Q${Math.floor((m - 1) / 3) + 1}`;
  };
  const previous = (p: string) => {
    const y = Number(p.slice(0, 4)); const q = Number(p[6]);
    return q === 1 ? `${y - 1}-Q4` : `${y}-Q${q - 1}`;
  };
  const dueOf = (p: string) => {
    const y = Number(p.slice(0, 4)); const q = Number(p[6]);
    const m = (q - 1) * 3 + 1;
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return `${y}-${String(m).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
  };
  const lastReviewed = (d: AdminDb) => {
    const out = new Map<number, string>();
    const p0 = currentPeriod();
    for (const period of [p0, previous(p0), previous(previous(p0))]) {
      const r = d.reviews.find((x) => x.period === period && x.status === 'CONFIRMED');
      if (!r) continue;
      for (const i of d.reviewItems.filter((x) => x.reviewId === r.id && x.decision === 'KEEP')) {
        const prev = out.get(i.grantId);
        out.set(i.grantId, prev && prev >= r.period ? prev : r.period);
      }
    }
    return out;
  };

  const canRemove = (c: Caller, g: GrantRec) =>
    holdsOn(c, 'IAM_MANAGE', { bu: g.bu, pl: g.productLine, region: g.region, oppType: g.oppType })
    || (GROUP_ROLES.includes(g.role) && g.productLine != null && holdsOn(c, 'OWNER_GROUP_MANAGE', { bu: g.bu, pl: g.productLine }));

  const grantView = (d: AdminDb, v: View, g: GrantRec, last: Map<number, string>) => {
    const m: Record<string, unknown> = {
      id: g.grantId, role: g.role, roleName: roleName(d, g.role), scope: scopeOf(d, v, g.scopeType, g.scopeValue, g.bu, g.productLine, g.region, g.bidId), active: active(g),
    };
    if ('reason' in v.grant) {
      m['grantedBy'] = who(g.grantedBy, d);
      if (g.approvedBy) m['approvedBy'] = who(g.approvedBy, d);
      if (g.revokedBy) { m['revokedBy'] = who(g.revokedBy, d); m['revokeReason'] = g.revokeReason; }
    }
    if (g.validTo && !g.revokedBy) m['validTo'] = g.validTo;
    const lr = last.get(g.grantId);
    if (lr) m['lastReview'] = lr;
    m['version'] = g.version;
    m['actions'] = active(g) && loginOf(d, g.userId) !== v.c.login && canRemove(v.c, g) ? ['revoke'] : [];
    return m;
  };

  const requestView = (d: AdminDb, v: View, r: RequestRec) => {
    const login = loginOf(d, r.userId);
    const m: Record<string, unknown> = {
      id: r.id, person: who(login, d), role: r.role, roleName: roleName(d, r.role), scope: scopeOf(d, v, r.scopeType, r.scopeValue, r.bu, r.productLine, r.region, r.bidId),
      reason: r.reason,
    };
    if (r.validTo) m['validTo'] = r.validTo;
    Object.assign(m, { status: r.status, requestedBy: who(r.requestedBy, d), createdAt: r.requestedAt });
    if (r.decidedBy) m['decidedBy'] = who(r.decidedBy, d);
    if (r.decisionNote) m['decisionNote'] = r.decisionNote;
    m['version'] = r.version;
    const actions: string[] = [];
    let held: string | null = null;
    if (r.status === 'PENDING') {
      if (v.review) {
        if (r.requestedBy === v.c.login) held = 'OWN_REQUEST';
        else if (login === v.c.login) held = 'OWN_ROLE';
        else actions.push('approve', 'reject');
      }
      if (r.requestedBy === v.c.login) actions.push('withdraw');
    }
    if (held) m['heldBack'] = held;
    m['actions'] = actions;
    return m;
  };

  const requestsOf = (d: AdminDb, userId: number) =>
    d.requests.filter((r) => r.userId === userId).sort((a, b) => b.id - a.id);

  const personView = (d: AdminDb, v: View, p: PersonRec) => {
    const grants = personGrants(d, p.userId).filter((g) => sees(v, g.productLine));
    if (!v.full && !grants.some(active)) throw notFound(p.login);
    const last = lastReviewed(d);
    const m: Record<string, unknown> = { login: p.login, name: p.name };
    if ('nameAndJobTitle' in v.person) m['jobTitle'] = p.jobTitle;
    if ('email' in v.person) m['email'] = p.email;
    if ('status' in v.person) { m['status'] = p.status; m['source'] = p.source; }
    if (p.region) m['region'] = scopeView('REGION', p.region, null, v.names, null);
    m['createdAt'] = null;
    m['version'] = p.version;
    m['access'] = { ...modes(v.person), ...modes(v.grant) };
    m['grants'] = grants.map((g) => grantView(d, v, g, last));
    if ('reason' in v.grant) m['requests'] = requestsOf(d, p.userId).map((r) => requestView(d, v, r));
    const actions: string[] = [];
    if (v.manage && p.status !== 'LEFT') {
      actions.push('edit');
      if (p.status === 'ACTIVE') actions.push('requestRole');
      if (p.login !== v.c.login) actions.push('markLeft');
    }
    m['actions'] = actions;
    return m;
  };

  const notFound = (login: string) => new Refusal('NOT-FOUND', `There is nobody here who signs in as ${login}.`);
  const personOf = (d: AdminDb, login: string) => {
    const p = d.people.find((x) => x.login === login);
    if (!p) throw notFound(login);
    return p;
  };

  const people = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d); screen(c, SCREEN_PEOPLE);
    const v = view(d, c);
    const byUser = new Map<number, GrantRec[]>();
    for (const g of [...d.grants].sort((a, b) => cmp(loginName(d, a), loginName(d, b)) || cmp(a.role, b.role) || a.grantId - b.grantId)) {
      if (!active(g) || !sees(v, g.productLine)) continue;
      byUser.set(g.userId, [...(byUser.get(g.userId) ?? []), g]);
    }
    const pending = new Map<number, number>();
    if (v.full) for (const r of d.requests.filter((x) => x.status === 'PENDING')) pending.set(r.userId, (pending.get(r.userId) ?? 0) + 1);
    const items: Record<string, unknown>[] = [];
    let noAccess = 0;
    for (const p of peopleSorted(d)) {
      const mine = byUser.get(p.userId) ?? [];
      if (!v.full && !mine.length) continue;
      const m: Record<string, unknown> = { login: p.login, name: p.name };
      if ('nameAndJobTitle' in v.person) m['jobTitle'] = p.jobTitle;
      if ('status' in v.person) m['status'] = p.status;
      m['roles'] = [...new Set(mine.map((g) => g.role))].sort();
      if (v.full) m['pending'] = pending.get(p.userId) ?? 0;
      if (p.status === 'ACTIVE' && !mine.length) noAccess++;
      items.push(m);
    }
    const out: Record<string, unknown> = { items };
    if (v.full) out['counts'] = { people: items.length, pending: [...pending.values()].reduce((a, b) => a + b, 0), withoutAccess: noAccess };
    out['actions'] = v.manage ? ['addPerson'] : [];
    return out;
  };
  const loginName = (d: AdminDb, g: GrantRec) => d.people.find((p) => p.userId === g.userId)?.name ?? '';

  const person = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d); screen(c, SCREEN_PEOPLE);
    return personView(d, view(d, c), personOf(d, req.params['login']));
  };

  const personField = (k: string): string | null => (k === 'name' || k === 'jobTitle' ? 'nameAndJobTitle' : k === 'email' ? 'email' : k === 'status' ? 'status' : null);
  const requireManage = (v: View) => { if (!v.manage) throw new Refusal('ACCESS-NO-PERMISSION', 'Only an administrator does this.'); };
  const email = (inp: Record<string, unknown>) => {
    const e = text(inp, 'email', 'email', 200, false);
    if (e != null && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Refusal('VAL-FMT', 'Enter an email address like name@example.com.', 'email');
    return e;
  };
  const region = (inp: Record<string, unknown>, v: View) => {
    const r = text(inp, 'region', 'region', 40, false);
    if (r != null && !(`REGION:${r}` in v.names)) throw new Refusal('VAL-UNKNOWN', `There is no region ${r}.`, 'region');
    return r;
  };

  const addPerson = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d); screen(c, SCREEN_PEOPLE);
    return once(req, d, c, 'addPerson', () => {
      const v = view(d, c);
      const inp = body(req);
      requireManage(v);
      requireEdit(v.person, Object.keys(inp).map(personField).filter((x): x is string => !!x));
      const name = text(inp, 'name', 'nameAndJobTitle', 200, true) as string;
      const jobTitle = text(inp, 'jobTitle', 'nameAndJobTitle', 200, false);
      const em = email(inp);
      const rg = region(inp, v);
      let login = text(inp, 'login', 'login', 120, false);
      login = login == null ? name.toLowerCase().replace(/[^a-z ]/g, '').trim().replace(/ +/g, '.') : login.toLowerCase();
      if (!/^[a-z][a-z0-9.\-]{1,119}$/.test(login)) throw new Refusal('VAL-FMT', 'A sign-in name uses lower-case letters, digits, dots and dashes.', 'login');
      if (d.people.some((p) => p.login === login)) throw new Refusal('PERSON-EXISTS', `Someone already signs in as ${login}. Open their record instead.`, 'login');
      const p: PersonRec = { userId: ++d.seq.person, login, name, email: em, jobTitle, region: rg, source: 'MANUAL', status: 'ACTIVE', version: 1 };
      d.people.push(p);
      return personView(d, view(d, c), p);
    });
  };

  const updatePerson = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d); screen(c, SCREEN_PEOPLE);
    const v = view(d, c);
    const p = personOf(d, req.params['login']);
    const inp = body(req);
    requireManage(v);
    requireEdit(v.person, Object.keys(inp).map(personField).filter((x): x is string => !!x));
    expect(req, p.version);
    if (p.status === 'LEFT') throw new Refusal('GRANT-STATE', `${p.name} has left. Their record is kept as it was.`);
    const name = 'name' in inp ? (text(inp, 'name', 'nameAndJobTitle', 200, true) as string) : p.name;
    const jobTitle = 'jobTitle' in inp ? text(inp, 'jobTitle', 'nameAndJobTitle', 200, false) : p.jobTitle;
    const em = 'email' in inp ? email(inp) : p.email;
    const rg = 'region' in inp ? region(inp, v) : p.region;
    let status = p.status;
    if ('status' in inp) {
      status = text(inp, 'status', 'status', 20, true) as string;
      if (!['ACTIVE', 'DISABLED', 'LEFT'].includes(status)) throw new Refusal('VAL-UNKNOWN', 'A person is active, disabled or has left.', 'status');
      if (status !== p.status && p.login === c.login) throw new Refusal('ADMIN-FOUR-EYES', 'Ask another administrator to change your own status.', 'status');
    }
    const wasLeft = p.status === 'LEFT';
    Object.assign(p, { name, jobTitle, email: em, region: rg, status, version: p.version + 1 });
    if (status === 'LEFT' && !wasLeft) {
      for (const g of d.grants.filter((x) => x.userId === p.userId && active(x))) revokeNow(d, c, g, 'Left the company.');
      for (const r of d.requests.filter((x) => x.userId === p.userId && x.status === 'PENDING')) {
        Object.assign(r, { status: 'WITHDRAWN', decidedBy: c.login, decisionNote: 'The person left.', version: r.version + 1 });
      }
    }
    return personView(d, view(d, c), p);
  };

  // ------------------------------------------------------------------ role requests

  const requests = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d);
    const v = view(d, c);
    if (!v.full) throw new Refusal('ACCESS-NO-PERMISSION', 'Only administrators and security see requests for roles.');
    const raw = req.query.get('status');
    const s = !raw || !raw.trim() ? 'PENDING' : raw.trim().toUpperCase();
    if (!['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'ALL'].includes(s)) throw new Refusal('VAL-UNKNOWN', 'Ask for pending, approved, rejected, withdrawn or all requests.', 'status');
    // by request id: the order they were asked in, whatever the clock
    const rows = d.requests.filter((r) => s === 'ALL' || r.status === s).sort((a, b) => a.id - b.id);
    return { status: s, items: rows.map((r) => requestView(d, v, r)) };
  };

  const options = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d);
    if (!c.roles.some((r) => ['ADM', 'SEC', 'PLA', 'SOP'].includes(r))) screen(c, SCREEN_GROUPS);
    const roles = [...d.roles].sort((a, b) => cmp(a.group, b.group) || cmp(a.name, b.name)).filter((r) => r.kind === 'STAFF')
      .map((r) => ({ code: r.code, name: r.name, group: r.group, does: r.description, wholeScope: r.wholeScope }));
    const scopes = [...d.scopes].sort((a, b) => cmp(a.type, b.type) || cmp(a.name, b.name)).filter((s) => s.active);
    return {
      roles,
      scopes: {
        businessUnits: scopes.filter((s) => s.type === 'BU').map((s) => ({ code: s.code, name: s.name })),
        productLines: scopes.filter((s) => s.type === 'PRODUCT_LINE').map((s) => ({ code: s.code, name: s.name, businessUnit: s.bu })),
        regions: scopes.filter((s) => s.type === 'REGION').map((s) => ({ code: s.code, name: s.name, businessUnit: s.bu })),
        deals: d.deals.filter((x) => x.status === 'OPEN').sort((a, b) => cmp(a.ref, b.ref))
          .map((x) => ({ code: x.ref, name: `${x.account}: ${x.title}`, productLine: x.productLine, businessUnit: x.bu })),
      },
      groupRoles: GROUP_ROLES,
    };
  };

  interface Target { role: string; type: string; value: string | null; bu: string | null; pl: string | null; region: string | null; oppType: string | null; bidId: number | null }
  const typeLabel = (t: string) => (t === 'BU' ? 'business unit' : t === 'PRODUCT_LINE' ? 'product line' : t === 'REGION' ? 'region' : 'deal');
  const buOf = (d: AdminDb, type: string, code: string) => {
    const s = d.scopes.find((x) => x.type === type && x.code === code);
    if (!s) throw new Refusal('VAL-UNKNOWN', `There is no ${typeLabel(type)} ${code}.`, 'scope');
    return s.bu;
  };
  const target = (d: AdminDb, v: View, inp: Record<string, unknown>): Target => {
    const role = text(inp, 'role', 'roleAndScope', 40, true) as string;
    const r = d.roles.find((x) => x.code === role);
    if (!r || r.kind !== 'STAFF') throw new Refusal('VAL-UNKNOWN', `There is no staff role ${role}.`, 'role');
    const scope = inp['scope'];
    if (!scope || typeof scope !== 'object' || Array.isArray(scope)) throw new Refusal('VAL-REQ', 'Say where the role applies.', 'scope');
    const s = scope as Record<string, unknown>;
    const type = typeof s['kind'] === 'string' ? TYPE[s['kind'] as string] : undefined;
    if (!type) throw new Refusal('VAL-UNKNOWN', 'A role applies everywhere, to a business unit, a product line, a region or a deal.', 'scope');
    const code = typeof s['code'] === 'string' && (s['code'] as string).trim() ? (s['code'] as string).trim() : null;
    const pl = typeof s['productLine'] === 'string' && (s['productLine'] as string).trim() ? (s['productLine'] as string).trim() : null;
    if (type !== 'GLOBAL' && code == null) throw new Refusal('VAL-REQ', `Pick the ${typeLabel(type)} the role applies to.`, 'scope');
    switch (type) {
      case 'GLOBAL': return { role, type, value: null, bu: null, pl: null, region: null, oppType: null, bidId: null };
      case 'BU':
        if (!(`BU:${code}` in v.names)) throw new Refusal('VAL-UNKNOWN', `There is no business unit ${code}.`, 'scope');
        return { role, type, value: code, bu: code, pl: null, region: null, oppType: null, bidId: null };
      case 'PRODUCT_LINE': return { role, type, value: code, bu: buOf(d, 'PRODUCT_LINE', code as string), pl: code, region: null, oppType: null, bidId: null };
      case 'REGION': {
        const bu = buOf(d, 'REGION', code as string);
        if (pl != null && !(`PRODUCT_LINE:${pl}` in v.names)) throw new Refusal('VAL-UNKNOWN', `There is no product line ${pl}.`, 'scope');
        return { role, type, value: code, bu, pl, region: code, oppType: null, bidId: null };
      }
      default: {
        if (r.wholeScope) throw new Refusal('VAL-RANGE', `${r.name} reads a whole business unit or more, so it is not given on one deal.`, 'scope');
        const deal = d.deals.find((x) => x.ref === code && x.status === 'OPEN');
        if (!deal) throw new Refusal('VAL-UNKNOWN', `There is no open deal ${code}.`, 'scope');
        return { role, type, value: deal.ref, bu: deal.bu, pl: deal.productLine, region: deal.region, oppType: deal.oppType, bidId: deal.bidId };
      }
    }
  };
  const requireAsk = (c: Caller, t: Target) => {
    if (holdsOn(c, 'IAM_MANAGE', { bu: t.bu, pl: t.pl, region: t.region, oppType: t.oppType })) return;
    const group = GROUP_ROLES.includes(t.role) && t.pl != null && (t.type === 'PRODUCT_LINE' || t.type === 'REGION');
    if (group && holdsOn(c, 'OWNER_GROUP_MANAGE', { bu: t.bu, pl: t.pl })) return;
    if (holds(c, 'IAM_MANAGE') || holds(c, 'OWNER_GROUP_MANAGE')) throw new Refusal('ACCESS-OUT-OF-SCOPE', 'This role and scope are outside what you look after.');
    throw new Refusal('ACCESS-NO-PERMISSION', 'None of your roles allows asking for roles.');
  };
  const same = (role: string, type: string, bu: string | null, pl: string | null, region: string | null, value: string | null, t: Target) =>
    role === t.role && type === t.type && bu === t.bu && pl === t.pl && region === t.region && (type === 'DEAL' ? value === t.value : true);

  const requestRole = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d);
    const peopleScreen = c.roles.some((r) => ['ADM', 'SEC'].includes(r));
    screen(c, peopleScreen ? SCREEN_PEOPLE : SCREEN_GROUPS);
    return once(req, d, c, `requestRole:${req.params['login']}`, () => {
      const v = view(d, c);
      const p = personOf(d, req.params['login']);
      const inp = body(req);
      const t = target(d, v, inp);
      requireAsk(c, t);
      if (peopleScreen) requireEdit(v.grant, ['roleAndScope', 'reason']);
      else requireEdit(fields(SCREEN_GROUPS, 'group', c.roles, t.pl != null && v.lines.has(t.pl)), ['membersByRole']);
      const reason = text(inp, 'reason', 'reason', 400, true) as string;
      let validTo: string | null = null;
      if (inp['validTo'] != null) {
        validTo = String(inp['validTo']);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(validTo) || Number.isNaN(Date.parse(validTo))) throw new Refusal('VAL-FMT', 'Give the end date as YYYY-MM-DD.', 'validTo');
        if (validTo <= TODAY) throw new Refusal('VAL-RANGE', 'The end date must be after today.', 'validTo');
      }
      if (p.status !== 'ACTIVE') throw new Refusal('GRANT-STATE', `${p.name} is not active, so they cannot be given a role.`);
      if (d.grants.some((g) => g.userId === p.userId && active(g) && same(g.role, g.scopeType, g.bu, g.productLine, g.region, g.scopeValue, t))) {
        throw new Refusal('GRANT-EXISTS', `${p.name} already holds this role here.`);
      }
      if (d.requests.some((r) => r.userId === p.userId && r.status === 'PENDING' && same(r.role, r.scopeType, r.bu, r.productLine, r.region, r.scopeValue, t))) {
        throw new Refusal('GRANT-EXISTS', `This role is already waiting for approval for ${p.name}.`);
      }
      if (GROUP_ROLES.includes(t.role) && t.pl) ensureGroup(d, t.pl, v.names[`PRODUCT_LINE:${t.pl}`] ?? t.pl, t.bu ?? '');
      const r: RequestRec = {
        id: ++d.seq.request, userId: p.userId, role: t.role, scopeType: t.type, scopeValue: t.value, bu: t.bu, productLine: t.pl, region: t.region,
        oppType: t.oppType, bidId: t.bidId, validTo, reason, status: 'PENDING', requestedBy: c.login, requestedAt: `${TODAY}T09:00:00`,
        decidedBy: null, decisionNote: null, grantId: null, teamAdded: false, version: 1,
      };
      d.requests.push(r);
      return requestView(d, view(d, c), r);
    });
  };

  const requestOf = (d: AdminDb, id: string) => {
    const r = d.requests.find((x) => x.id === Number(id));
    if (!r) throw new Refusal('NOT-FOUND', 'There is no such request.');
    return r;
  };

  const decidable = (req: MockRequest, d: AdminDb, v: View): RequestRec => {
    const r = requestOf(d, req.params['id']);
    requireEdit(v.grant, ['approval']);
    if (!holdsOn(v.c, 'IAM_REVIEW', { bu: r.bu, pl: r.productLine, region: r.region, oppType: r.oppType })) throw new Refusal('ACCESS-OUT-OF-SCOPE', 'This request is outside the scope you review.');
    if (r.status !== 'PENDING') throw new Refusal('GRANT-STATE', `This request is already ${r.status.toLowerCase()}.`);
    expect(req, r.version);
    if (r.requestedBy === v.c.login) throw new Refusal('ADMIN-FOUR-EYES', 'You asked for this role, so someone else approves it.');
    if (loginOf(d, r.userId) === v.c.login) throw new Refusal('ADMIN-FOUR-EYES', 'This role is for you, so someone else approves it.');
    return r;
  };

  const approve = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d);
    const v = view(d, c);
    const r = decidable(req, d, v);
    const note = text(body(req), 'note', 'note', 400, false);
    // re-checked here: the person may have been disabled, or the bid closed, since the request was made
    const who0 = d.people.find((p) => p.userId === r.userId);
    if (!who0 || who0.status !== 'ACTIVE') throw new Refusal('GRANT-STATE', `${who0?.name ?? 'This person'} is not active, so they cannot be given a role.`);
    if (r.scopeType === 'DEAL' && !d.deals.some((x) => x.bidId === r.bidId && x.status === 'OPEN')) {
      throw new Refusal('GRANT-STATE', 'That deal is no longer open, so the role cannot start. Reject the request instead.');
    }
    const g: GrantRec = {
      grantId: ++d.seq.grant, userId: r.userId, role: r.role, scopeType: r.scopeType, scopeValue: r.scopeValue, bu: r.bu, productLine: r.productLine,
      region: r.region, oppType: r.oppType, bidId: r.bidId, validTo: r.validTo, grantedBy: r.requestedBy, approvedBy: c.login, revokedBy: null,
      revokeReason: null, version: 1,
    };
    d.grants.push(g);
    let team = false;
    const login = loginOf(d, r.userId);
    if (r.scopeType === 'DEAL' && r.bidId != null) {
      const deal = d.deals.find((x) => x.bidId === r.bidId);
      if (deal && !d.team.some((x) => x.bidRef === deal.ref && x.login === login)) {
        d.team.push({ bidRef: deal.ref, login, role: roleName(d, r.role) });
        team = true;
      }
    }
    Object.assign(r, { status: 'APPROVED', decidedBy: c.login, decisionNote: note, grantId: g.grantId, teamAdded: team, version: r.version + 1 });
    touched.add(login);
    return requestView(d, view(d, caller(req, d)), r);
  };

  const reject = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d);
    const v = view(d, c);
    const r = decidable(req, d, v);
    const note = text(body(req), 'note', 'note', 400, true);
    Object.assign(r, { status: 'REJECTED', decidedBy: c.login, decisionNote: note, version: r.version + 1 });
    return requestView(d, view(d, c), r);
  };

  const withdraw = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d);
    const v = view(d, c);
    const r = requestOf(d, req.params['id']);
    if (r.requestedBy !== c.login) throw new Refusal('ACCESS-NO-PERMISSION', 'Only the person who asked can withdraw a request.');
    if (r.status !== 'PENDING') throw new Refusal('GRANT-STATE', `This request is already ${r.status.toLowerCase()}.`);
    expect(req, r.version);
    Object.assign(r, { status: 'WITHDRAWN', decidedBy: c.login, decisionNote: null, version: r.version + 1 });
    return requestView(d, v, r);
  };

  const revokeNow = (d: AdminDb, c: Caller, g: GrantRec, reason: string) => {
    Object.assign(g, { validTo: YESTERDAY, revokedBy: c.login, revokeReason: reason, version: g.version + 1 });
    const login = loginOf(d, g.userId);
    if (g.scopeType === 'DEAL' && g.bidId != null) {
      // off the team once no deal role on this bid is left, if any approval for it put them on the team
      const added = d.requests.some((x) => x.userId === g.userId && x.bidId === g.bidId && x.teamAdded);
      const other = d.grants.some((x) => x.userId === g.userId && active(x) && x.grantId !== g.grantId && x.bidId === g.bidId);
      const deal = d.deals.find((x) => x.bidId === g.bidId);
      if (added && !other && deal) d.team = d.team.filter((x) => !(x.bidRef === deal.ref && x.login === login));
    }
    touched.add(login);
  };

  const revoke = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d);
    const peopleScreen = c.roles.some((r) => ['ADM', 'SEC'].includes(r));
    screen(c, peopleScreen ? SCREEN_PEOPLE : SCREEN_GROUPS);
    const v = view(d, c);
    const g = d.grants.find((x) => x.grantId === Number(req.params['id']));
    if (!g) throw new Refusal('NOT-FOUND', 'There is no such role.');
    const f = peopleScreen ? v.grant : fields(SCREEN_GROUPS, 'group', c.roles, g.productLine != null && v.lines.has(g.productLine));
    requireEdit(f, [peopleScreen ? 'roleAndScope' : 'membersByRole']);
    if (!canRemove(c, g)) {
      throw new Refusal(holds(c, 'IAM_MANAGE') || holds(c, 'OWNER_GROUP_MANAGE') ? 'ACCESS-OUT-OF-SCOPE' : 'ACCESS-NO-PERMISSION', 'You cannot remove this role.');
    }
    if (!active(g)) throw new Refusal('GRANT-STATE', 'This role has already ended.');
    expect(req, g.version);
    if (loginOf(d, g.userId) === c.login) throw new Refusal('ADMIN-FOUR-EYES', 'Ask another administrator to remove a role of your own.');
    const reason = text(body(req), 'reason', 'reason', 400, true) as string;
    revokeNow(d, c, g, reason);
    if (!peopleScreen) return { revoked: g.grantId };
    return personView(d, view(d, caller(req, d)), personOf(d, loginOf(d, g.userId)));
  };

  // ------------------------------------------------------------------ the quarterly access review

  const requireFull = (v: View) => { if (!v.full) throw new Refusal('ACCESS-NO-PERMISSION', 'Only administrators and security see the access review.'); };
  const itemsOf = (d: AdminDb, id: number) => d.reviewItems.filter((i) => i.reviewId === id).sort((a, b) => a.id - b.id);
  const grantOf = (d: AdminDb, id: number) => d.grants.find((g) => g.grantId === id) as GrantRec;

  const reviewView = (d: AdminDb, v: View, r: ReviewRec) => {
    const m: Record<string, unknown> = { id: r.id, period: r.period, dueDate: r.dueDate, status: r.status, preparedBy: who(r.preparedBy, d) };
    if (r.confirmedBy) { m['confirmedBy'] = who(r.confirmedBy, d); m['confirmedAt'] = r.confirmedAt; }
    if (r.confirmNote) m['confirmNote'] = r.confirmNote;
    if (r.returnNote && r.status !== 'CONFIRMED') m['returnNote'] = r.returnNote;
    m['version'] = r.version;
    const decide = (r.status === 'OPEN' && v.manage) || (r.status === 'SUBMITTED' && v.review);
    const counts = { total: 0, kept: 0, removed: 0, open: 0, ended: 0 };
    const items = itemsOf(d, r.id).map((i: ReviewItemRec) => {
      const g = grantOf(d, i.grantId);
      const login = loginOf(d, g.userId);
      const it: Record<string, unknown> = {
        id: i.id, grantId: g.grantId, person: who(login, d), role: g.role, roleName: roleName(d, g.role),
        scope: scopeOf(d, v, g.scopeType, g.scopeValue, g.bu, g.productLine, g.region, g.bidId),
      };
      const ended = !active(g) && r.status !== 'CONFIRMED';
      if (i.decision) {
        it['decision'] = i.decision; it['decidedBy'] = who(i.decidedBy as string, d);
        if (i.note) it['note'] = i.note;
      }
      const own = login === v.c.login;
      if (own) it['own'] = true;
      if (ended) { it['ended'] = true; counts.ended++; }
      else if (i.decision === 'KEEP') counts.kept++;
      else if (i.decision === 'REMOVE') counts.removed++;
      else counts.open++;
      it['actions'] = decide && !own && !ended ? ['keep', 'remove'] : [];
      return it;
    });
    counts.total = items.length;
    m['items'] = items;
    m['counts'] = counts;
    const actions: string[] = [];
    if (r.status === 'OPEN' && v.manage) actions.push('submit');
    if (r.status === 'SUBMITTED' && v.review) {
      if (r.preparedBy === v.c.login) m['heldBack'] = 'OWN_REVIEW';
      else actions.push('confirm');
      actions.push('return');
    }
    m['actions'] = actions;
    m['access'] = modes(v.rev);
    return m;
  };

  const currentReview = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d);
    const v = view(d, c);
    requireFull(v);
    const period = currentPeriod();
    const out: Record<string, unknown> = { period, dueDate: dueOf(period) };
    const r = d.reviews.find((x) => x.period === period);
    if (r) out['review'] = reviewView(d, v, r);
    const last = d.reviews.filter((x) => x.status === 'CONFIRMED' && x.period < period).sort((a, b) => cmp(b.period, a.period))[0];
    if (last) {
      const l: Record<string, unknown> = { period: last.period, confirmedBy: who(last.confirmedBy as string, d), preparedBy: who(last.preparedBy, d) };
      if (last.confirmNote) l['note'] = last.confirmNote;
      out['last'] = l;
    }
    out['actions'] = !r && v.manage ? ['start'] : [];
    return out;
  };

  const startReview = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d);
    return once(req, d, c, 'startReview', () => {
      const v = view(d, c);
      requireManage(v);
      requireEdit(v.rev, ['keepOrRemove']);
      const period = text(body(req), 'period', 'period', 10, false);
      const cur = currentPeriod();
      if (period != null && period !== cur) throw new Refusal('VAL-RANGE', `Only this quarter's review (${cur}) can be started.`, 'period');
      if (d.reviews.some((x) => x.period === cur)) throw new Refusal('REVIEW-STATE', "This quarter's review has already started.");
      const r: ReviewRec = { id: ++d.seq.review, period: cur, dueDate: dueOf(cur), status: 'OPEN', preparedBy: c.login, confirmedBy: null, confirmedAt: null, confirmNote: null, returnNote: null, version: 1 };
      d.reviews.push(r);
      for (const g of [...d.grants].sort((a, b) => a.grantId - b.grantId)) {
        if (active(g)) d.reviewItems.push({ id: ++d.seq.item, reviewId: r.id, grantId: g.grantId, decision: null, decidedBy: null, note: null });
      }
      return reviewView(d, view(d, c), r);
    });
  };

  const reviewOf = (d: AdminDb, id: string) => {
    const r = d.reviews.find((x) => x.id === Number(id));
    if (!r) throw new Refusal('NOT-FOUND', 'There is no such review.');
    return r;
  };

  const decideItem = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d);
    const v = view(d, c);
    requireFull(v);
    requireEdit(v.rev, ['keepOrRemove']);
    const r = reviewOf(d, req.params['id']);
    const may = (r.status === 'OPEN' && v.manage) || (r.status === 'SUBMITTED' && v.review);
    if (r.status === 'CONFIRMED') throw new Refusal('REVIEW-STATE', 'This review is confirmed and can no longer change.');
    if (!may) throw new Refusal('REVIEW-STATE', r.status === 'OPEN' ? 'The administrator is still preparing this review.' : 'This review is with the security officer.');
    expect(req, r.version);
    const item = itemsOf(d, r.id).find((i) => i.id === Number(req.params['itemId']));
    if (!item) throw new Refusal('NOT-FOUND', 'There is no such line in this review.');
    const g = grantOf(d, item.grantId);
    if (loginOf(d, g.userId) === c.login) throw new Refusal('ADMIN-FOUR-EYES', 'This role is yours, so someone else decides whether you keep it.');
    if (!active(g)) throw new Refusal('REVIEW-STATE', 'This role has already ended, so there is nothing to decide.');
    const inp = body(req);
    const decision = (text(inp, 'decision', 'keepOrRemove', 10, true) as string).toUpperCase();
    if (!['KEEP', 'REMOVE'].includes(decision)) throw new Refusal('VAL-UNKNOWN', 'Keep or remove the role.', 'decision');
    const note = text(inp, 'note', 'note', 400, decision === 'REMOVE');
    Object.assign(item, { decision, decidedBy: c.login, note });
    r.version++;
    return reviewView(d, view(d, c), r);
  };

  const undecided = (d: AdminDb, r: ReviewRec, skipOwnOf: string | null) =>
    itemsOf(d, r.id).filter((i) => {
      if (i.decision) return false;
      const g = grantOf(d, i.grantId);
      return active(g) && !(skipOwnOf != null && loginOf(d, g.userId) === skipOwnOf);
    }).length;
  const incomplete = (n: number) => new Refusal('REVIEW-INCOMPLETE', n === 1 ? 'One role still needs keep or remove.' : `${n} roles still need keep or remove.`);

  const submitReview = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d);
    const v = view(d, c);
    requireManage(v);
    requireEdit(v.rev, ['keepOrRemove']);
    const r = reviewOf(d, req.params['id']);
    if (r.status !== 'OPEN') throw new Refusal('REVIEW-STATE', 'This review has already gone to the security officer.');
    expect(req, r.version);
    const open = undecided(d, r, c.login);
    if (open > 0) throw incomplete(open);
    Object.assign(r, { status: 'SUBMITTED', confirmedBy: null, confirmedAt: null, confirmNote: null, returnNote: null, version: r.version + 1 });
    return reviewView(d, view(d, c), r);
  };

  const forSecurity = (req: MockRequest, d: AdminDb, v: View) => {
    requireEdit(v.rev, ['confirmation']);
    if (!v.review) throw new Refusal('ACCESS-NO-PERMISSION', 'Only security confirms an access review.');
    const r = reviewOf(d, req.params['id']);
    if (r.status !== 'SUBMITTED') throw new Refusal('REVIEW-STATE', r.status === 'OPEN' ? 'The administrator has not sent this review yet.' : 'This review is already confirmed.');
    expect(req, r.version);
    return r;
  };

  const confirmReview = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d);
    const v = view(d, c);
    const r = forSecurity(req, d, v);
    if (r.preparedBy === c.login) throw new Refusal('ADMIN-FOUR-EYES', 'You prepared this review, so someone else confirms it.');
    const open = undecided(d, r, null);
    if (open > 0) throw incomplete(open);
    const note = text(body(req), 'note', 'note', 1000, false);
    for (const i of itemsOf(d, r.id)) {
      const g = grantOf(d, i.grantId);
      if (!active(g)) continue;
      if (i.decision === 'REMOVE') revokeNow(d, c, g, `Removed in the ${r.period} access review${i.note == null ? '.' : `: ${i.note}`}`);
    }
    Object.assign(r, { status: 'CONFIRMED', confirmedBy: c.login, confirmedAt: `${TODAY}T09:00:00`, confirmNote: note, version: r.version + 1 });
    return reviewView(d, view(d, c), r);
  };

  const returnReview = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d);
    const v = view(d, c);
    const r = forSecurity(req, d, v);
    const note = text(body(req), 'note', 'note', 1000, true);
    Object.assign(r, { status: 'OPEN', confirmedBy: null, confirmedAt: null, confirmNote: null, returnNote: note, version: r.version + 1 });
    return reviewView(d, view(d, c), r);
  };

  // ================================================================== lists

  const listOf = (d: AdminDb, code: string) => {
    const l = d.lists.find((x) => x.code === code);
    if (!l) throw new Refusal('NOT-FOUND', `There is no list ${code}.`);
    return l;
  };
  const listAccess = (c: Caller, ownerRole: string) => fields(SCREEN_LISTS, 'value', c.roles, c.roles.includes(ownerRole));
  const canEditList = (a: Access) => a['label'] === 'EDIT';
  const seesValue = (c: Caller, v: ValueRec) =>
    v.scopeType !== 'PRODUCT_LINE' || c.roles.includes('ADM') || c.roles.includes('SOP') || linesOf(c).has(v.scopeValue ?? '');
  const valuesOf = (d: AdminDb, list: string) => d.values.filter((v) => v.list === list).sort((a, b) => a.order - b.order || a.id - b.id);
  const roleNames = (d: AdminDb) => Object.fromEntries(d.roles.map((r) => [r.code, r.name]));

  /** Records holding each value, for the lists the service stores as codes (AdminDao.usage). */
  const usage = (store: MockStore, d: AdminDb, list: string): Record<string, number> => {
    const out: Record<string, number> = {};
    const add = (k: string | null | undefined) => { if (k != null) out[k] = (out[k] ?? 0) + 1; };
    const mtg = store.getDoc<{ meetings: { type: string; visibility: string }[]; actions: { status: string }[] } | null>('meeting.db', () => null);
    if (list === 'MEETING_TYPE') mtg?.meetings.forEach((m) => add(m.type));
    if (list === 'MEETING_VISIBILITY') mtg?.meetings.forEach((m) => add(m.visibility));
    if (list === 'ACTION_STATUS') mtg?.actions.forEach((a) => add(a.status));
    if (list === 'PRODUCT_RELEASE') d.deals.forEach((x) => add(x.release));
    if (list === 'OPPORTUNITY_TYPE') d.lineTypes.forEach(([, t]) => add(t));
    return out;
  };

  const valueView = (l: { fixed: boolean }, v: ValueRec, a: Access, names: Record<string, string>, use: Record<string, number>, activeVals: ValueRec[]) => {
    const m: Record<string, unknown> = { id: v.id, code: v.code, label: v.label, order: v.order, active: v.active };
    if (v.protected) m['protected'] = true;
    m['scope'] = scopeView(v.scopeType, v.scopeValue, null, names, null);
    if ('whereUsed' in a) m['usedBy'] = use[v.code] ?? 0;
    m['version'] = v.version;
    const actions: string[] = [];
    if (canEditList(a)) {
      actions.push('rename');
      if (v.active) {
        const i = activeVals.findIndex((x) => x.id === v.id);
        if (i > 0) actions.push('moveUp');
        if (i >= 0 && i < activeVals.length - 1) actions.push('moveDown');
        if (!l.fixed && !v.protected && activeVals.length > 1) actions.push('retire');
      } else if (!l.fixed) actions.push('restore');
    }
    m['actions'] = actions;
    return m;
  };

  const lists = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d); screen(c, SCREEN_LISTS);
    const names = roleNames(d);
    return {
      items: [...d.lists].sort((a, b) => cmp(a.name, b.name)).map((l) => ({
        code: l.code, name: l.name, owner: { role: l.ownerRole, name: names[l.ownerRole] ?? l.ownerRole }, usualScope: KIND[l.usualScope] ?? l.usualScope, fixed: l.fixed,
        counts: {
          active: d.values.filter((v) => v.list === l.code && v.active && seesValue(c, v)).length,
          retired: d.values.filter((v) => v.list === l.code && !v.active && seesValue(c, v)).length,
        },
        canEdit: canEditList(listAccess(c, l.ownerRole)),
      })),
    };
  };

  const valueOf = (store: MockStore, d: AdminDb, c: Caller, l: ReturnType<typeof listOf>, id: number) => {
    const a = listAccess(c, l.ownerRole);
    const vals = valuesOf(d, l.code);
    const act = vals.filter((x) => x.active);
    return valueView(l, vals.find((x) => x.id === id) as ValueRec, a, scopeNames(d), 'whereUsed' in a ? usage(store, d, l.code) : {}, act);
  };

  const list = (store: MockStore) => (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d); screen(c, SCREEN_LISTS);
    const l = listOf(d, req.params['code']);
    const a = listAccess(c, l.ownerRole);
    const names = scopeNames(d);
    const use = 'whereUsed' in a ? usage(store, d, l.code) : {};
    const vals = valuesOf(d, l.code).filter((v) => seesValue(c, v));
    const act = vals.filter((v) => v.active);
    return {
      code: l.code, name: l.name, owner: { role: l.ownerRole, name: roleNames(d)[l.ownerRole] ?? l.ownerRole }, usualScope: KIND[l.usualScope] ?? l.usualScope,
      fixed: l.fixed, values: vals.map((v) => valueView(l, v, a, names, use, act)), access: modes(a), actions: canEditList(a) && !l.fixed ? ['addValue'] : [],
    };
  };

  const codeOf = (s: string, max: number) => {
    let c = s.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (!c) c = 'VALUE';
    return c.length > max ? c.slice(0, max).replace(/_+$/, '') : c;
  };

  const SCOPE_WORD: Record<string, string> = { BU: 'a business unit', PRODUCT_LINE: 'a product line', REGION: 'a region' };
  const valueScope = (d: AdminDb, inp: Record<string, unknown>): [string, string | null] => {
    const s = inp['scope'];
    if (s == null) return ['GLOBAL', null];
    if (typeof s !== 'object' || Array.isArray(s)) throw new Refusal('VAL-FMT', 'Send the scope as a kind and a code.', 'scope');
    const o = s as Record<string, unknown>;
    const type = TYPE[typeof o['kind'] === 'string' ? (o['kind'] as string) : 'global'];
    if (!type || type === 'DEAL') throw new Refusal('VAL-UNKNOWN', 'A list value applies everywhere, to a business unit, a product line or a region.', 'scope');
    if (type === 'GLOBAL') return ['GLOBAL', null];
    const code = typeof o['code'] === 'string' && (o['code'] as string).trim() ? (o['code'] as string).trim() : null;
    if (code == null) throw new Refusal('VAL-REQ', `Pick ${SCOPE_WORD[type]} for the value.`, 'scope');
    if (!(`${type}:${code}` in scopeNames(d))) throw new Refusal('VAL-UNKNOWN', `There is no such scope: ${code}.`, 'scope');
    return [type, code];
  };

  const addValue = (store: MockStore) => (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d); screen(c, SCREEN_LISTS);
    return once(req, d, c, `addValue:${req.params['code']}`, () => {
      const l = listOf(d, req.params['code']);
      const a = listAccess(c, l.ownerRole);
      const inp = body(req);
      requireEdit(a, 'scope' in inp ? ['label', 'scope'] : ['label']);
      if (l.fixed) throw new Refusal('LIST-LOCKED', `${l.name} is fixed: the service relies on exactly these values. You can rename them.`);
      const lab = text(inp, 'label', 'label', 200, true) as string;
      const [st, sv] = valueScope(d, inp);
      const vals = valuesOf(d, l.code);
      for (const v of vals) {
        if (v.label.toLowerCase() === lab.toLowerCase() && v.scopeType === st && v.scopeValue === sv) {
          throw new Refusal('LIST-VALUE-EXISTS', v.active ? `"${v.label}" is already in this list here.` : `"${v.label}" is retired in this list. Restore it instead.`, 'label');
        }
      }
      const base = codeOf(lab, 56);
      let code = base;
      for (let n = 2; vals.some((v) => v.code === code); n++) code = `${base}_${n}`;
      const order = Math.max(-1, ...vals.map((v) => v.order)) + 1;
      const v: ValueRec = { id: ++d.seq.value, list: l.code, code, label: lab, order, active: true, protected: false, scopeType: st, scopeValue: sv, version: 1 };
      d.values.push(v);
      return valueOf(store, d, c, l, v.id);
    });
  };

  const valueRow = (d: AdminDb, c: Caller, l: ReturnType<typeof listOf>, id: string) => {
    const v = d.values.find((x) => x.list === l.code && x.id === Number(id));
    if (!v || !seesValue(c, v)) throw new Refusal('NOT-FOUND', `There is no such value in ${l.name}.`);
    return v;
  };

  const updateValue = (store: MockStore) => (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d); screen(c, SCREEN_LISTS);
    const l = listOf(d, req.params['code']);
    const a = listAccess(c, l.ownerRole);
    const inp = body(req);
    const keys: string[] = [];
    if ('label' in inp) keys.push('label');
    if ('order' in inp) keys.push('order');
    if ('scope' in inp) throw new Refusal('VAL-RANGE', 'A value keeps its scope. Retire it and add one where it should apply.', 'scope');
    if (!keys.length) throw new Refusal('VAL-REQ', 'Send a new label or a new place in the list.', 'label');
    requireEdit(a, keys);
    const v = valueRow(d, c, l, req.params['id']);
    expect(req, v.version);
    const lab = 'label' in inp ? (text(inp, 'label', 'label', 200, true) as string) : v.label;
    if (lab.toLowerCase() !== v.label.toLowerCase()) {
      const o = valuesOf(d, l.code).find((x) => x.id !== v.id && x.active && x.label.toLowerCase() === lab.toLowerCase() && x.scopeType === v.scopeType && x.scopeValue === v.scopeValue);
      if (o) throw new Refusal('LIST-VALUE-EXISTS', `"${o.label}" is already in this list here.`, 'label');
    }
    let order = v.order;
    if ('order' in inp) {
      if (typeof inp['order'] !== 'number') throw new Refusal('VAL-FMT', 'Send the place in the list as a number.', 'order');
      if (!v.active) throw new Refusal('LIST-LOCKED', 'Restore the value before moving it.', 'order');
      const act = valuesOf(d, l.code).filter((x) => x.active && x.id !== v.id);
      const at = Math.max(0, Math.min(Math.trunc(inp['order'] as number), act.length));
      act.splice(at, 0, v);
      act.forEach((x, i) => { if (x.id !== v.id) x.order = i; });
      order = at;
    }
    Object.assign(v, { label: lab, order, version: v.version + 1 });
    return valueOf(store, d, c, l, v.id);
  };

  const retire = (store: MockStore, retiring: boolean) => (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d); screen(c, SCREEN_LISTS);
    const l = listOf(d, req.params['code']);
    requireEdit(listAccess(c, l.ownerRole), ['retireOrRestore']);
    const v = valueRow(d, c, l, req.params['id']);
    expect(req, v.version);
    if (retiring === !v.active) throw new Refusal('LIST-LOCKED', retiring ? 'This value is already retired.' : 'This value is already in use.');
    if (l.fixed) throw new Refusal('LIST-LOCKED', `${l.name} is fixed: the service relies on exactly these values.`);
    if (retiring && v.protected) throw new Refusal('LIST-LOCKED', `"${v.label}" is what we fall back to when nothing else is set, so it stays. You can rename it.`);
    if (retiring && valuesOf(d, l.code).filter((x) => x.active).length <= 1) throw new Refusal('LIST-LOCKED', 'This is the last value in use. Add another before retiring it.');
    if (!retiring) {
      const o = valuesOf(d, l.code).find((x) => x.id !== v.id && x.active && x.label.toLowerCase() === v.label.toLowerCase() && x.scopeType === v.scopeType && x.scopeValue === v.scopeValue);
      if (o) throw new Refusal('LIST-VALUE-EXISTS', `"${o.label}" is already in use here. Rename one first.`);
    }
    const order = retiring ? v.order : Math.max(-1, ...valuesOf(d, l.code).filter((x) => x.active).map((x) => x.order)) + 1;
    Object.assign(v, { active: !retiring, order, version: v.version + 1 });
    return valueOf(store, d, c, l, v.id);
  };

  /** `GET /lists/{code}` as ListController answers it, from the values kept here. */
  const configList = (req: MockRequest, d: AdminDb) => {
    caller(req, d);
    const l = listOf(d, req.params['listCode']);
    const retired = req.query.get('include') === 'retired';
    const vals = d.values.filter((v) => v.list === l.code && (retired || v.active)).sort((a, b) => a.order - b.order || cmp(a.code, b.code));
    return {
      listCode: l.code, name: l.name, fixed: l.fixed,
      values: vals.map((v) => {
        const m: Record<string, unknown> = { code: v.code, label: v.label };
        if (v.scopeType !== 'GLOBAL') m['scope'] = { type: v.scopeType, value: v.scopeValue ?? '' };
        if (!v.active) m['retired'] = true;
        return m;
      }),
    };
  };

  // ================================================================== product lines and owner groups

  const lineRow = (d: AdminDb, code: string) => {
    const l = d.lines.find((x) => x.code === code);
    if (!l) throw new Refusal('NOT-FOUND', `There is no product line ${code}.`);
    return l;
  };
  const lineName = (d: AdminDb, code: string) => d.scopes.find((s) => s.type === 'PRODUCT_LINE' && s.code === code)?.name ?? code;
  const lineAccess = (c: Caller, line: string | null): Access => {
    const own = line != null && linesOf(c).has(line);
    return { ...fields(SCREEN_LINES, 'registration', c.roles, own), ...fields(SCREEN_LINES, 'details', c.roles, own) };
  };
  const missing = (l: { summary: string | null; currentRelease: string | null; knowledgeSource: string | null }) =>
    [l.summary == null ? 'summary' : null, l.currentRelease == null ? 'currentRelease' : null, l.knowledgeSource == null ? 'knowledgeSource' : null].filter((x): x is string => !!x);
  const regionsOf = (d: AdminDb, code: string) => d.lineRegions.filter(([l]) => l === code).map(([, r]) => r).sort(cmp);
  const typesOf = (d: AdminDb, code: string) => d.lineTypes.filter(([l]) => l === code).map(([, t]) => t).sort(cmp);
  const lineSummary = (d: AdminDb, l: ReturnType<typeof lineRow>) => {
    const names = scopeNames(d);
    return {
      code: l.code, name: lineName(d, l.code), businessUnit: scopeView('BU', l.bu, null, names, null), status: l.status,
      regions: regionsOf(d, l.code).map((r) => scopeView('REGION', r, null, names, null)), opportunityTypes: typesOf(d, l.code), missing: missing(l),
    };
  };
  const members = (d: AdminDb, line: string) => d.grants.filter((g) => active(g) && GROUP_ROLES.includes(g.role) && g.productLine === line && (g.scopeType === 'PRODUCT_LINE' || g.scopeType === 'REGION'))
    .sort((a, b) => cmp(loginName(d, a), loginName(d, b)) || cmp(a.role, b.role) || a.grantId - b.grantId);

  const lineView = (d: AdminDb, c: Caller, l: ReturnType<typeof lineRow>) => {
    const a = lineAccess(c, l.code);
    const m: Record<string, unknown> = lineSummary(d, l);
    if (l.summary != null) m['summary'] = l.summary;
    if (l.currentRelease != null) m['currentRelease'] = l.currentRelease;
    if (l.knowledgeSource != null) m['knowledgeSource'] = l.knowledgeSource;
    m['registeredBy'] = who(l.registeredBy, d);
    const g = d.groups.find((x) => x.productLine === l.code);
    if (g) m['ownerGroup'] = { name: g.name, members: members(d, l.code).length };
    m['version'] = l.version;
    m['access'] = modes(a);
    m['actions'] = Object.values(a).includes('EDIT') ? ['edit'] : [];
    return m;
  };

  const lines = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d); screen(c, SCREEN_LINES);
    const items = [...d.lines].sort((a, b) => cmp(lineName(d, a.code), lineName(d, b.code))).map((l) => ({
      ...lineSummary(d, l), canEdit: Object.values(lineAccess(c, l.code)).includes('EDIT'), mine: linesOf(c).has(l.code),
    }));
    const register = lineAccess(c, null)['name'] === 'EDIT' && holds(c, 'CFG_MANAGE');
    return { items, actions: register ? ['register'] : [] };
  };

  const line = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d); screen(c, SCREEN_LINES);
    return lineView(d, c, lineRow(d, req.params['code']));
  };

  const strings = (v: unknown, field: string): string[] | null => {
    if (v == null) return null;
    if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) throw new Refusal('VAL-FMT', `Send ${label(field)} as a list of codes.`, field);
    return [...new Set((v as string[]).map((x) => x.trim()))];
  };
  const regionsIn = (d: AdminDb, inp: Record<string, unknown>) => {
    const r = strings(inp['regions'], 'regions');
    if (!r || !r.length) throw new Refusal('VAL-REQ', 'Pick at least one region.', 'regions');
    for (const x of r) if (!d.scopes.some((s) => s.type === 'REGION' && s.code === x)) throw new Refusal('VAL-UNKNOWN', `There is no region ${x}.`, 'regions');
    return r;
  };
  const typesIn = (d: AdminDb, inp: Record<string, unknown>) => {
    const t = strings(inp['opportunityTypes'], 'opportunityTypes');
    if (!t || !t.length) throw new Refusal('VAL-REQ', 'Pick at least one opportunity type.', 'opportunityTypes');
    const known = d.values.filter((v) => v.list === 'OPPORTUNITY_TYPE' && v.active).map((v) => v.code);
    for (const x of t) if (!known.includes(x)) throw new Refusal('VAL-UNKNOWN', `There is no opportunity type ${x} in use.`, 'opportunityTypes');
    return t;
  };
  const ensureGroup = (d: AdminDb, line: string, name: string, bu: string) => {
    let g = d.groups.find((x) => x.productLine === line);
    if (!g) { g = { id: ++d.seq.group, productLine: line, name: `${name} owner group`, bu, version: 1 }; d.groups.push(g); }
    return g;
  };

  const register = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d); screen(c, SCREEN_LINES);
    return once(req, d, c, 'registerLine', () => {
      requireEdit(lineAccess(c, null), ['name', 'businessUnit', 'regions', 'opportunityTypes']);
      if (!holds(c, 'CFG_MANAGE')) throw new Refusal('ACCESS-NO-PERMISSION', 'None of your roles allows registering a product line.');
      const inp = body(req);
      const name = text(inp, 'name', 'name', 200, true) as string;
      const bu = text(inp, 'businessUnit', 'businessUnit', 40, true) as string;
      if (!d.scopes.some((s) => s.type === 'BU' && s.code === bu)) throw new Refusal('VAL-UNKNOWN', `There is no business unit ${bu}.`, 'businessUnit');
      const regions = regionsIn(d, inp);
      const types = typesIn(d, inp);
      const code = codeOf(name, 60);
      if (d.scopes.some((s) => s.type === 'PRODUCT_LINE' && (s.code === code || s.name.toUpperCase() === name.toUpperCase()))) {
        throw new Refusal('PRODUCT-LINE-EXISTS', `A product line called ${name} is already registered.`, 'name');
      }
      d.scopes.push({ type: 'PRODUCT_LINE', code, name, bu, active: true });
      d.lines.push({ code, summary: null, currentRelease: null, knowledgeSource: null, status: 'REGISTERED', registeredBy: c.login, bu, version: 1 });
      regions.forEach((r) => d.lineRegions.push([code, r]));
      types.forEach((t) => d.lineTypes.push([code, t]));
      ensureGroup(d, code, name, bu);
      return lineView(d, c, lineRow(d, code));
    });
  };

  const updateLine = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d); screen(c, SCREEN_LINES);
    const code = req.params['code'];
    const l = lineRow(d, code);
    const a = lineAccess(c, code);
    const inp = body(req);
    const keys = Object.keys(inp).filter((k) => ['name', 'regions', 'opportunityTypes', 'summary', 'currentRelease', 'knowledgeSource', 'businessUnit'].includes(k));
    if (!keys.length) throw new Refusal('VAL-REQ', 'Send at least one detail to change.', 'summary');
    if ('businessUnit' in inp) throw new Refusal('VAL-RANGE', 'A line stays in the business unit it was registered in.', 'businessUnit');
    requireEdit(a, keys);
    expect(req, l.version);
    const old = lineName(d, code);
    const name = 'name' in inp ? (text(inp, 'name', 'name', 200, true) as string) : old;
    if (name.toUpperCase() !== old.toUpperCase() && d.scopes.some((s) => s.type === 'PRODUCT_LINE' && s.name.toUpperCase() === name.toUpperCase())) {
      throw new Refusal('PRODUCT-LINE-EXISTS', `A product line called ${name} is already registered.`, 'name');
    }
    const summary = 'summary' in inp ? text(inp, 'summary', 'summary', 1000, false) : l.summary;
    const release = 'currentRelease' in inp ? text(inp, 'currentRelease', 'currentRelease', 40, false) : l.currentRelease;
    const source = 'knowledgeSource' in inp ? text(inp, 'knowledgeSource', 'knowledgeSource', 20, false) : l.knowledgeSource;
    if (source != null && !['MSOCK', 'TEMPLATE'].includes(source)) throw new Refusal('VAL-UNKNOWN', 'Knowledge comes from the product knowledge base or from our template.', 'knowledgeSource');
    const regions = 'regions' in inp ? regionsIn(d, inp) : null;
    const types = 'opportunityTypes' in inp ? typesIn(d, inp) : null;
    const s = d.scopes.find((x) => x.type === 'PRODUCT_LINE' && x.code === code);
    if (s) s.name = name;
    Object.assign(l, { summary, currentRelease: release, knowledgeSource: source, status: summary != null && release != null && source != null ? 'DETAILS_DONE' : 'REGISTERED', version: l.version + 1 });
    if (regions) { d.lineRegions = d.lineRegions.filter(([x]) => x !== code); regions.forEach((r) => d.lineRegions.push([code, r])); }
    if (types) { d.lineTypes = d.lineTypes.filter(([x]) => x !== code); types.forEach((t) => d.lineTypes.push([code, t])); }
    return lineView(d, c, l);
  };

  const group = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d); screen(c, SCREEN_GROUPS);
    const code = req.params['code'];
    const l = lineRow(d, code);
    const own = linesOf(c).has(code);
    const a = fields(SCREEN_GROUPS, 'group', c.roles, own);
    if (!c.roles.includes('ADM') && !own) throw new Refusal('ACCESS-OUT-OF-SCOPE', 'You look after the owner group of your own product line only.');
    const names = scopeNames(d);
    const g = d.groups.find((x) => x.productLine === code);
    const edit = a['membersByRole'] === 'EDIT';
    const mem = members(d, code);
    const pending = d.requests.filter((r) => r.status === 'PENDING' && GROUP_ROLES.includes(r.role) && r.productLine === code)
      .sort((x, y) => x.id - y.id);
    const slots = GROUP_ROLES.map((role) => {
      const rr = d.roles.find((x) => x.code === role);
      return {
        role, roleName: rr?.name ?? role, does: rr?.description ?? null,
        members: mem.filter((x) => x.role === role).map((x) => ({
          grantId: x.grantId, person: who(loginOf(d, x.userId), d),
          scope: scopeView(x.scopeType, x.scopeType === 'REGION' ? x.region : x.productLine, x.scopeType === 'REGION' ? x.productLine : null, names, null),
          version: x.version, actions: edit && loginOf(d, x.userId) !== c.login ? ['remove'] : [],
        })),
        waiting: pending.filter((r) => r.role === role).map((r) => ({ id: r.id, person: who(loginOf(d, r.userId), d), requestedBy: who(r.requestedBy, d) })),
      };
    });
    const out: Record<string, unknown> = {
      productLine: { code: l.code, name: lineName(d, code) }, name: g ? g.name : `${lineName(d, code)} owner group`, version: g ? g.version : 0, slots,
      regions: regionsOf(d, code).map((r) => scopeView('REGION', r, null, names, null)),
    };
    if (edit) out['candidates'] = peopleSorted(d).filter((p) => p.status === 'ACTIVE').map((p) => ({ login: p.login, name: p.name, jobTitle: p.jobTitle }));
    out['access'] = modes(a);
    const actions: string[] = [];
    if (a['groupName'] === 'EDIT') actions.push('rename');
    if (edit) actions.push('addMember');
    out['actions'] = actions;
    return out;
  };

  const renameGroup = (req: MockRequest, d: AdminDb) => {
    const c = caller(req, d); screen(c, SCREEN_GROUPS);
    const code = req.params['code'];
    const l = lineRow(d, code);
    const own = linesOf(c).has(code);
    if (!c.roles.includes('ADM') && !own) throw new Refusal('ACCESS-OUT-OF-SCOPE', 'You look after the owner group of your own product line only.');
    requireEdit(fields(SCREEN_GROUPS, 'group', c.roles, own), ['groupName']);
    const name = text(body(req), 'name', 'groupName', 200, true) as string;
    // no row yet reads as version 0 (group()); renaming makes the row, so 0 is the version the caller saw
    const existed = d.groups.some((x) => x.productLine === code);
    const g = ensureGroup(d, code, lineName(d, code), l.bu);
    if (existed || ifMatch(req) !== 0) expect(req, g.version);
    Object.assign(g, { name, version: g.version + 1 });
    return group(req, d);
  };

  // ------------------------------------------------------------------ routes

  const R = (method: MockHandler['method'], path: string, operationId: string, fn: (req: MockRequest, d: AdminDb, store: MockStore) => Record<string, unknown> | MockResponse, save = false): MockHandler => ({
    method, path, operationId, handle: (req, ctx) => run((d) => fn(req, d, ctx.store), save)(req, ctx),
  });
  return [
    R('GET', `${A}/people`, 'getAdminPeople', people),
    R('POST', `${A}/people`, 'addAdminPerson', addPerson, true),
    R('GET', `${A}/people/:login`, 'getAdminPerson', person),
    R('PUT', `${A}/people/:login`, 'updateAdminPerson', updatePerson, true),
    R('GET', `${A}/access-options`, 'getAccessOptions', options),
    R('POST', `${A}/people/:login/grant-requests`, 'requestRole', requestRole, true),
    R('GET', `${A}/grant-requests`, 'listGrantRequests', requests),
    R('POST', `${A}/grant-requests/:id/actions/approve`, 'approveGrantRequest', approve, true),
    R('POST', `${A}/grant-requests/:id/actions/reject`, 'rejectGrantRequest', reject, true),
    R('POST', `${A}/grant-requests/:id/actions/withdraw`, 'withdrawGrantRequest', withdraw, true),
    R('POST', `${A}/grants/:id/actions/revoke`, 'revokeGrant', revoke, true),
    R('GET', `${A}/access-reviews/current`, 'getCurrentAccessReview', currentReview),
    R('POST', `${A}/access-reviews`, 'startAccessReview', startReview, true),
    R('PUT', `${A}/access-reviews/:id/items/:itemId`, 'decideAccessReviewItem', decideItem, true),
    R('POST', `${A}/access-reviews/:id/actions/submit`, 'submitAccessReview', submitReview, true),
    R('POST', `${A}/access-reviews/:id/actions/confirm`, 'confirmAccessReview', confirmReview, true),
    R('POST', `${A}/access-reviews/:id/actions/return`, 'returnAccessReview', returnReview, true),
    R('GET', `${A}/lists`, 'getAdminLists', lists),
    R('GET', `${A}/lists/:code`, 'getAdminList', (req, d, s) => list(s)(req, d)),
    R('POST', `${A}/lists/:code/values`, 'addListValue', (req, d, s) => addValue(s)(req, d), true),
    R('PUT', `${A}/lists/:code/values/:id`, 'updateListValue', (req, d, s) => updateValue(s)(req, d), true),
    R('POST', `${A}/lists/:code/values/:id/actions/retire`, 'retireListValue', (req, d, s) => retire(s, true)(req, d), true),
    R('POST', `${A}/lists/:code/values/:id/actions/restore`, 'restoreListValue', (req, d, s) => retire(s, false)(req, d), true),
    R('GET', `${A}/product-lines`, 'getProductLines', lines),
    R('POST', `${A}/product-lines`, 'registerProductLine', register, true),
    R('GET', `${A}/product-lines/:code`, 'getProductLine', line),
    R('PUT', `${A}/product-lines/:code`, 'updateProductLine', updateLine, true),
    R('GET', `${A}/product-lines/:code/owner-group`, 'getOwnerGroup', group),
    R('PUT', `${A}/product-lines/:code/owner-group`, 'renameOwnerGroup', renameGroup, true),
    // the lists every other screen reads (ListController), registered ahead of the meetings' copy
    R('GET', `${API}/lists/:listCode`, 'getList', configList),
  ];
}
