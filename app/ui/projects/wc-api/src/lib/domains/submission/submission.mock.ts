/**
 * The submission stand-in (`contracts/submission.yaml`, 5 operations), for running DS-BID-11 without the service.
 *
 * It mirrors app/api SubmissionService and SubmissionCheck: the same request checks in the same order (permission,
 * deal team, the DS-BID-11 screen, then the field policy), the same checks and blockers by holder, the same final
 * sign-off rules (only the bid's final approver; Approve only when every check passes; Return needs a note), the same
 * lock (every line Locked, the bid submitted, and from then on the bid stand-in refuses every write with BID-LOCKED),
 * and the same refusals and wording. The export is a plain-layout workbook (the stand-in keeps no imported RFP file).
 * Not mirrored: the audit trail and outbox events. When the two disagree, the service is right.
 */
import { WcScreenFieldPolicy, resolveFieldMode } from '@wc/core';
import type { MockStore } from '../../mock/mock-store';
import { MockHandler, MockRequest, MockResponse } from '../../mock/mock-types';
import { BidSeed, Line, bidLines, bidMeta, bidSeed, person, saveBidLines, setBidMeta } from '../bid/bid.mock';
import { writeXlsx } from './xlsx-lite';

const SCREEN = 'DS-BID-11';
const SCREEN_WORKBENCH = 'DS-BID-04';
const DONE = new Set(['APPROVED', 'LOCKED']);
/** app/db/tools/generate_seed.py ROLE_PERMISSIONS: who reads bids, who submits, who gives the final sign-off. */
const BID_READ = new Set(['SEL', 'FNL', 'TEC', 'SIZ', 'LEG', 'PRV', 'COM', 'BID', 'FAP', 'BUH']);
const BID_SUBMIT = new Set(['BID']);
const BID_FINAL_SIGNOFF = new Set(['FAP']);
const WHOLE_SCOPE = new Set(['BUH', 'ADM', 'SEC', 'SOP']);
const STATUS_TEXT: Record<number, string> = { 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict', 412: 'Precondition Failed', 422: 'Unprocessable Entity' };
const CODE_STATUS: Record<string, number> = {
  'AUTH-REQUIRED': 401, 'ACCESS-NO-PERMISSION': 403, 'ACCESS-NOT-ON-TEAM': 403, 'ACCESS-SCREEN': 403, 'FIELD-READ-ONLY': 403,
  'FIELD-HIDDEN': 403, 'SUBMISSION-APPROVER': 403, 'NOT-FOUND': 404, 'BID-LOCKED': 409, 'SUBMISSION-NOT-READY': 409,
  'VERSION-STALE': 412, 'VAL-REQ': 422, 'VAL-RANGE': 422,
};

export interface SubmissionCaller {
  readonly login: string;
  readonly name: string;
  readonly roles: readonly string[];
}

export interface SubmissionMockAccess {
  caller(req: MockRequest): SubmissionCaller | null;
  screenAllowed(screenIds: readonly string[], roles: readonly string[]): boolean;
  /** DS-BID-11 field policy (blockingLinesByHolder, finalSignOff). */
  readonly checkPolicy: WcScreenFieldPolicy;
  /** DS-BID-07 field policy (the grid totals decide who sees the exposure). */
  readonly gridPolicy: WcScreenFieldPolicy;
  /** The demo clock. */
  now(): Date;
}

class Refusal extends Error {
  constructor(readonly code: string, detail: string, readonly field?: string) {
    super(detail);
  }
}

function problemOf(req: MockRequest, e: Refusal): MockResponse {
  const status = CODE_STATUS[e.code] ?? 500;
  return new MockResponse(
    status,
    { type: `urn:dealstudio:problem:${e.code.toLowerCase()}`, title: STATUS_TEXT[status] ?? 'Error', status, detail: e.message, instance: req.path,
      errors: [e.field ? { code: e.code, field: e.field } : { code: e.code }] },
    { 'Content-Type': 'application/problem+json' },
  );
}

/** SubmissionCheck.map: absent facts are absent keys. */
function compact(o: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined));
}

