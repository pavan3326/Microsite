/**
 * The bid domain's stand-in (`contracts/deal-studio.yaml`, 9 operations), for running the UI without the service.
 *
 * The real service is app/api (BidController, BidService, LineView, ApprovalRule, FieldPolicyService). This file
 * mirrors it so the UI sees the same JSON and the same refusals for the same person:
 * - the same request checks in the same order: permission, deal team, screen, field policy, version, line state;
 * - the same line resource: hidden fields left out, `access` and `actions` on every line;
 * - the same change rules for answer, fit (with the downgrade reason), days, promise, partner cost and owner;
 * - the same approval rule, sign-off chain (two reviewer kinds) and return rule, with the server's own wording;
 * - four eyes (decision D1, slice 1a): nobody signs off a line they own or wrote. A sign-off whose named reviewer owns or
 *   wrote the line routes to another holder of the same reviewer role on the bid, then to the final approver; a self
 *   sign-off is refused with LINE-FOUR-EYES. Who last wrote the content (answer, fit, days, partner cost, promise) is
 *   kept on the line, as the service's CONTENT_BY_ID is;
 * - RFC 9457 problems with the server's codes (ACCESS-*, FIELD-READ-ONLY, FIELD-HIDDEN, LINE-STATE, LINE-ACTION,
 *   VERSION-STALE, VAL-*).
 * Not mirrored: the audit trail and outbox events, the business-unit and product-line scope check (every demo person
 * is in the demo bid's scope), and the database's byte-length limits. When the two disagree, the service is right.
 */
import { WcScreenFieldPolicy, resolveFieldMode } from '@wc/core';
import type { MockStore } from '../../mock/mock-store';
import { MockHandler, MockRequest, MockResponse } from '../../mock/mock-types';
import { ifMatchVersion } from '../../mock/mock-helpers';
import type { BidRecord, LineRecord, PersonRef, ScaleRecord, SignoffRuleRecord } from './bid.records';
import { BID_DEMO } from './bid.seed';
import { BID2_DEMO } from './bid2.seed';

// ------------------------------------------------------------------ the server's constants

const SCREEN_SETUP = 'DS-BID-01';
const SCREEN_SCALE = 'DS-BID-03';
const SCREEN_WORKBENCH = 'DS-BID-04';
const SCREEN_READINESS = 'DS-BID-08';
const BID_SCREENS = [SCREEN_SETUP, SCREEN_WORKBENCH, SCREEN_READINESS];
const BID_STRUCTURAL = new Set(['ref', 'title', 'status', 'productLine', 'release', 'totalLines', 'progress', 'version', 'sections', 'signOff']);
const LINE_STRUCTURAL = new Set(['ref', 'version', 'status', 'approvedBy', 'actions', 'access']);
const WRITABLE = new Set(['answer', 'fit', 'downgradeReason', 'costDays', 'costNote', 'promise', 'partnerCost', 'owner']);
const LOCKED = 'This line is locked because the response was submitted.';

/** app/db/tools/generate_seed.py ROLE_PERMISSIONS, the two bid permissions the workbench checks. */
const BID_READ = new Set(['SEL', 'FNL', 'TEC', 'SIZ', 'LEG', 'PRV', 'COM', 'BID', 'FAP', 'BUH']);
const BID_LINE_APPROVE = new Set(['FNL', 'TEC', 'SIZ', 'LEG', 'PRV']);
/** The role that holds each reviewer kind (BidService.REVIEWER_ROLE): D1 routes to another holder of it on the bid. */
const REVIEWER_ROLE: Record<string, string> = { COMMERCIAL: 'COM', PRODUCT: 'PRV' };
/** Roles that read every bid in their scope without being on the deal team. */
const WHOLE_SCOPE = new Set(['BUH', 'ADM', 'SEC', 'SOP']);

const FIT_LABEL: Record<string, string> = {
  STANDARD: 'Standard', CONFIGURE: 'Configure', EXTEND: 'Extend', ROADMAP: 'Roadmap', PARTNER: 'Partner', NOT_SUPPORTED: 'Not supported',
};
const GUARDED = new Set(['EXTEND', 'ROADMAP', 'PARTNER']);
const MONEY_FLAG: Record<string, string> = { EXTEND: 'COSTED', ROADMAP: 'DATED', PARTNER: 'PARTNER' };
const STATUS_TEXT: Record<number, string> = { 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict', 412: 'Precondition Failed', 422: 'Unprocessable Entity' };
const CODE_STATUS: Record<string, number> = {
  'AUTH-REQUIRED': 401, 'LINE-FOUR-EYES': 403, 'ACCESS-NO-PERMISSION': 403, 'ACCESS-NOT-ON-TEAM': 403, 'ACCESS-SCREEN': 403, 'FIELD-READ-ONLY': 403,
  'FIELD-HIDDEN': 403, 'LINE-ACTION': 403, 'NOT-FOUND': 404, 'LINE-STATE': 409, 'VERSION-STALE': 412, 'VAL-REQ': 422,
  'VAL-RANGE': 422, 'VAL-FMT': 422, 'VAL-UNKNOWN': 422, 'BID-LOCKED': 409,
};

// ------------------------------------------------------------------ what the app tells the stand-in

/** The caller, as the service resolves it from a verified token: login, display name and every role they hold. */
export interface BidCaller {
  readonly login: string;
  readonly name: string;
  readonly roles: readonly string[];
}

export interface BidMockAccess {
  /** Null when the request carries no usable sign-in (401). */
  caller(req: MockRequest): BidCaller | null;
  /** True when one of the roles is listed for one of the screens (the screen policy). */
  screenAllowed(screenIds: readonly string[], roles: readonly string[]): boolean;
  /** The generated field policies: DS-BID-04 for the line, DS-BID-01 for the bid, its sections and its sign-off. */
  readonly linePolicy: WcScreenFieldPolicy;
  readonly bidPolicy: WcScreenFieldPolicy;
  /** Every role a person holds, by login (for D1's alternate reviewers). Absent: nobody else holds a reviewer role. */
  rolesOf?(login: string): readonly string[];
  /**
   * Segregation of duties for the bid's business unit (D1). The service's setting defaults to on when no row exists,
   * and the demo migration seeds it on. Absent: on.
   */
  fourEyes?(): boolean;
}

// ------------------------------------------------------------------ problems, as the service's ProblemHandler writes them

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
      type: `urn:dealstudio:problem:${e.code.toLowerCase()}`,
      title: STATUS_TEXT[status] ?? 'Error',
      status,
      detail: e.message,
      instance: req.path,
      errors: [e.field ? { code: e.code, field: e.field } : { code: e.code }],
    },
    { 'Content-Type': 'application/problem+json' },
  );
}

