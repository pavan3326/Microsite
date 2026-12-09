/**
 * The requirements workbench (DS-BID-04), its grid (DS-BID-07) and bulk accept (DS-BID-05): the pure rules the screens
 * share. Slice 1b, 8 Dec 2026. Ported from the reviewed prototype (design/options_workbench/workbench.html: laneOf,
 * rank, rowTag, metrics, eligible), with three changes the contract forces:
 *
 * - Approval is the server's. A line's `actions.approve` and `actions.return` say what the person can do and why not;
 *   nothing here re-decides it. The prototype's local approval rule is gone.
 * - Visibility is the server's. A field the line's `access` map does not list is hidden, and a hidden value is never
 *   counted, shown or guessed. Missing is missing: it is never a zero.
 * - Only loaded lines exist. The prototype faked 372 "unloaded" lines; here they arrive with the RFP import.
 *
 * No function here checks a persona. Everything is a fact about a line, its access map or the bid.
 */
import type { Bid, BidLine, BidScale, Fit, LineFlag } from '@wc/api/lib/domains/bid/bid.models';

export type LaneId = 'needs' | 'held' | 'costs' | 'confident' | 'done' | 'all';
/** The lanes for a person who works or reviews lines: "Needs you" first, the lines they hold. */
export const LANES: readonly LaneId[] = ['needs', 'costs', 'confident', 'done', 'all'];
/** The lanes for a person who only reads the bid (bid manager, final approver): they hold nothing, so they open on
 * "Held by", every open line with who holds it and for how long (slice 1 review, 9 Dec 2026). */
export const READER_LANES: readonly LaneId[] = ['held', 'costs', 'confident', 'done', 'all'];

/** Fits whose removal changes what we commit (price, date or partner): lowering away from them needs a reason. */
export const GUARDED_FITS: readonly Fit[] = ['Extend', 'Roadmap', 'Partner'];
const MONEY_FLAGS: readonly LineFlag[] = ['costed', 'dated', 'partner'];
const NEED_FLAGS: readonly LineFlag[] = ['nosource', 'personal', 'returned', 'name', 'claim', 'changed', 'downgrade'];
/** The order "Needs you" works in: what must not reach the bank first. */
const NEED_ORDER: readonly LineFlag[] = ['name', 'claim', 'changed', 'returned', 'downgrade', 'nosource', 'personal'];

const flagsOf = (l: BidLine): readonly LineFlag[] => l.flags ?? [];
export const hasFlag = (l: BidLine, f: LineFlag): boolean => flagsOf(l).includes(f);

/** Which kind of line it is (the lane it sits in, other than the personal "Needs you" and "Held by" views). */
export function laneOf(l: BidLine): Exclude<LaneId, 'all' | 'held'> {
  if (l.status === 'approved' || l.status === 'locked') return 'done';
  if (flagsOf(l).some((f) => MONEY_FLAGS.includes(f))) return 'costs';
  if (flagsOf(l).some((f) => NEED_FLAGS.includes(f)) || l.band !== 'strong' || l.status === 'signoff') return 'needs';
  return 'confident';
}

function rank(l: BidLine): number {
  const i = NEED_ORDER.findIndex((f) => hasFlag(l, f));
  return (i < 0 ? 9 : i) * 10 + (l.priority === 'Must' ? 0 : 1);
}

/** The bank's own order: section letter, then the number (A.7 before A.12). */
export function compareRef(a: string, b: string): number {
  const [sa, na] = a.split('.');
  const [sb, nb] = b.split('.');
  return sa.localeCompare(sb) || (Number(na) || 0) - (Number(nb) || 0) || a.localeCompare(b);
}

export interface LineFilter {
  /** The signed-in person: "Needs you" is the open lines they hold, and only those. */
  readonly me?: string | null;
  /** Only lines that wait on this login. */
  readonly mine?: string | null;
  /** Only lines held by this login. */
  readonly heldBy?: string | null;
}

export function inFilter(l: BidLine, f: LineFilter): boolean {
  if (f.mine && l.holder?.login !== f.mine) return false;
  if (f.heldBy && l.holder?.login !== f.heldBy) return false;
  // A done line waits on nobody, so a holder filter leaves it out.
  if ((f.mine || f.heldBy) && laneOf(l) === 'done') return false;
  return true;
}