const money = (amount: number, currency: string) => ({ amount: amount.toFixed(2), currency });

type Access = Record<string, 'edit' | 'read'>;

function resolve(policy: WcScreenFieldPolicy, resource: string, roles: readonly string[]): Access {
  const out: Access = {};
  for (const f of policy.fields) {
    if ((f.resource ?? '') !== resource) continue;
    const mode = resolveFieldMode(policy, f.field, { personas: roles, isOwner: false, isHolder: false });
    if (mode !== 'hidden') out[f.field] = mode;
  }
  return out;
}

// ------------------------------------------------------------------ the check (SubmissionCheck.java)

const blank = (s: string | null | undefined) => !s || !s.trim();
const oldestFirst = (a: Line, b: Line) => (a.since < b.since ? -1 : a.since > b.since ? 1 : a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0);

function why(l: Line): string {
  if (blank(l.answer)) return 'no_answer';
  if (l.flags.includes('NAME')) return 'name';
  if (l.flags.includes('CLAIM')) return 'claim';
  if (!l.fit) return 'no_fit';
  if (l.flags.includes('COSTED') && !(Number(l.costDays) > 0)) return 'no_days';
  if (l.flags.includes('DATED') && blank(l.promiseRelease)) return 'no_release';
  return l.status === 'SIGNOFF' ? 'signoff' : l.status === 'RETURNED' ? 'returned' : l.status === 'CHANGED' ? 'changed' : 'to_approve';
}

interface Result {
  checks: { code: string; ok: boolean; count: number; lines: string[] }[];
  ready: boolean;
  total: number;
  loaded: number;
  notLoaded: number;
  approved: number;
  signoff: number;
  returned: number;
  inWork: number;
  blockers: Line[];
}

function run(lines: readonly Line[], totalLines: number | null): Result {
  const loaded = lines.length;
  const total = totalLines === null ? loaded : Math.max(totalLines, loaded);
  const notLoaded = total - loaded;
  const byAge = [...lines].sort(oldestFirst);
  const check = (code: string, fails: (l: Line) => boolean) => {
    const refs = byAge.filter(fails).map((l) => l.ref);
    return { code, ok: !refs.length, count: refs.length, lines: refs };
  };
  const checks = [
    { code: 'allLoaded', ok: notLoaded === 0, count: notLoaded, lines: [] as string[] },
    check('answeredApproved', (l) => !DONE.has(l.status)),
    check('noNameOrClaim', (l) => l.flags.includes('NAME') || l.flags.includes('CLAIM')),
    check('datedHaveRelease', (l) => l.flags.includes('DATED') && blank(l.promiseRelease)),
    check('pricedHaveDays', (l) => l.flags.includes('COSTED') && !(Number(l.costDays) > 0)),
    check('partnerHaveCost', (l) => l.flags.includes('PARTNER') && l.partnerCost === null),
  ];
  let approved = 0;
  let signoff = 0;
  let returned = 0;
  const blockers: Line[] = [];
  for (const l of byAge) {
    if (DONE.has(l.status)) {
      approved++;
      continue;
    }
    if (l.status === 'SIGNOFF') signoff++;
    else if (l.status === 'RETURNED') returned++;
    blockers.push(l);
  }
  return {
    checks, ready: checks.every((c) => c.ok), total, loaded, notLoaded, approved, signoff, returned,
    inWork: loaded - approved - signoff - returned, blockers,
  };
}