function withEtag(body: { version: number }): MockResponse {
  return new MockResponse(200, body, { ETag: `"${body.version}"` });
}

// ------------------------------------------------------------------ stored rows

const LINES = 'bid.lines';
/** `contentBy` is the login of whoever last wrote the content (the service's CONTENT_BY_ID); seeded lines have none. */
export type Line = LineRecord & { since: string; contentBy?: string | null };

/** One demo bid's rows (the service's demo migrations V100 and V121). */
export interface BidSeed {
  readonly businessDate: string;
  readonly now: string;
  readonly bid: BidRecord;
  readonly scale: ScaleRecord;
  readonly lines: readonly LineRecord[];
  readonly people: readonly PersonRef[];
  readonly signoffRules: readonly SignoffRuleRecord[];
}

/** The demo bids, in the service's listBids order (due date, then reference). */
export const BID_SEEDS: readonly BidSeed[] = [BID_DEMO, BID2_DEMO];

/** The bid the current request is about. Handlers are synchronous, so one request sets it and uses it alone. */
let S: BidSeed = BID_DEMO;

export function bidSeed(ref: string): BidSeed | undefined {
  return BID_SEEDS.find((x) => x.bid.ref === ref);
}

/** The first demo bid keeps its original store key, so a tab's saved state survives this change. */
const linesKey = (ref: string) => (ref === BID_DEMO.bid.ref ? LINES : `${LINES}:${ref}`);

/** A bid's stored lines (DS_BID_REQUIREMENT_LINE), shared with the submission stand-in. */
export function bidLines(store: MockStore, ref: string): Line[] {
  const seed = bidSeed(ref) ?? BID_DEMO;
  const now = Date.parse(seed.now);
  return store.getDoc<Line[]>(linesKey(seed.bid.ref), () =>
    seed.lines.map((l) => ({ ...l, since: new Date(now - l.sinceDays * 86_400_000).toISOString() })),
  );
}

export function saveBidLines(store: MockStore, ref: string, rows: Line[]): void {
  store.setDoc(linesKey(ref), rows);
}

/** What changes on the bid row itself: its status (the final sign-off submits it) and its version. */
export interface BidMeta {
  readonly status: 'OPEN' | 'SUBMITTED' | 'CLOSED';
  readonly version: number;
}

export function bidMeta(store: MockStore, ref: string): BidMeta {
  const seed = bidSeed(ref) ?? BID_DEMO;
  return store.getDoc<BidMeta>(`bid.meta:${seed.bid.ref}`, () => ({ status: seed.bid.status, version: seed.bid.version }));
}

export function setBidMeta(store: MockStore, ref: string, meta: BidMeta): void {
  store.setDoc(`bid.meta:${ref}`, meta);
}

function lines(store: MockStore): Line[] {
  return bidLines(store, S.bid.ref);
}

export function person(login: string | null | undefined): PersonRef | undefined {
  if (!login) return undefined;
  return BID_DEMO.people.find((p) => p.login === login) ?? { login, name: login };
}

/** A map that skips null and undefined values, so absent facts are absent keys (LineView.map). */
function compact(o: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined));
}

const money = (amount: number, currency: string) => ({ amount: amount.toFixed(2), currency });

// ------------------------------------------------------------------ field policy, resolved the service's way

type Access = Record<string, 'edit' | 'read'>;

function resolveAccess(policy: WcScreenFieldPolicy, resource: string, roles: readonly string[], isOwner = false, isHolder = false): Access {
  const out: Access = {};
  for (const f of policy.fields) {
    if ((f.resource ?? 'line') !== resource) continue;
    const mode = resolveFieldMode(policy, f.field, { personas: roles, isOwner, isHolder });
    if (mode !== 'hidden') out[f.field] = mode;
  }
  return out;
}

function visible(full: Record<string, unknown>, access: Access, structural: Set<string>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(full).filter(([k]) => structural.has(k) || k in access));
}

// ------------------------------------------------------------------ the approval rule (ApprovalRule.java)

interface Verdict {
  ok: boolean;
  label?: string;
  outcome?: 'APPROVED' | 'SIGNOFF';
  reason?: string;
  flag?: string;
  signer?: PersonRef;
  next?: PersonRef;
  roleRefusal?: boolean;
  /** D1: the person is the named reviewer but owns or wrote the line. approve() answers LINE-FOUR-EYES. */
  fourEyes?: boolean;
}

/** Who is asking, as ApprovalRule.Asker: the bid's named reviewers, D1's alternates and the final approver. */
interface Asker {
  me: BidCaller;
  approver: boolean;
  fourEyes: boolean;
  alternates: Record<string, PersonRef[]>;
}

function signoffKey(flags: readonly string[], signed: readonly string[]) {
  return [...S.signoffRules]
    .filter((r) => flags.includes(r.flag) && !signed.includes(r.signerKind))
    .sort((a, b) => a.priority - b.priority)[0];
}

function signerOf(kind: string): PersonRef | undefined {
  return person(kind === 'COMMERCIAL' ? S.bid.commercialSigner : S.bid.productSigner);
}

/** LineFacts.ownedOrWrittenBy: this person owns the line or wrote its current content (D1). */
function ownedOrWrittenBy(l: Line, p: PersonRef | undefined): boolean {
  return !!p && ((!!l.owner && l.owner === p.login) || (!!l.contentBy && l.contentBy === p.login));
}

/**
 * ApprovalRule.routedSigner. The bid's named reviewer, unless four eyes is on and that person owns or wrote the line;
 * then the first other holder of the same reviewer role on the bid, then the final approver. A line already sent
 * waits on one person, honoured while they are still independent of it (`current` is the kind waited on now).
 */