/** A lane's lines, filtered and in the lane's order. */
export function laneLines(lines: readonly BidLine[], lane: LaneId, filter: LineFilter = {}): BidLine[] {
  const open = (l: BidLine) => laneOf(l) !== 'done';
  const inLane = (l: BidLine): boolean => {
    if (lane === 'all') return true;
    // Needs you: every open line the person holds, whatever kind it is. Lines that need someone else are theirs.
    if (lane === 'needs') return open(l) && !!filter.me && l.holder?.login === filter.me;
    // Held by: every open line that waits on someone.
    if (lane === 'held') return open(l) && !!l.holder;
    return laneOf(l) === lane;
  };
  const byHolder = (a: BidLine, b: BidLine) =>
    (a.holder?.name ?? '').localeCompare(b.holder?.name ?? '') || (a.since ?? '').localeCompare(b.since ?? '') || compareRef(a.ref, b.ref);
  return lines
    .filter((l) => inLane(l) && inFilter(l, filter))
    .sort((a, b) => (lane === 'needs' ? rank(a) - rank(b) || compareRef(a.ref, b.ref) : lane === 'held' ? byHolder(a, b) : compareRef(a.ref, b.ref)));
}

/** Everyone the open lines wait on, most lines first, with the oldest wait. */
export function holders(lines: readonly BidLine[], today: string): { login: string; name: string; count: number; oldest: number | null }[] {
  const m = new Map<string, { login: string; name: string; count: number; oldest: number | null }>();
  for (const l of lines) {
    if (laneOf(l) === 'done' || !l.holder) continue;
    const e = m.get(l.holder.login) ?? { login: l.holder.login, name: l.holder.name, count: 0, oldest: null };
    e.count++;
    const a = ageDays(l.since, today);
    if (a !== null) e.oldest = Math.max(e.oldest ?? 0, a);
    m.set(l.holder.login, e);
  }
  return [...m.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Whole days a line has waited in its state, on the deal's clock. Null when the line does not say. */
export function ageDays(since: string | undefined, today: string): number | null {
  if (!since) return null;
  const s = Date.UTC(+since.slice(0, 4), +since.slice(5, 7) - 1, +since.slice(8, 10));
  const t = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10));
  if (Number.isNaN(s) || Number.isNaN(t)) return null;
  return Math.max(0, Math.round((t - s) / 86_400_000));
}

/** The one tag a row carries in the list and the grid: a text key, its tone and any value it needs. */
export interface RowTag {
  readonly key: string;
  readonly tone: 'warning' | 'info' | 'neutral' | 'success';
  readonly params?: Record<string, string | number>;
  readonly icon?: 'coins' | 'calendar';
}

export function rowTag(l: BidLine): RowTag {
  const f = (x: LineFlag) => hasFlag(l, x);
  if (f('name')) return { key: 'tag.name', tone: 'warning' };
  if (f('claim')) return { key: 'tag.claim', tone: 'warning' };
  if (f('changed')) return { key: 'tag.changed', tone: 'info' };
  if (f('returned')) return { key: 'tag.returned', tone: 'warning' };
  if (f('downgrade') && l.status !== 'signoff') return { key: 'tag.downgrade', tone: 'warning' };
  if (f('nosource')) return { key: 'tag.nosource', tone: 'warning' };
  if (l.status === 'signoff') return { key: 'tag.with', tone: 'info', params: { name: firstName(l.holder?.name) } };
  if (f('personal')) return { key: 'tag.nosource', tone: 'warning' };
  if (f('costed')) return l.costDays != null ? { key: 'tag.days', tone: 'neutral', params: { n: l.costDays }, icon: 'coins' } : { key: 'tag.daysNeeded', tone: 'neutral', icon: 'coins' };
  if (f('dated')) return l.promise ? { key: 'tag.release', tone: 'neutral', params: { release: releaseWords(l.promise.release, undefined, l.promise.date) }, icon: 'calendar' } : { key: 'tag.dateNeeded', tone: 'neutral', icon: 'calendar' };
  if (f('partner')) return { key: 'tag.partner', tone: 'neutral' };
  if (l.status === 'approved') return { key: 'tag.approved', tone: 'success' };
  if (l.status === 'locked') return { key: 'tag.locked', tone: 'neutral' };
  if (l.band === 'check') return { key: 'tag.check', tone: 'warning' };
  return l.fit ? { key: 'tag.fit', tone: 'neutral', params: { fit: l.fit } } : { key: 'tag.noFit', tone: 'neutral' };
}