function byHolder(blockers: readonly Line[], sectionName: (code: string) => string | undefined): Record<string, unknown>[] {
  const groups = new Map<string, Line[]>();
  for (const l of blockers) {
    const h = l.waitingFor ?? l.owner ?? '';
    groups.set(h, [...(groups.get(h) ?? []), l]);
  }
  const out = [...groups.entries()].map(([login, ls]) => {
    ls.sort(oldestFirst);
    const h = person(login || null);
    return compact({
      holder: h ? { login: h.login, name: h.name } : null,
      count: ls.length,
      oldestSince: ls[0].since,
      lines: ls.map((l) => compact({ ref: l.ref, section: l.sectionCode, sectionName: sectionName(l.sectionCode), status: l.status.toLowerCase(), since: l.since, why: why(l) })),
    });
  });
  const nameOf = (g: Record<string, unknown>) => ((g['holder'] as { name?: string } | undefined)?.name ?? '￿');
  return out.sort((a, b) => {
    const x = a['oldestSince'] as string | undefined;
    const y = b['oldestSince'] as string | undefined;
    if (x !== y) return x === undefined ? 1 : y === undefined ? -1 : x < y ? -1 : 1;
    return nameOf(a) < nameOf(b) ? -1 : nameOf(a) > nameOf(b) ? 1 : 0;
  });
}

/** Two decimals, half up, as BigDecimal.divide(n, 2, HALF_UP). */
const avg = (sum: number, n: number) => (Math.round((sum * 100) / n + 1e-9) / 100).toFixed(2);

function score(seed: BidSeed, lines: readonly Line[]) {
  let now = 0;
  let scored = 0;
  let proj = 0;
  let projected = 0;
  for (const l of lines) {
    const code = l.fit ? seed.scale.fits[l.fit] : undefined;
    const c = code ? seed.scale.codes.find((x) => x.code === code) : undefined;
    if (!c) continue;
    proj += c.score;
    projected++;
    if (DONE.has(l.status)) {
      now += c.score;
      scored++;
    }
  }
  const max = seed.scale.codes.length ? Math.max(...seed.scale.codes.map((c) => c.score)) : null;
  return compact({
    current: scored ? avg(now, scored) : null, scored, projected: projected ? avg(proj, projected) : null, withFit: projected,
    outOf: max === null ? null : String(max),
  });
}

function exposure(seed: BidSeed, lines: readonly Line[]) {
  let priced = 0, pricedNoDays = 0, dated = 0, partner = 0, partnerNoCost = 0, days = 0, partnerCost = 0;
  for (const l of lines) {
    if (l.flags.includes('COSTED')) {
      priced++;
      if (!(Number(l.costDays) > 0)) pricedNoDays++;
      else days += Number(l.costDays);
    }
    if (l.flags.includes('DATED')) dated++;
    if (l.flags.includes('PARTNER')) {
      partner++;
      if (l.partnerCost === null) partnerNoCost++;
      else partnerCost += Number(l.partnerCost);
    }
  }
  const anyDays = priced > pricedNoDays;
  const anyPartner = partner > partnerNoCost;
  return compact({
    pricedLines: priced, pricedWithoutDays: pricedNoDays, days: anyDays ? String(days) : null,
    cost: anyDays ? money(days * Number(seed.bid.dayRate), seed.bid.currency) : null,
    datedLines: dated, partnerLines: partner, partnerWithoutCost: partnerNoCost,
    partnerCost: anyPartner ? money(partnerCost, seed.bid.currency) : null,
  });
}

function notReady(r: Result): string {
  const open = r.loaded - r.approved;
  if (open > 0) return open === 1 ? '1 line is not approved yet.' : `${open} lines are not approved yet.`;
  if (r.notLoaded > 0) return r.notLoaded === 1 ? '1 line of the RFP is not loaded yet.' : `${r.notLoaded} lines of the RFP are not loaded yet.`;
  return ALL_CHECKS;
}

const ALL_CHECKS = 'Every check must pass before the final sign-off.';

// ------------------------------------------------------------------ handlers

interface Decision {
  decision: 'APPROVE' | 'RETURN';
  note: string | null;
  by: string;
  at: string;
  linesLocked: number | null;
}