function routedSigner(kind: string, l: Line, a: Asker, current = true): PersonRef | undefined {
  const waiting = person(l.waitingFor);
  if (current && l.status === 'SIGNOFF' && waiting && (!a.fourEyes || !ownedOrWrittenBy(l, waiting))) return waiting;
  const named = signerOf(kind);
  if (!named || !a.fourEyes || !ownedOrWrittenBy(l, named)) return named;
  for (const alt of a.alternates[kind] ?? []) if (!ownedOrWrittenBy(l, alt)) return alt;
  const fap = person(S.bid.finalApprover);
  if (fap && !ownedOrWrittenBy(l, fap)) return fap;
  return undefined;
}

function noSigner(kind: string): string {
  if (!signerOf(kind)) return `This bid has no ${kind.toLowerCase()} reviewer named. Ask the bid manager to name one.`;
  return `Nobody on this bid can sign off this line without signing their own work. Add another ${kind.toLowerCase()} reviewer to the bid.`;
}

function approvalOf(l: Line, a: Asker): Verdict {
  const me = a.me;
  if (l.status === 'LOCKED') return { ok: false, reason: LOCKED };
  if (l.status === 'APPROVED') return { ok: false, reason: 'Already approved. Edit it to reopen.' };
  if (!l.answer?.trim()) return { ok: false, reason: 'No answer yet. Ask an expert or write it.' };
  if (l.flags.includes('NAME')) return { ok: false, reason: "Remove the other client's name first." };
  if (l.flags.includes('CLAIM')) return { ok: false, reason: 'The answer says more than its source. Fix it first.' };
  if (!l.fit) return { ok: false, reason: 'Pick our fit first.' };
  if (l.flags.includes('COSTED') && !(Number(l.costDays) > 0)) return { ok: false, reason: 'Add the days before a priced line goes forward.' };
  if (l.flags.includes('DATED') && !l.promiseRelease) return { ok: false, reason: 'Pick the release before a dated line goes forward.' };
  const key = signoffKey(l.flags, l.signedKinds);
  if (key) {
    const by = routedSigner(key.signerKind, l, a);
    if (!by) return { ok: false, reason: noSigner(key.signerKind) };
    if (by.login === me.login) {
      const remaining = signoffKey(l.flags, [...l.signedKinds, key.signerKind]);
      if (remaining) {
        const next = routedSigner(remaining.signerKind, l, a, false);
        if (!next) return { ok: false, reason: noSigner(remaining.signerKind) };
        return { ok: true, label: 'Sign off', outcome: 'SIGNOFF', flag: key.flag, signer: by, next };
      }
      return { ok: true, label: 'Sign off', outcome: 'APPROVED', flag: key.flag, signer: by };
    }
    // D1: the named reviewer owns or wrote this line, so the sign-off was routed to someone else.
    const named = signerOf(key.signerKind);
    const selfReview = a.fourEyes && !!named && named.login === me.login && ownedOrWrittenBy(l, { login: me.login, name: me.name });
    const routedNote = selfReview ? 'You own or wrote this line, so you cannot sign it off. ' : '';
    if (l.status === 'SIGNOFF') {
      return { ok: false, reason: `${routedNote}Waiting for ${by.name} to sign off.`, flag: key.flag, signer: by, roleRefusal: selfReview, fourEyes: selfReview };
    }
    if (!a.approver) {
      return {
        ok: false, reason: selfReview ? `${routedNote}${by.name} signs it off.` : `${me.name} reads this line. ${by.name} signs it off.`,
        flag: key.flag, signer: by, roleRefusal: true, fourEyes: selfReview,
      };
    }
    // An owner may still send the line on; approve() refuses the self sign-off with LINE-FOUR-EYES.
    return {
      ok: true, label: 'Send for sign-off', outcome: 'SIGNOFF', reason: selfReview ? `${routedNote}${by.name} signs it off instead.` : undefined,
      flag: key.flag, signer: by, fourEyes: selfReview,
    };
  }
  if (!a.approver) return { ok: false, reason: 'Answers are approved by the functional, technical or product leads.', roleRefusal: true };
  return { ok: true, label: 'Approve', outcome: 'APPROVED' };
}

function returnOf(l: Line, me: BidCaller): { ok: boolean; reason?: string } {
  if (l.status === 'LOCKED') return { ok: false, reason: LOCKED };
  if (l.status === 'APPROVED') return { ok: false, reason: 'Approved lines are reopened by editing them.' };
  if (!l.answer?.trim()) return { ok: false, reason: 'Nothing to return yet.' };
  if (l.owner && l.owner === me.login) return { ok: false, reason: 'You own this line. Edit it instead.' };
  return { ok: true };
}

// ------------------------------------------------------------------ handlers