export function firstName(name: string | undefined): string {
  return (name ?? '').split(' ')[0] ?? '';
}

// ------------------------------------------------------------------ money: decimal strings, never floats in the sum

/** A decimal string ("25200.00") as pence. Null when absent or unreadable: never zero. */
export function pence(amount: string | undefined | null): number | null {
  if (amount === undefined || amount === null || amount.trim() === '') return null;
  const n = Number(amount);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** A field this person sees on this line (the server's access map lists it). */
export const sees = (l: BidLine, field: string): boolean => l.access?.[field] !== undefined;
export const edits = (l: BidLine, field: string): boolean => l.access?.[field] === 'edit';

/**
 * A sum that keeps what it could not count. `known` lines added in; `missing` lines that should carry the value but
 * do not; `hidden` lines whose value this person may not see. Neither of the last two is ever added as zero.
 * `value` is null when nothing could be counted.
 */
export interface Tally {
  readonly lines: number;
  readonly known: number;
  readonly missing: number;
  readonly hidden: number;
  readonly value: number | null;
}

function tally(lines: readonly BidLine[], field: string, read: (l: BidLine) => number | null | undefined): Tally {
  let known = 0;
  let missing = 0;
  let hidden = 0;
  let sum = 0;
  for (const l of lines) {
    if (!sees(l, field)) {
      hidden++;
      continue;
    }
    const v = read(l);
    if (v === null || v === undefined || Number.isNaN(v)) missing++;
    else {
      known++;
      sum += v;
    }
  }
  return { lines: lines.length, known, missing, hidden, value: known ? sum : null };
}

export interface Totals {
  /** Priced builds (fit Extend): days, and cost in pence. */
  readonly priced: { readonly days: Tally; readonly cost: Tally };
  /** Dated promises (fit Roadmap): how many carry a release, and the earliest. */
  readonly dated: { readonly lines: number; readonly withRelease: number; readonly hidden: number; readonly earliest: string | null };
  /** Partner lines: what the partner costs us, in pence. */
  readonly partner: Tally;
  readonly currency: string | null;
}

/** Days and money by fit over the lines given (the grid passes the rows it shows). */
export function totals(lines: readonly BidLine[], scale: BidScale | null): Totals {
  const priced = lines.filter((l) => l.fit === 'Extend');
  const dated = lines.filter((l) => l.fit === 'Roadmap');
  const partner = lines.filter((l) => l.fit === 'Partner');
  const releaseOrder = Object.keys(scale?.releases ?? {});
  const datedSeen = dated.filter((l) => sees(l, 'promise'));
  const releases = datedSeen.map((l) => l.promise?.release).filter((r): r is string => !!r);
  releases.sort((a, b) => (releaseOrder.indexOf(a) - releaseOrder.indexOf(b)) || a.localeCompare(b));
  const currency = lines.find((l) => l.cost)?.cost?.currency ?? lines.find((l) => l.partnerCost)?.partnerCost?.currency ?? scale?.dayRate?.currency ?? null;
  return {
    priced: {
      days: tally(priced, 'costDays', (l) => l.costDays),
      cost: tally(priced, 'cost', (l) => pence(l.cost?.amount)),
    },
    dated: { lines: dated.length, withRelease: releases.length, hidden: dated.length - datedSeen.length, earliest: releases[0] ? releaseWords(releases[0], scale?.releases) : null },
    partner: tally(partner, 'partnerCost', (l) => pence(l.partnerCost?.amount)),
    currency,
  };
}

// ------------------------------------------------------------------ whole-bid figures for the header

export interface BidFigures {
  readonly total: number;
  readonly loaded: number;
  readonly approved: number;
  /** Average bank score over approved lines that show a score; null when there are none. */
  readonly score: number | null;
  readonly scored: number;
  /** If every loaded line with a fit went as it stands. */
  readonly projected: number | null;
  readonly exposure: Totals;
  readonly toClear: number;
  readonly problems: number;
}

export function bidFigures(bid: Bid | null, lines: readonly BidLine[], scale: BidScale | null): BidFigures {
  const total = bid?.totalLines ?? lines.length;
  const approvedLines = lines.filter((l) => l.status === 'approved' || l.status === 'locked');
  // The bid's section counts include lines this person cannot list; prefer them when the bid sends them.
  const sectionApproved = bid?.sections?.reduce((a, s) => a + (s.approvedLines ?? 0), 0);
  const approved = sectionApproved ?? approvedLines.length;
  const scoredLines = approvedLines.filter((l) => typeof l.score === 'number');
  const withFit = lines.filter((l) => typeof l.score === 'number');
  const avg = (ls: readonly BidLine[]) => (ls.length ? ls.reduce((a, l) => a + (l.score as number), 0) / ls.length : null);
  return {
    total,
    loaded: lines.length,
    approved,
    score: avg(scoredLines),
    scored: scoredLines.length,
    projected: avg(withFit),
    exposure: totals(lines, scale),
    toClear: Math.max(0, total - approved),
    problems: lines.filter((l) => laneOf(l) !== 'done' && (hasFlag(l, 'name') || hasFlag(l, 'claim'))).length,
  };
}

// ------------------------------------------------------------------ bulk accept (DS-BID-05)

/**
 * The stated policy for accepting lines together: a strong library match, fit Standard or Configure (the bank sees A),
 * no flag of any kind, not approved yet, owned by the person accepting, and the server says this person may approve it now (not "send for
 * sign-off"). Lines with a price, a date, a partner, a problem or no source always stay with a person.
 */
export function bulkEligible(lines: readonly BidLine[], me: string): BidLine[] {
  return lines
    .filter(
      (l) =>
        // Only the person's own lines: the service refuses anyone else's in a bulk accept.
        !!me &&
        l.owner?.login === me &&
        l.band === 'strong' &&
        (l.fit === 'Standard' || l.fit === 'Configure') &&
        !flagsOf(l).length &&
        l.status !== 'approved' &&
        l.status !== 'signoff' &&
        l.status !== 'locked' &&
        l.actions.approve.ok &&
        l.actions.approve.outcome === 'approved' &&
        l.actions.approve.label === 'Approve',
    )
    .sort((a, b) => compareRef(a.ref, b.ref));
}

/** What a bulk accept leaves with people: open lines outside the policy, by why. */
export function heldBack(lines: readonly BidLine[], accepted: readonly BidLine[]): { needs: number; costs: number; other: number } {
  const taken = new Set(accepted.map((l) => l.ref));
  const open = lines.filter((l) => laneOf(l) !== 'done' && !taken.has(l.ref));
  const needs = open.filter((l) => laneOf(l) === 'needs').length;
  const costs = open.filter((l) => laneOf(l) === 'costs').length;
  return { needs, costs, other: open.length - needs - costs };
}

/** The line as it shows while a bulk accept waits out its undo window: approved by me, nothing sent yet. */
export function pendingView(l: BidLine, me: { login: string; name: string }): BidLine {
  return {
    ...l,
    status: 'approved',
    approvedBy: { login: me.login, name: me.name },
    actions: {
      approve: { ok: false, reason: 'Accepted under policy. Undo is open for a few seconds.' },
      return: { ok: false, reason: 'Accepted under policy. Undo is open for a few seconds.' },
    },
  };
}

// ------------------------------------------------------------------ four eyes (D1)

/** The server's wording when a person owns or wrote the line they are the named reviewer for (ApprovalRule, D1). */
const FOUR_EYES_LEAD = 'You own or wrote this line, so you cannot sign it off.';

/**
 * When a line is the person's own and its sign-off went to someone else (D1), who it went to. Null otherwise.
 * The service says it as fields on the line (`actions.approve.fourEyes` and `signer`, 8 Dec 2026); the holder wins
 * once the line is waiting. A line from an older service without the fields falls back to the reason's wording.
 */
export function fourEyesOf(l: BidLine, myLogin: string | null): { signer: string } | null {
  const a = l.actions.approve;
  if (a.fourEyes !== undefined) {
    if (!a.fourEyes || !myLogin) return null;
    if (l.status === 'signoff' && l.holder && l.holder.login !== myLogin) return { signer: l.holder.name };
    return a.signer ? { signer: a.signer } : null;
  }
  const reason = a.reason ?? '';
  if (!myLogin || l.owner?.login !== myLogin || !reason.startsWith(FOUR_EYES_LEAD)) return null;
  if (l.status === 'signoff' && l.holder && l.holder.login !== myLogin) return { signer: l.holder.name };
  const routed = /([^.]+) signs it off instead\.\s*$/.exec(reason) ?? /Waiting for ([^.]+) to sign off\.\s*$/.exec(reason);
  return routed ? { signer: routed[1].trim() } : null;
}

// ------------------------------------------------------------------ fit changes

/** Moving away from a priced, dated or partner fit is a downgrade: it needs a reason and a reviewer. */
export function isDowngrade(from: Fit | undefined, to: Fit): boolean {
  return !!from && from !== to && GUARDED_FITS.includes(from);
}

/** The bank's code for a fit on this bid's scale, and that code's score and label. */
export function codeFor(scale: BidScale | null, fit: Fit | undefined): { code: string; label: string; score: number; note?: string } | null {
  if (!scale || !fit) return null;
  const code = scale.ourFit[fit];
  const info = code ? scale.codes.find((c) => c.code === code) : undefined;
  return code && info ? { code, label: info.label, score: info.score, note: info.note } : null;
}

/** Where the selection goes after a line leaves the lane: the next line, else the one before, else nothing. */
export function nextAfter(before: readonly BidLine[], after: readonly BidLine[], ref: string): string | null {
  const at = after.findIndex((l) => l.ref === ref);
  if (at >= 0) return (after[at + 1] ?? after[at]).ref;
  const was = before.findIndex((l) => l.ref === ref);
  if (!after.length) return null;
  return after[Math.min(Math.max(was, 0), after.length - 1)].ref;
}

// ------------------------------------------------------------------ bulk accept: hold, then send

/**
 * Bulk accept's one-step undo. The service has no way to take an approval back, so the approvals are held for the
 * undo window and only then sent (`send`). `undo` inside the window drops them: nothing reached the service.
 * `flush` sends at once (the person leaves the page). Closing the tab inside the window sends nothing.
 */
export class BulkHold<T> {
  private held: { items: readonly T[]; timer: ReturnType<typeof setTimeout> } | null = null;
  private sentAt = 0;

  constructor(
    private readonly send: (items: readonly T[]) => void,
    private readonly windowMs: number,
    private readonly now: () => number = () => Date.now(),
  ) {}

  get pending(): readonly T[] | null {
    return this.held?.items ?? null;
  }

  hold(items: readonly T[]): void {
    this.flush();
    const timer = setTimeout(() => this.flush(), this.windowMs);
    this.held = { items, timer };
  }

  /** 'undone' inside the window; 'too-late' shortly after the lines were sent; 'nothing' otherwise. */
  undo(): 'undone' | 'too-late' | 'nothing' {
    if (this.held) {
      clearTimeout(this.held.timer);
      this.held = null;
      return 'undone';
    }
    return this.sentAt && this.now() - this.sentAt < 60_000 ? 'too-late' : 'nothing';
  }

  flush(): void {
    if (!this.held) return;
    const { items, timer } = this.held;
    clearTimeout(timer);
    this.held = null;
    this.sentAt = this.now();
    this.send(items);
  }
}

/**
 * Slice-1 fix 16: a release in plain words - its month ("Jun 2027") when we know it, otherwise its number without the
 * internal prefix ("26.3"). The strings add the word "release", so the reader sees "Jun 2027 release".
 */
export function releaseWords(code: string, releases?: Readonly<Record<string, string>> | null, date?: string | null): string {
  return date || releases?.[code] || code.replace(/^R/i, '');
}