export function submissionMockHandlersFor(apiBasePath: string, access: SubmissionMockAccess): MockHandler[] {
  const BASE = `${apiBasePath}/bids/:bidRef/submission`;

  interface Opened {
    seed: BidSeed;
    me: SubmissionCaller;
    roles: string[];
    fa: Access;
  }

  const decisions = (store: MockStore, ref: string) => store.getDoc<Decision[]>(`submission.decisions:${ref}`, () => []);

  /** The three access checks, then the screen, then the field policy for DS-BID-11. */
  const open = (req: MockRequest): Opened => {
    const seed = bidSeed(req.params['bidRef']);
    if (!seed) throw new Refusal('NOT-FOUND', `There is no bid ${req.params['bidRef']}.`);
    const me = access.caller(req);
    if (!me) throw new Refusal('AUTH-REQUIRED', 'Sign in to continue.');
    if (!me.roles.some((r) => BID_READ.has(r))) throw new Refusal('ACCESS-NO-PERMISSION', 'None of your roles allows this.');
    const onTeam = seed.bid.team.includes(me.login);
    const roles = me.roles.filter((r) => BID_READ.has(r) && (WHOLE_SCOPE.has(r) || onTeam));
    if (!roles.length) throw new Refusal('ACCESS-NOT-ON-TEAM', "You are not on this deal's team. Ask the bid manager to add you.");
    if (!access.screenAllowed([SCREEN], roles)) throw new Refusal('ACCESS-SCREEN', 'This screen is not part of your role. Ask an administrator if you need it.');
    return { seed, me, roles, fa: resolve(access.checkPolicy, 'check', roles) };
  };

  const has = (o: Opened, perm: Set<string>) => o.roles.some((r) => perm.has(r));
  const readsAnswers = (o: Opened) => access.screenAllowed([SCREEN_WORKBENCH], o.roles);

  const whyNotDecide = (o: Opened, status: string): string | null => {
    const bid = o.seed.bid;
    if (o.fa['finalSignOff'] !== 'edit' || !has(o, BID_FINAL_SIGNOFF)) return 'The final approver signs off the response.';
    if (bid.finalApprover && bid.finalApprover !== o.me.login) {
      return `Only ${person(bid.finalApprover)?.name}, the final approver on this bid, signs off the response.`;
    }
    if (status !== 'OPEN') return `The response is ${status.toLowerCase()}. There is nothing left to sign off.`;
    return null;
  };

  const decisionView = (d: Decision) => {
    const by = person(d.by)!;
    return compact({ decision: d.decision.toLowerCase(), note: d.note, by: { login: by.login, name: by.name }, at: d.at, linesLocked: d.linesLocked });
  };

  const summary = (o: Opened, store: MockStore) => {
    const { seed } = o;
    const bid = seed.bid;
    const meta = bidMeta(store, bid.ref);
    const lines = bidLines(store, bid.ref);
    const r = run(lines, bid.totalLines);
    const m: Record<string, unknown> = {
      ref: bid.ref, title: bid.title, status: meta.status.toLowerCase(), version: meta.version, dueAt: bid.dueAt, ready: r.ready,
      progress: { total: r.total, loaded: r.loaded, notLoaded: r.notLoaded, approved: r.approved, signoff: r.signoff, returned: r.returned, inWork: r.inWork },
      checks: r.checks,
    };
    // The bank's score comes from our fits, which only roles that read our answers see.
    if (readsAnswers(o)) m['score'] = score(seed, lines);
    if ('blockingLinesByHolder' in o.fa) m['blockingLinesByHolder'] = byHolder(r.blockers, (c) => bid.sections.find((s) => s.code === c)?.name);
    if ('daysAndMoneyByFit' in resolve(access.gridPolicy, 'totals', o.roles)) m['exposure'] = exposure(seed, lines);
    if ('finalSignOff' in o.fa) {
      const history = [...decisions(store, bid.ref)].reverse().map(decisionView);
      const fap = person(bid.finalApprover);
      m['finalSignOff'] = compact({ finalApprover: fap ? { login: fap.login, name: fap.name } : null, latest: history[0], history });
    }
    const decide = whyNotDecide(o, meta.status);
    const approveWhy = decide ?? (r.ready ? null : notReady(r));
    const exportWhy = meta.status !== 'SUBMITTED'
      ? 'We export the response once the final approver signs it off.'
      : has(o, BID_SUBMIT) || has(o, BID_FINAL_SIGNOFF) ? null : 'The bid manager or the final approver exports the response.';
    const bankWhy = readsAnswers(o) ? null : 'Reading as the bank shows our answers, which your role does not see.';
    m['actions'] = {
      approve: compact({ ok: approveWhy === null, reason: approveWhy }),
      return: compact({ ok: decide === null, reason: decide }),
      export: compact({ ok: exportWhy === null, reason: exportWhy }),
      bankView: compact({ ok: bankWhy === null, reason: bankWhy }),
    };
    m['access'] = o.fa;
    return compact(m);
  };

  const noteOf = (req: MockRequest): string | null => {
    const raw = (req.body as { note?: unknown } | null)?.note;
    if (raw === null || raw === undefined) return null;
    if (typeof raw !== 'string') return null;
    const t = raw.trim();
    if (new TextEncoder().encode(t).length > 2000) throw new Refusal('VAL-RANGE', 'The note is too long. Shorten it and try again.', 'note');
    return t || null;
  };

  /** SubmissionService.decide. */
  const decide = (req: MockRequest, store: MockStore, decision: 'APPROVE' | 'RETURN'): MockResponse => {
    const o = open(req);
    const bid = o.seed.bid;
    const fa = o.fa['finalSignOff'];
    if (fa !== 'edit') throw new Refusal(fa === 'read' ? 'FIELD-READ-ONLY' : 'FIELD-HIDDEN', 'The final approver signs off the response.', 'finalSignOff');
    if (!has(o, BID_FINAL_SIGNOFF)) throw new Refusal('ACCESS-NO-PERMISSION', 'None of your roles allows this.');
    if (bid.finalApprover && bid.finalApprover !== o.me.login) {
      throw new Refusal('SUBMISSION-APPROVER', `Only ${person(bid.finalApprover)?.name}, the final approver on this bid, signs off the response.`);
    }
    const meta = bidMeta(store, bid.ref);
    const locked = () => new Refusal('BID-LOCKED', `This bid is ${meta.status.toLowerCase()}. The response is locked and can no longer change.`);
    if (meta.status !== 'OPEN') throw locked();
    const note = noteOf(req);
    if (decision === 'RETURN' && !note) throw new Refusal('VAL-REQ', 'Add a short note so the bid manager knows what to fix.', 'note');
    const lines = bidLines(store, bid.ref);
    const r = run(lines, bid.totalLines);
    const at = access.now().toISOString();
    let linesLocked: number | null = null;
    if (decision === 'APPROVE') {
      const why = notReady(r);
      if (!r.ready) throw new Refusal('SUBMISSION-NOT-READY', why === ALL_CHECKS ? why : `${why} ${ALL_CHECKS}`);
      const next = lines.map((l) => (l.status === 'APPROVED' ? { ...l, status: 'LOCKED' as const, waitingFor: null, version: l.version + 1, since: at } : l));
      linesLocked = next.filter((l, i) => l !== lines[i]).length;
      saveBidLines(store, bid.ref, next);
      setBidMeta(store, bid.ref, { status: 'SUBMITTED', version: meta.version + 1 });
    } else {
      setBidMeta(store, bid.ref, { ...meta, version: meta.version + 1 });
    }
    store.setDoc(`submission.decisions:${bid.ref}`, [...decisions(store, bid.ref), { decision, note, by: o.me.login, at, linesLocked }]);
    return new MockResponse(200, summary(open(req), store));
  };

  const bankView = (req: MockRequest, store: MockStore): MockResponse => {
    const o = open(req);
    if (!readsAnswers(o)) throw new Refusal('ACCESS-SCREEN', 'Reading as the bank shows our answers, which your role does not see.');
    const { seed } = o;
    const bid = seed.bid;
    const lines = bidLines(store, bid.ref);
    let approved = 0;
    const view = (l: Line) => {
      const done = DONE.has(l.status);
      if (done) approved++;
      const code = l.fit ? seed.scale.fits[l.fit] : undefined;
      const sc = code ? seed.scale.codes.find((c) => c.code === code) : undefined;
      const warning = l.flags.includes('NAME') ? 'name' : l.flags.includes('CLAIM') ? 'claim' : null;
      const mark = warning === 'name' ? l.nameFound : warning === 'claim' ? l.claim?.says : null;
      return compact({
        ref: l.ref, priority: l.priority, requirement: l.requirement, bankCode: code, codeLabel: sc?.label, score: sc?.score,
        answer: l.answer, approved: done, warning, mark,
      });
    };
    const viewed = new Map(lines.map((l) => [l.ref, view(l)]));
    const sections = bid.sections.map((s) =>
      compact({ code: s.code, name: s.name, totalLines: s.totalLines, lines: lines.filter((l) => l.sectionCode === s.code).map((l) => viewed.get(l.ref)) }),
    );
    return new MockResponse(200, compact({
      ref: bid.ref, bank: bid.account, scale: bid.scaleName, status: bidMeta(store, bid.ref).status.toLowerCase(), loaded: lines.length, approved,
      totalLines: bid.totalLines, codes: seed.scale.codes.map((c) => ({ code: c.code, label: c.label, score: c.score })), sections,
    }));
  };

  const exportIt = (req: MockRequest, store: MockStore): MockResponse => {
    const o = open(req);
    if (!has(o, BID_SUBMIT) && !has(o, BID_FINAL_SIGNOFF)) throw new Refusal('ACCESS-NO-PERMISSION', 'The bid manager or the final approver exports the response.');
    const bid = o.seed.bid;
    const status = bidMeta(store, bid.ref).status;
    if (status !== 'SUBMITTED') {
      throw new Refusal('SUBMISSION-NOT-READY', 'We export the response once the final approver signs it off. Until then, read it as the bank.');
    }
    const rows: (string | number | null)[][] = [['Reference', 'Section', 'Priority', 'Requirement', 'Response code', 'Score', 'Our response']];
    for (const l of bidLines(store, bid.ref)) {
      const code = l.fit ? o.seed.scale.fits[l.fit] : undefined;
      const sc = code ? o.seed.scale.codes.find((c) => c.code === code) : undefined;
      rows.push([l.ref, bid.sections.find((s) => s.code === l.sectionCode)?.name ?? l.sectionCode, l.priority, l.requirement, code ?? null, sc?.score ?? null, l.answer ?? '']);
    }
    const bytes = writeXlsx('Response', rows, [12, 28, 10, 60, 14, 8, 80]);
    const name = `${bid.ref} response.xlsx`;
    return new MockResponse(200, new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'X-Response-Layout': 'plain',
    });
  };

  const guard = (req: MockRequest, fn: () => MockResponse): MockResponse => {
    try {
      return fn();
    } catch (e) {
      if (e instanceof Refusal) return problemOf(req, e);
      throw e;
    }
  };

  return [
    { method: 'GET', path: BASE, operationId: 'getSubmission', handle: (req, ctx) => guard(req, () => new MockResponse(200, summary(open(req), ctx.store))) },
    { method: 'GET', path: `${BASE}/bank-view`, operationId: 'getBankView', handle: (req, ctx) => guard(req, () => bankView(req, ctx.store)) },
    { method: 'POST', path: `${BASE}/actions/approve`, operationId: 'approveSubmission', handle: (req, ctx) => guard(req, () => decide(req, ctx.store, 'APPROVE')) },
    { method: 'POST', path: `${BASE}/actions/return`, operationId: 'returnSubmission', handle: (req, ctx) => guard(req, () => decide(req, ctx.store, 'RETURN')) },
    { method: 'GET', path: `${BASE}/export`, operationId: 'exportSubmission', handle: (req, ctx) => guard(req, () => exportIt(req, ctx.store)) },
  ];
}