export function bidMockHandlersFor(apiBasePath: string, access: BidMockAccess): MockHandler[] {
  const BASE = `${apiBasePath}/bids`;
  // The bid and store of the current request, set by open() and guard().
  let bid: BidRecord = BID_DEMO.bid;
  let scale: ScaleRecord = BID_DEMO.scale;
  let st: MockStore | null = null;
  const meta = (): BidMeta => (st ? bidMeta(st, bid.ref) : { status: bid.status, version: bid.version });

  interface Opened {
    me: BidCaller;
    roles: string[];
    approver: boolean;
  }

  const fourEyesOn = (): boolean => access.fourEyes?.() ?? true;

  /** BidService.alternates: team members, other than the named reviewer, who hold each reviewer role. */
  const alternates = (): Record<string, PersonRef[]> => {
    const out: Record<string, PersonRef[]> = {};
    for (const [kind, role] of Object.entries(REVIEWER_ROLE)) {
      const named = signerOf(kind)?.login;
      out[kind] = bid.team
        .filter((login) => login !== named && (access.rolesOf?.(login) ?? []).includes(role))
        .map((login) => person(login)!);
    }
    return out;
  };

  const asker = (o: Opened): Asker => {
    const fe = fourEyesOn();
    return { me: o.me, approver: o.approver, fourEyes: fe, alternates: fe ? alternates() : {} };
  };

  const who = (req: MockRequest): BidCaller => {
    const me = access.caller(req);
    if (!me) throw new Refusal('AUTH-REQUIRED', 'Sign in to continue.');
    return me;
  };

  /** AccessService.decide: permission, then the deal team unless the role reads its whole scope. */
  const rolesOn = (me: BidCaller): string[] => {
    const onTeam = bid.team.includes(me.login);
    return me.roles.filter((r) => BID_READ.has(r) && (WHOLE_SCOPE.has(r) || onTeam));
  };

  const open = (req: MockRequest, screens: readonly string[]): Opened => {
    const seed = bidSeed(req.params['bidRef']);
    if (!seed) throw new Refusal('NOT-FOUND', `There is no bid ${req.params['bidRef']}.`);
    S = seed;
    bid = seed.bid;
    scale = seed.scale;
    const me = who(req);
    if (!me.roles.some((r) => BID_READ.has(r))) throw new Refusal('ACCESS-NO-PERMISSION', 'Your role does not open bids.');
    const roles = rolesOn(me);
    if (!roles.length) throw new Refusal('ACCESS-NOT-ON-TEAM', 'You are not on this bid\'s deal team.');
    if (!access.screenAllowed(screens, roles)) throw new Refusal('ACCESS-SCREEN', 'This screen is not part of your role. Ask an administrator if you need it.');
    return { me, roles, approver: roles.some((r) => BID_LINE_APPROVE.has(r)) };
  };

  const openForChange = (req: MockRequest): Opened => {
    const o = open(req, [SCREEN_WORKBENCH]);
    // DS-BID-11: once the final approver signs off, the response is locked and every write is refused.
    const status = meta().status;
    if (status !== 'OPEN') throw new Refusal('BID-LOCKED', `This bid is ${status.toLowerCase()}. Its lines can no longer change.`);
    return o;
  };

  const lineOf = (store: MockStore, ref: string): Line => {
    const l = lines(store).find((x) => x.ref === ref);
    if (!l) throw new Refusal('NOT-FOUND', `Bid ${bid.ref} has no line ${ref}.`);
    return l;
  };

  const relation = (me: BidCaller, l: Line) => ({
    isOwner: !!l.owner && l.owner === me.login,
    isHolder: l.status === 'SIGNOFF' && !!l.waitingFor && l.waitingFor === me.login,
  });

  const lineAccess = (o: Opened, l: Line): Access => {
    const rel = relation(o.me, l);
    return resolveAccess(access.linePolicy, 'line', o.roles, rel.isOwner, rel.isHolder);
  };

  /** LineView.full, then actions and access, then the policy filter (BidService.view). */
  const view = (o: Opened, l: Line): Record<string, unknown> => {
    const section = bid.sections.find((s) => s.code === l.sectionCode);
    const bankCode = l.fit ? scale.fits[l.fit] : undefined;
    const code = bankCode ? scale.codes.find((c) => c.code === bankCode) : undefined;
    const holder = l.waitingFor ?? l.owner;
    const full = compact({
      ref: l.ref,
      version: l.version,
      status: l.status.toLowerCase(),
      section: { code: l.sectionCode, name: section?.name ?? l.sectionCode },
      priority: l.priority,
      requirement: l.requirement,
      answer: l.answer,
      fit: l.fit ? FIT_LABEL[l.fit] : null,
      bankCode,
      score: code?.score,
      downgradeReason: l.downgradeFrom ? compact({ from: FIT_LABEL[l.downgradeFrom], reason: l.downgradeReason }) : null,
      source: l.source && (l.source.where || l.source.passage) ? compact({ ...l.source }) : null,
      band: l.band.toLowerCase(),
      origin: l.origin.toLowerCase(),
      costDays: l.costDays,
      costNote: l.costNote,
      cost: l.costDays !== null ? money(l.costDays * Number(bid.dayRate), bid.currency) : null,
      promise: l.promiseRelease ? compact({ release: l.promiseRelease, date: l.promiseDate }) : null,
      partnerCost: l.partnerCost !== null ? compact({ ...money(Number(l.partnerCost), bid.currency), per: l.partnerCostPer, note: l.partnerCostNote }) : null,
      flags: l.flags.map((f) => f.toLowerCase()).sort(), // LineView sorts them
      claim: l.claim ? compact({ ...l.claim }) : null,
      returnNote: l.returnNote ? compact({ text: l.returnNote, by: person(l.returnNoteBy) }) : null,
      holder: person(holder),
      since: l.since,
      owner: person(l.owner),
      approvedBy: l.approvedBy ? compact({ ...person(l.approvedBy), on: l.approvedAt ?? l.approvedOnLabel }) : null,
    });
    const fa = lineAccess(o, l);
    const v = approvalOf(l, asker(o));
    const rv = returnOf(l, o.me);
    const canReturn = rv.ok && fa['returnNote'] === 'edit';
    full['actions'] = {
      // LineView.approveAction: fourEyes and the signer's name as fields, so the screen never reads them from the reason.
      approve: compact({ ok: v.ok, label: v.label, outcome: v.outcome?.toLowerCase(), reason: v.reason, fourEyes: !!v.fourEyes, signer: v.signer?.name }),
      return: compact({ ok: canReturn, reason: canReturn ? null : rv.ok ? 'Lines are returned by the reviewer they wait on.' : rv.reason }),
      reopen: reopenAction(l, o.me.login, meta().status === 'OPEN', reviewer(o.me.login, o.approver)),
    };
    full['access'] = fa;
    const out = visible(full, fa, LINE_STRUCTURAL);
    // LineView.addDerived: the name the check found goes with the name flag, and follows the access of `flags`.
    if ('flags' in out && l.flags.includes('NAME') && l.nameFound) out['nameFound'] = l.nameFound;
    return out;
  };

  /** LineView.reviewer: holds the approve permission, or is one of the bid's named signers. */
  const reviewer = (me: string, approver: boolean) => approver || [bid.commercialSigner, bid.productSigner, bid.finalApprover].includes(me);

  /** LineView.reopenAction: the approver takes the approval back while the bid is open and they are still a reviewer. */
  const reopenAction = (l: Line, me: string, open: boolean, isReviewer: boolean) => {
    const by = person(l.approvedBy);
    const reason = !open
      ? 'The response was submitted. Its lines can no longer change.'
      : l.status !== 'APPROVED'
        ? 'Only an approved line can be reopened.'
        : !by || by.login !== me
          ? by ? `Only ${by.name}, who approved this line, can reopen it.` : 'Only the person who approved this line can reopen it.'
          : !isReviewer
            ? 'Only a reviewer on this bid can reopen a line.'
            : null;
    return compact({ ok: reason === null, reason });
  };

  const bidSummary = () => {
    const m = meta();
    return compact({
      ref: bid.ref, title: bid.title, account: bid.account, stage: bid.stage, productLine: bid.productLine, release: bid.release,
      status: m.status.toLowerCase(), dueAt: bid.dueAt, scale: bid.scaleName, totalLines: bid.totalLines, version: m.version,
    });
  };

  const save = (store: MockStore, l: Line, changes: Partial<Line>, stateChanged: boolean): Line => {
    const next: Line = { ...l, ...changes, version: l.version + 1, ...(stateChanged ? { since: new Date(Date.parse(BID_DEMO.now)).toISOString() } : {}) };
    saveBidLines(store, bid.ref, lines(store).map((x) => (x.ref === l.ref ? next : x)));
    return next;
  };

  const requireVersion = (req: MockRequest): number => {
    const v = ifMatchVersion(req);
    if (v === undefined) throw new Refusal('VAL-REQ', 'Send If-Match with the version of the line you read, so you act on what you saw.', 'version');
    return v;
  };

  const checkVersion = (l: Line, version: number) => {
    if (l.version !== version) throw new Refusal('VERSION-STALE', 'Someone changed this line since you opened it. Reload it to see their change.', 'version');
  };

  const refuseUnlessEditable = (o: Opened, l: Line, keys: readonly string[]) => {
    const fa = lineAccess(o, l);
    for (const k of [...keys].sort()) {
      const a = fa[k];
      if (a === 'read') throw new Refusal('FIELD-READ-ONLY', `You can read ${k} on this line but not change it.`, k);
      if (a !== 'edit') throw new Refusal('FIELD-HIDDEN', `You cannot change ${k} on this line.`, k);
    }
  };

  const text = (v: unknown, field: string): string | null => {
    if (v === null || v === undefined) return null;
    if (typeof v !== 'string') throw new Refusal('VAL-FMT', `${field} must be text.`, field);
    const t = v.trim();
    return t ? t : null;
  };

  const guard = (req: MockRequest, store: MockStore, fn: () => MockResponse): MockResponse => {
    st = store;
    try {
      return fn();
    } catch (e) {
      if (e instanceof Refusal) return problemOf(req, e);
      throw e;
    }
  };

  /** BidService.updateLine, with its change rules. */
  const update = (req: MockRequest, store: MockStore): MockResponse => {
    const o = openForChange(req);
    const l = lineOf(store, req.params['lineRef']);
    const changes: Record<string, unknown> = { ...((req.body as Record<string, unknown> | null) ?? {}) };
    const bodyVersion = changes['version'];
    delete changes['version'];
    const version = ifMatchVersion(req) ?? (typeof bodyVersion === 'number' ? bodyVersion : undefined);
    if (version === undefined) throw new Refusal('VAL-REQ', 'Send the version of the line you edited.', 'version');
    for (const k of Object.keys(changes)) {
      if (!WRITABLE.has(k)) throw new Refusal('VAL-UNKNOWN', `A line has no field called ${k} that can be changed.`, k);
    }
    if (!Object.keys(changes).length) throw new Refusal('VAL-REQ', 'Nothing to change was sent.');
    refuseUnlessEditable(o, l, Object.keys(changes));
    checkVersion(l, version);
    if (l.status === 'LOCKED') throw new Refusal('LINE-STATE', LOCKED);

    const next: { -readonly [K in keyof Line]?: Line[K] } & { flags: string[] } = { flags: [...l.flags] };
    let status = l.status as Line['status'];
    let moneyChanged = false;
    let fitChanged = false;
    let answerChanged = false;
    const raise = (f: string) => !next.flags.includes(f) && next.flags.push(f);
    const clear = (f: string) => (next.flags = next.flags.filter((x) => x !== f));
    const resetApprovalOrEdit = (why: string) => {
      if (status === 'APPROVED') {
        status = 'CHANGED';
        next.changedWhy = why;
        raise('CHANGED');
      } else if (status !== 'CHANGED' && status !== 'IN_EDIT') {
        status = 'IN_EDIT';
        next.waitingFor = null;
      }
    };

    if ('answer' in changes) {
      const v = text(changes['answer'], 'answer');
      if (v !== l.answer) {
        resetApprovalOrEdit('Edited after approval');
        next.answer = v;
        next.origin = 'PERSON';
        answerChanged = true;
        if (v && next.flags.includes('NOSOURCE')) {
          clear('NOSOURCE');
          raise('PERSONAL');
        }
        const mentions = (phrase: string) => !!v && v.toLowerCase().replace(/\s+/g, ' ').includes(phrase.toLowerCase().replace(/\s+/g, ' ').trim());
        if (next.flags.includes('NAME') && l.nameFound && !mentions(l.nameFound)) clear('NAME');
        if (next.flags.includes('CLAIM') && l.claim?.says && !mentions(l.claim.says)) clear('CLAIM');
      }
    }
    if ('fit' in changes) {
      const label = text(changes['fit'], 'fit');
      if (!label) throw new Refusal('VAL-REQ', 'Pick our fit.', 'fit');
      const to = Object.keys(FIT_LABEL).find((k) => FIT_LABEL[k].toLowerCase() === label.toLowerCase() || k === label.toUpperCase());
      if (!to) throw new Refusal('VAL-RANGE', 'Pick one of Standard, Configure, Extend, Roadmap, Partner or Not supported.', 'fit');
      const from = l.fit;
      const reasonRaw = changes['downgradeReason'];
      if (to === from) {
        if (reasonRaw !== undefined && reasonRaw !== null) throw new Refusal('VAL-RANGE', 'The fit did not change, so there is nothing to explain.', 'downgradeReason');
      } else {
        if (from && GUARDED.has(from)) {
          const reason = text(reasonRaw, 'downgradeReason');
          if (!reason) throw new Refusal('VAL-REQ', `Give a reason for changing the fit from ${FIT_LABEL[from]}. The reviewer sees it.`, 'downgradeReason');
          next.downgradeFrom = from;
          next.downgradeReason = reason;
          // The product reviewer's own downgrade needs no second product sign-off, unless four eyes is on (D1): then
          // they have just written the line, so the downgrade goes to someone independent.
          if (o.me.login !== bid.productSigner || fourEyesOn()) raise('DOWNGRADE');
        } else if (reasonRaw !== undefined && reasonRaw !== null) {
          throw new Refusal('VAL-RANGE', 'A downgrade reason goes with a change of fit away from Extend, Roadmap or Partner.', 'downgradeReason');
        } else if (l.downgradeFrom && (GUARDED.has(to) || to === l.downgradeFrom)) {
          next.downgradeFrom = null;
          next.downgradeReason = null;
          clear('DOWNGRADE');
        }
        ['COSTED', 'DATED', 'PARTNER'].forEach(clear);
        if (MONEY_FLAG[to]) raise(MONEY_FLAG[to]);
        if (status === 'APPROVED') resetApprovalOrEdit('Fit changed after approval');
        else if (status === 'SIGNOFF') {
          status = 'IN_EDIT';
          next.waitingFor = null;
        }
        next.fit = to;
        fitChanged = true;
      }
    } else if ('downgradeReason' in changes) {
      throw new Refusal('VAL-RANGE', 'A downgrade reason goes with a change of fit away from Extend, Roadmap or Partner.', 'downgradeReason');
    }
    if ('costDays' in changes) {
      const raw = changes['costDays'];
      const days = raw === null || raw === undefined ? null : Number(raw);
      if (days !== null && (!Number.isInteger(days) || days <= 0 || days > 100_000)) throw new Refusal('VAL-RANGE', 'Enter the days as a whole number from 1 to 100,000.', 'costDays');
      if (days !== l.costDays) {
        next.costDays = days;
        moneyChanged = true;
      }
    }
    if ('costNote' in changes) next.costNote = text(changes['costNote'], 'costNote');
    if ('promise' in changes) {
      const raw = changes['promise'];
      if (raw === null) {
        if (l.promiseRelease) {
          next.promiseRelease = null;
          next.promiseDate = null;
          moneyChanged = true;
        }
      } else {
        if (typeof raw !== 'object') throw new Refusal('VAL-FMT', 'Send the promise as { "release": "R27.1" }.', 'promise');
        const release = text((raw as { release?: unknown }).release, 'promise');
        if (!release || !(release in scale.releases)) throw new Refusal('VAL-RANGE', `Pick one of the planned releases: ${Object.keys(scale.releases).join(', ')}.`, 'promise');
        if (release !== l.promiseRelease) {
          next.promiseRelease = release;
          next.promiseDate = scale.releases[release];
          moneyChanged = true;
        }
      }
    }
    if ('partnerCost' in changes) {
      const raw = changes['partnerCost'];
      if (raw === null) {
        if (l.partnerCost !== null) {
          next.partnerCost = null;
          next.partnerCostPer = null;
          next.partnerCostNote = null;
          moneyChanged = true;
        }
      } else {
        if (typeof raw !== 'object') throw new Refusal('VAL-FMT', 'Send the partner cost as { "amount": "18000.00", "per": "a year" }.', 'partnerCost');
        const pc = raw as { amount?: unknown; per?: unknown; note?: unknown };
        const amount = Number(pc.amount);
        if (pc.amount === undefined || pc.amount === null || !Number.isFinite(amount) || amount < 0 || amount > 999_999_999_999.9999) {
          throw new Refusal('VAL-RANGE', 'The partner cost must be zero or more, below a trillion, with at most four decimals.', 'partnerCost');
        }
        if (l.partnerCost === null || Number(l.partnerCost) !== amount) moneyChanged = true;
        next.partnerCost = amount.toFixed(2);
        next.partnerCostPer = text(pc.per, 'partnerCost');
        next.partnerCostNote = text(pc.note, 'partnerCost');
      }
    }
    if ('owner' in changes) {
      const raw = changes['owner'];
      const login = typeof raw === 'object' && raw !== null ? text((raw as { login?: unknown }).login, 'owner') : text(raw, 'owner');
      if (!login) throw new Refusal('VAL-REQ', 'Pick who answers the line.', 'owner');
      if (!bid.team.includes(login)) throw new Refusal('VAL-RANGE', "Only people on this bid's team can own a line.", 'owner');
      if (login !== l.owner) {
        next.owner = login;
        if (status === 'RETURNED') next.waitingFor = login;
      }
    }
    if (moneyChanged) {
      // D1: a reviewer who changes the money has written it, so they cannot then sign it off themselves.
      const holderMayKeep = !fourEyesOn();
      if (status === 'APPROVED') resetApprovalOrEdit('Price or date changed after approval');
      else if (status === 'SIGNOFF' && (!holderMayKeep || l.waitingFor !== o.me.login)) {
        status = 'IN_EDIT';
        next.waitingFor = null;
      }
    }
    // D1: whoever writes the content cannot sign it off.
    if (moneyChanged || fitChanged || answerChanged) next.contentBy = o.me.login;
    if ((moneyChanged || fitChanged || answerChanged) && l.signedKinds.length) next.signedKinds = [];
    const flagsChanged = next.flags.join() !== l.flags.join();
    const changedKeys = Object.keys(next).filter((k) => k !== 'flags');
    if (!changedKeys.length && !flagsChanged && status === l.status) return withEtag(view(o, l) as { version: number });
    const saved = save(store, l, { ...next, status }, status !== l.status || answerChanged);
    return withEtag(view(o, saved) as { version: number });
  };

  const approve = (req: MockRequest, store: MockStore): MockResponse => {
    const o = openForChange(req);
    const l = lineOf(store, req.params['lineRef']);
    checkVersion(l, requireVersion(req));
    const v = approvalOf(l, asker(o));
    // D1: the named reviewer owns or wrote this line. The self sign-off is refused (the service also audits it).
    if (v.fourEyes) throw new Refusal('LINE-FOUR-EYES', v.reason ?? '');
    if (!v.ok) throw new Refusal(v.roleRefusal ? 'LINE-ACTION' : 'LINE-STATE', v.reason ?? '');
    const isSignoff = v.label === 'Sign off';
    if (v.outcome !== 'APPROVED' && !isSignoff) throw new Refusal('LINE-STATE', `This line needs ${v.signer?.name} to sign it off. Send it for sign-off instead.`);
    if (isSignoff && v.outcome === 'SIGNOFF') {
      const kind = S.signoffRules.find((r) => r.flag === v.flag)!.signerKind;
      const saved = save(store, l, { status: 'SIGNOFF', signedKinds: [...new Set([...l.signedKinds, kind])].sort(), waitingFor: v.next!.login }, false);
      return withEtag(view(o, saved) as { version: number });
    }
    const saved = save(
      store,
      l,
      {
        status: 'APPROVED', approvedBy: o.me.login, approvedAt: BID_DEMO.now, approvedText: l.answer, approvedOnLabel: null, waitingFor: null,
        changedWhy: null, signedKinds: [], flags: l.flags.filter((f) => !['CHANGED', 'RETURNED', 'DOWNGRADE'].includes(f)),
      },
      true,
    );
    return withEtag(view(o, saved) as { version: number });
  };

  const sendForSignoff = (req: MockRequest, store: MockStore): MockResponse => {
    const o = openForChange(req);
    const l = lineOf(store, req.params['lineRef']);
    checkVersion(l, requireVersion(req));
    const v = approvalOf(l, asker(o));
    if (!v.ok) throw new Refusal(v.roleRefusal ? 'LINE-ACTION' : 'LINE-STATE', v.reason ?? '');
    if (v.label === 'Sign off') throw new Refusal('LINE-STATE', 'You are the reviewer for this line. Sign it off instead.');
    if (v.outcome !== 'SIGNOFF') throw new Refusal('LINE-STATE', `This line needs no sign-off. ${v.label} it instead.`);
    const saved = save(store, l, { status: 'SIGNOFF', waitingFor: v.signer!.login }, true);
    return withEtag(view(o, saved) as { version: number });
  };

  const returnLine = (req: MockRequest, store: MockStore): MockResponse => {
    const o = openForChange(req);
    const l = lineOf(store, req.params['lineRef']);
    refuseUnlessEditable(o, l, ['returnNote']);
    checkVersion(l, requireVersion(req));
    const rv = returnOf(l, o.me);
    if (!rv.ok) throw new Refusal('LINE-STATE', rv.reason ?? '');
    const note = text((req.body as { note?: unknown } | null)?.note, 'note');
    if (!note) throw new Refusal('VAL-REQ', 'Add a short note so the owner knows what to fix.', 'note');
    const saved = save(
      store,
      l,
      { status: 'RETURNED', returnNote: note, returnNoteBy: o.me.login, waitingFor: l.owner, signedKinds: [], flags: [...l.flags.filter((f) => f !== 'RETURNED'), 'RETURNED'] },
      true,
    );
    return withEtag(view(o, saved) as { version: number });
  };

  /**
   * LineActionsService.bulkApprove: the same approval rule line by line, each on its own; a result per line. A request
   * the bid itself refuses (locked, no access) is refused whole.
   */
  const bulkApprove = (req: MockRequest, store: MockStore): MockResponse => {
    const raw = (req.body as { lines?: unknown } | null)?.lines;
    const items = Array.isArray(raw) ? (raw as { ref?: unknown; version?: unknown }[]) : [];
    if (!items.length) throw new Refusal('VAL-REQ', 'Name at least one line to approve.', 'lines');
    if (items.length > 500) throw new Refusal('VAL-RANGE', 'Approve at most 500 lines at a time.', 'lines');
    const seen = new Set<string>();
    for (const i of items) {
      const ref = typeof i?.ref === 'string' ? i.ref.trim() : '';
      if (!ref) throw new Refusal('VAL-REQ', 'Each line needs its reference.', 'lines');
      if (typeof i.version !== 'number') throw new Refusal('VAL-REQ', `Send the version of line ${ref} you read, so you act on what you saw.`, 'lines');
      if (seen.has(ref)) throw new Refusal('VAL-RANGE', `Line ${ref} is named twice.`, 'lines');
      seen.add(ref);
    }
    const o = open(req, [SCREEN_WORKBENCH]);
    const status = meta().status;
    if (status !== 'OPEN') throw new Refusal('BID-LOCKED', `This bid is ${status.toLowerCase()}. Its lines can no longer change.`);
    const results: Record<string, unknown>[] = [];
    let approved = 0;
    for (const i of items) {
      const ref = (i.ref as string).trim();
      const one: MockRequest = { ...req, params: { ...req.params, lineRef: ref }, headers: req.headers.set('If-Match', `"${i.version}"`) };
      try {
        // Bulk accept covers only the caller's own lines (LineActionsService.bulkApprove, slice 1 review).
        const owned = lines(store).find((x) => x.ref === ref);
        if (owned && owned.owner?.toLowerCase() !== o.me.login.toLowerCase()) {
          const whose = owned.owner ? `${person(owned.owner)?.name}'s` : 'not owned by anyone';
          throw new Refusal('LINE-ACTION', `Line ${ref} is ${whose}. Accepting lines together covers only your own lines.`, 'lines');
        }
        const line = approve(one, store).body as Record<string, unknown>;
        results.push({ ref, ok: true, status: line['status'], line });
        approved++;
      } catch (e) {
        if (!(e instanceof Refusal)) throw e;
        results.push({ ref, ok: false, code: e.code, reason: e.message });
      }
    }
    return new MockResponse(200, { items: results, total: items.length, approved, refused: items.length - approved });
  };

  /** LineActionsService.reopen: the person who approved the line takes the approval back while the bid is open. */
  const reopen = (req: MockRequest, store: MockStore): MockResponse => {
    const o = open(req, [SCREEN_WORKBENCH]);
    const status = meta().status;
    if (status !== 'OPEN') throw new Refusal('BID-LOCKED', `This bid is ${status.toLowerCase()}. Its lines can no longer change.`);
    const l = lineOf(store, req.params['lineRef']);
    const version = ifMatchVersion(req);
    if (version === undefined) throw new Refusal('VAL-REQ', 'Send If-Match with the version of the line you read, so you act on what you saw.', 'version');
    // Who may reopen comes before the version (LineActionsService.reopen).
    const a = reopenAction(l, o.me.login, true, reviewer(o.me.login, o.approver)) as { ok: boolean; reason?: string };
    if (!a.ok) throw new Refusal(l.status === 'APPROVED' ? 'LINE-ACTION' : 'LINE-STATE', a.reason ?? '');
    checkVersion(l, version);
    const note = (req.body as { note?: unknown } | null)?.note;
    if (note !== undefined && note !== null && typeof note === 'string' && new TextEncoder().encode(note.trim()).length > 1000) {
      throw new Refusal('VAL-RANGE', 'The note is too long. Shorten it and try again.', 'note');
    }
    const saved = save(store, l, { status: 'IN_EDIT', approvedBy: null, approvedAt: null, approvedOnLabel: null, waitingFor: null, signedKinds: [] }, true);
    return withEtag(view(o, saved) as { version: number });
  };

  const LINE = `${BASE}/:bidRef/lines/:lineRef`;
  return [
    {
      method: 'GET',
      path: BASE,
      operationId: 'listBids',
      handle: (req, ctx) =>
        guard(req, ctx.store, () => {
          const me = who(req);
          if (!access.screenAllowed(BID_SCREENS, me.roles)) throw new Refusal('ACCESS-SCREEN', 'This screen is not part of your role. Ask an administrator if you need it.');
          const items: Record<string, unknown>[] = [];
          for (const seed of BID_SEEDS) {
            S = seed;
            bid = seed.bid;
            scale = seed.scale;
            const roles = rolesOn(me);
            if (roles.length) items.push(visible(bidSummary(), resolveAccess(access.bidPolicy, 'bid', roles), BID_STRUCTURAL));
          }
          return new MockResponse(200, { items, total: items.length });
        }),
    },
    {
      method: 'GET',
      path: `${BASE}/:bidRef`,
      operationId: 'getBid',
      handle: (req, ctx) =>
        guard(req, ctx.store, () => {
          const o = open(req, BID_SCREENS);
          const all = lines(ctx.store);
          const sectionAccess = resolveAccess(access.bidPolicy, 'sections', o.roles);
          const sections = bid.sections.map((s) => {
            const mine = all.filter((l) => l.sectionCode === s.code);
            const row = compact({
              code: s.code, name: s.name, totalLines: s.totalLines, loadedLines: mine.length,
              approvedLines: mine.filter((l) => l.status === 'APPROVED').length, sectionOwner: person(s.owner),
            });
            return visible(row, sectionAccess, new Set(['code', 'name', 'totalLines', 'loadedLines', 'approvedLines']));
          });
          const signOff = visible(
            compact({ productReviewer: person(bid.productSigner), commercialReviewer: person(bid.commercialSigner), finalApprover: person(bid.finalApprover) }),
            resolveAccess(access.bidPolicy, 'signOff', o.roles),
            new Set(),
          );
          const full = { ...bidSummary(), sections, signOff };
          return withEtag(visible(full, resolveAccess(access.bidPolicy, 'bid', o.roles), BID_STRUCTURAL) as { version: number });
        }),
    },
    {
      method: 'GET',
      path: `${BASE}/:bidRef/scale`,
      operationId: 'getScale',
      handle: (req, ctx) =>
        guard(req, ctx.store, () => {
          open(req, [SCREEN_WORKBENCH, SCREEN_SCALE]);
          return new MockResponse(200, {
            codes: scale.codes.map((c) => compact({ code: c.code, label: c.label, score: c.score, moneyRule: c.moneyRule.toLowerCase(), note: c.note })),
            ourFit: Object.fromEntries(Object.entries(scale.fits).map(([fit, code]) => [FIT_LABEL[fit], code])),
            dayRate: money(Number(bid.dayRate), bid.currency),
            releases: scale.releases,
          });
        }),
    },
    {
      method: 'GET',
      path: `${BASE}/:bidRef/lines`,
      operationId: 'listLines',
      handle: (req, ctx) =>
        guard(req, ctx.store, () => {
          const o = open(req, [SCREEN_WORKBENCH]);
          const items = lines(ctx.store).map((l) => view(o, l));
          return new MockResponse(200, { items, total: items.length });
        }),
    },
    {
      method: 'GET',
      path: LINE,
      operationId: 'getLine',
      handle: (req, ctx) =>
        guard(req, ctx.store, () => {
          const o = open(req, [SCREEN_WORKBENCH]);
          return withEtag(view(o, lineOf(ctx.store, req.params['lineRef'])) as { version: number });
        }),
    },
    { method: 'PUT', path: LINE, operationId: 'updateLine', handle: (req, ctx) => guard(req, ctx.store, () => update(req, ctx.store)) },
    { method: 'POST', path: `${LINE}/actions/approve`, operationId: 'approveLine', handle: (req, ctx) => guard(req, ctx.store, () => approve(req, ctx.store)) },
    { method: 'POST', path: `${LINE}/actions/send-for-signoff`, operationId: 'sendForSignoff', handle: (req, ctx) => guard(req, ctx.store, () => sendForSignoff(req, ctx.store)) },
    { method: 'POST', path: `${LINE}/actions/return`, operationId: 'returnLine', handle: (req, ctx) => guard(req, ctx.store, () => returnLine(req, ctx.store)) },
    { method: 'POST', path: `${BASE}/:bidRef/lines/actions/bulk-approve`, operationId: 'bulkApproveLines', handle: (req, ctx) => guard(req, ctx.store, () => bulkApprove(req, ctx.store)) },
    { method: 'POST', path: `${LINE}/actions/reopen`, operationId: 'reopenLine', handle: (req, ctx) => guard(req, ctx.store, () => reopen(req, ctx.store)) },
  ];
}
