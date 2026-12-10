/**
 * The bid set-up stand-in (`contracts/bid-setup.yaml`, 13 operations): bid set-up (DS-BID-01), RFP import (DS-BID-02)
 * and the bid's scale mapping (DS-BID-03), for running the UI without the service.
 *
 * The real service is app/api bidsetup (BidSetupController, BidSetupService, RfpImportService, BidGate, ImportRows,
 * SheetReader). This file mirrors it so the UI sees the same JSON and the same refusals for the same person:
 * - the same checks in the same order: permission, scope and deal team (AccessService), screen, field policy, the bid
 *   still open, then version and the step's own rules, with the service's codes and words;
 * - the same seed: open opportunities, tracker templates and library scales from the migrations V111 and V112;
 * - the same rules for reading the file, suggesting columns, matching sections, splitting and joining lines.
 *
 * A bid created here joins the bid stand-in (bid.mock.ts) without changing it: `withBidSetupSeeds` wraps the bid
 * handlers so every request first lays the bids this stand-in keeps into the bid stand-in's exported seed list, and
 * committed lines are written through its `saveBidLines`. So the workbench reads a new bid, its lines, owners and scale
 * exactly as it reads the demo bid. The bid's version and status stay where the bid stand-in keeps them (`bidMeta`).
 *
 * Not mirrored: the audit trail and outbox events; the old binary Excel format (xls), which the service reads and the
 * stand-in refuses with IMPORT-UNREADABLE (sheet-reader.ts); dates and number formats inside a workbook. When the two
 * disagree, the service is right.
 */
import { WcScreenFieldPolicy } from '@wc/core';
import type { MockStore } from '../../mock/mock-store';
import { MockHandler, MockRequest, MockResponse } from '../../mock/mock-types';
import { BID_SEEDS, BidSeed, bidLines, bidMeta, saveBidLines, setBidMeta, type Line } from '../bid/bid.mock';
import type { BidRecord, PersonRef, ScaleRecord } from '../bid/bid.records';
import { BID_DEMO } from '../bid/bid.seed';
import * as R from './import-rules';
import { matchLine, matchPool } from './library-match';
import { BID_SEED_IMPORTS } from '../bid/bid-complete.seed.generated';
import { FileKind, Grid, MAX_BYTES, MAX_ROWS, SheetError, gridWidth, kindOf, readSheet } from './sheet-reader';

// ------------------------------------------------------------------ the service's constants

const SCREEN_SETUP = 'DS-BID-01';
const SCREEN_IMPORT = 'DS-BID-02';
const SCREEN_SCALE = 'DS-BID-03';
const OWNER_ROLES = ['FNL', 'TEC', 'SIZ', 'LEG'];
const MONEY_RULES: Record<string, string> = { priced: 'PRICED', dated: 'DATED', free: 'FREE', none: 'NONE' };
const SECTION_CODE = /^[A-Za-z0-9][A-Za-z0-9.\-]{0,19}$/;
const MAX_SECTIONS = 30;
const PREVIEW_ROWS = 5;
const MAX_PARTS = 10;
const BID_STRUCTURAL = new Set(['ref', 'status', 'version', 'sections', 'signOff', 'lineCount', 'importStatus', 'access']);
/** Fit, in the service's enum order, and its label. */
const FITS: readonly [string, string][] = [
  ['STANDARD', 'Standard'], ['CONFIGURE', 'Configure'], ['EXTEND', 'Extend'], ['ROADMAP', 'Roadmap'], ['PARTNER', 'Partner'], ['NOT_SUPPORTED', 'Not supported'],
];

/** app/db/tools/generate_seed.py ROLE_PERMISSIONS: the three bid permissions set-up checks. */
const PERMISSIONS: Record<string, readonly string[]> = {
  SEL: ['BID_READ'], FNL: ['BID_READ'], TEC: ['BID_READ'], SIZ: ['BID_READ'], LEG: ['BID_READ'], PRV: ['BID_READ'], COM: ['BID_READ'],
  BID: ['BID_READ', 'BID_CREATE', 'BID_ASSIGN'], FAP: ['BID_READ'], BUH: ['BID_READ'],
};
/** Roles that read every record in their scope without being on the deal team. */
const WHOLE_SCOPE = new Set(['BUH', 'ADM', 'SEC', 'SOP']);

const STATUS_TEXT: Record<number, string> = {
  401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict', 412: 'Precondition Failed', 413: 'Payload Too Large',
  415: 'Unsupported Media Type', 422: 'Unprocessable Entity',
};
const CODE_STATUS: Record<string, number> = {
  'AUTH-REQUIRED': 401, 'ACCESS-NO-PERMISSION': 403, 'ACCESS-OUT-OF-SCOPE': 403, 'ACCESS-NOT-ON-TEAM': 403, 'ACCESS-SCREEN': 403,
  'FIELD-READ-ONLY': 403, 'FIELD-HIDDEN': 403, 'NOT-FOUND': 404, 'BID-STATE': 409, 'BID-LOCKED': 409, 'BID-EXISTS': 409, 'IMPORT-STATE': 409,
  'VERSION-STALE': 412, 'IMPORT-TOO-LARGE': 413, 'IMPORT-FILE-TYPE': 415, 'MEDIA-TYPE': 415, 'IMPORT-UNREADABLE': 422, 'IMPORT-ROWS-UNFIXED': 422,
  'IMPORT-COUNTS': 422, 'VAL-REQ': 422, 'VAL-RANGE': 422, 'VAL-FMT': 422, 'VAL-UNKNOWN': 422,
};
const ACCESS_TEXT: Record<string, string> = {
  'ACCESS-NO-PERMISSION': 'None of your roles allows this.',
  'ACCESS-OUT-OF-SCOPE': 'This record is outside the business unit, product line or region your roles cover.',
  'ACCESS-NOT-ON-TEAM': "You are not on this deal's team. Ask the bid manager to add you.",
};
const STALE_BID = 'Someone changed this bid since you opened it. Reload to see their change.';
const STALE_SCALE = 'Someone changed this scale since you opened it. Reload to see their change.';
const STALE_IMPORT = 'Someone changed this import since you opened it. Reload to see their change.';

// ------------------------------------------------------------------ the seed (migrations V111 and V112)

interface Opportunity {
  readonly ref: string; readonly account: string; readonly title: string; readonly stage: string; readonly productLine: string;
  readonly release: string | null; readonly region: string; readonly oppType: string; readonly timeZone: string; readonly bu: string;
}

const OPPORTUNITIES: readonly Opportunity[] = [
  { ref: 'OPP-2027-004', account: 'Ashcombe & Hale Private Bank', title: 'Wealth platform replacement', stage: 'P3', productLine: 'EMACH_WEALTH', release: 'R26.3', region: 'UK', oppType: 'NEW_LOGO', timeZone: 'Europe/London', bu: 'WEALTH' },
  { ref: 'OPP-2027-011', account: 'Harrowgate & Pryce Wealth', title: 'Discretionary portfolio platform', stage: 'P3', productLine: 'EMACH_WEALTH', release: 'R26.3', region: 'UK', oppType: 'NEW_LOGO', timeZone: 'Europe/London', bu: 'WEALTH' },
  { ref: 'OPP-2027-015', account: 'Al Waha Private Bank', title: 'Private banking front office', stage: 'P3', productLine: 'EMACH_WEALTH', release: 'R26.3', region: 'ME', oppType: 'NEW_LOGO', timeZone: 'Asia/Dubai', bu: 'WEALTH' },
  { ref: 'OPP-2027-018', account: 'Kestrel Trust Bank', title: 'Adviser workstation refresh', stage: 'P2', productLine: 'EMACH_WEALTH', release: 'R26.3', region: 'UK', oppType: 'EXISTING', timeZone: 'Europe/London', bu: 'WEALTH' },
  { ref: 'OPP-2027-021', account: 'Brookmere Building Society', title: 'Mortgage origination platform', stage: 'P3', productLine: 'EMACH_LENDING', release: null, region: 'UK', oppType: 'NEW_LOGO', timeZone: 'Europe/London', bu: 'WEALTH' },
];

interface Template {
  readonly code: string; readonly name: string; readonly description: string; readonly productLine: string | null;
  readonly sections: readonly { code: string; name: string; ownerRole: string }[];
}

const TEMPLATES: readonly Template[] = [
  {
    code: 'WEALTH_PLATFORM_RFP', name: 'Wealth platform RFP', description: 'Six sections for a full platform replacement', productLine: 'EMACH_WEALTH',
    sections: [
      { code: 'A', name: 'Client onboarding and KYC', ownerRole: 'FNL' }, { code: 'B', name: 'Portfolio management and mandates', ownerRole: 'FNL' },
      { code: 'C', name: 'Orders and execution', ownerRole: 'FNL' }, { code: 'D', name: 'Reporting and statements', ownerRole: 'FNL' },
      { code: 'E', name: 'Integration and data', ownerRole: 'TEC' }, { code: 'F', name: 'Security and access', ownerRole: 'TEC' },
    ],
  },
  {
    code: 'SHORT_RFI', name: 'Short-form RFI', description: 'Four sections for an early request for information', productLine: null,
    sections: [
      { code: 'A', name: 'Business capability', ownerRole: 'FNL' }, { code: 'B', name: 'Technology and hosting', ownerRole: 'TEC' },
      { code: 'C', name: 'Implementation and sizing', ownerRole: 'SIZ' }, { code: 'D', name: 'Commercial and legal terms', ownerRole: 'LEG' },
    ],
  },
  {
    code: 'SECURITY_QUESTIONNAIRE', name: 'Security and resilience questionnaire', description: 'Three sections for a stand-alone security return', productLine: null,
    sections: [
      { code: 'A', name: 'Information security', ownerRole: 'TEC' }, { code: 'B', name: 'Resilience and continuity', ownerRole: 'TEC' },
      { code: 'C', name: 'Data protection and privacy', ownerRole: 'LEG' },
    ],
  },
];

interface ScaleCode { code: string; label: string; score: number; moneyRule: string; note: string }
/** DS_BID_RESPONSE_SCALE with its codes and fit map. A bid's own copy has scopeType BID. */
interface ScaleRec {
  id: number; code: string; name: string; scopeType: string; version: number; codes: ScaleCode[]; fits: Record<string, string>;
}

const LIBRARY: readonly ScaleRec[] = [
  {
    id: 1, code: 'DEMO_BANK_FIVE', name: BID_DEMO.bid.scaleName, scopeType: 'GLOBAL', version: 1,
    codes: BID_DEMO.scale.codes.map((c) => ({ code: c.code, label: c.label, score: c.score, moneyRule: c.moneyRule, note: c.note })),
    fits: { ...BID_DEMO.scale.fits },
  },
  {
    id: 2, code: 'GULF_FOUR_POINT', name: 'Gulf private bank, four-point', scopeType: 'REGION', version: 1,
    codes: [
      { code: 'FC', label: 'Fully compliant', score: 4, moneyRule: 'NONE', note: 'Out of the box' },
      { code: 'PC', label: 'Partially compliant', score: 2, moneyRule: 'PRICED', note: 'Gap closed by a priced change' },
      { code: 'FR', label: 'Future release', score: 1, moneyRule: 'FREE', note: 'Free to the bank if the date is missed' },
      { code: 'NC', label: 'Not compliant', score: 0, moneyRule: 'NONE', note: 'Scores nothing' },
    ],
    fits: { STANDARD: 'FC', CONFIGURE: 'FC', EXTEND: 'PC', ROADMAP: 'FR', PARTNER: 'PC', NOT_SUPPORTED: 'NC' },
  },
  {
    id: 3, code: 'UK_ZERO_TO_THREE', name: 'UK numeric, 0 to 3', scopeType: 'REGION', version: 1,
    codes: [
      { code: '3', label: 'Met in full today', score: 3, moneyRule: 'NONE', note: 'No cost to the bank' },
      { code: '2', label: 'Met with change', score: 2, moneyRule: 'PRICED', note: 'Change priced in the commercial' },
      { code: '1', label: 'Planned', score: 1, moneyRule: 'DATED', note: 'Needs a release and date' },
      { code: '0', label: 'Not met', score: 0, moneyRule: 'NONE', note: 'Scores nothing' },
    ],
    fits: { STANDARD: '3', CONFIGURE: '3', EXTEND: '2', ROADMAP: '1', PARTNER: '2', NOT_SUPPORTED: '0' },
  },
];

/** A holder the service's demo data has and the app's demo directory does not (out of scope on every wealth bid). */
const SERVICE_ONLY_PEOPLE: readonly SetupPerson[] = [
  { login: 'noor.haddad', name: 'Noor Haddad', grants: [{ role: 'FNL', bu: 'WEALTH', productLine: 'EMACH_LENDING' }] },
];

// ------------------------------------------------------------------ what the app tells the stand-in

export interface SetupGrant {
  readonly role: string;
  readonly bu?: string | null;
  readonly productLine?: string | null;
  readonly region?: string | null;
}

export interface SetupPerson {
  readonly login: string;
  readonly name: string;
  readonly grants: readonly SetupGrant[];
}

export interface BidSetupMockAccess {
  /** The signed-in person by login; null when the request carries no usable sign-in (401). */
  caller(req: MockRequest): { login: string } | null;
  /** True when one of the roles is listed for one of the screens (the screen policy). */
  screenAllowed(screenIds: readonly string[], roles: readonly string[]): boolean;
  /** The generated field policies of the three screens. */
  readonly policies: Readonly<Record<'DS-BID-01' | 'DS-BID-02' | 'DS-BID-03', WcScreenFieldPolicy>>;
  /** Every demo person with their role grants and each grant's scope (DS_IAM_ROLE_GRANT). */
  people(): readonly SetupPerson[];
}

// ------------------------------------------------------------------ problems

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
      type: `urn:dealstudio:problem:${e.code.toLowerCase()}`, title: STATUS_TEXT[status] ?? 'Error', status, detail: e.message, instance: req.path,
      errors: [e.field ? { code: e.code, field: e.field } : { code: e.code }],
    },
    { 'Content-Type': 'application/problem+json' },
  );
}

const withEtag = (body: Record<string, unknown>, status = 200, headers: Record<string, string> = {}) =>
  new MockResponse(status, body, { ETag: `"${body['version']}"`, ...headers });

// ------------------------------------------------------------------ stored rows

interface SetupBid {
  readonly record: BidRecord;
  readonly oppRef: string | null;
  readonly timeZone: string | null;
  readonly template: string | null;
  readonly scaleId: number;
  readonly bu: string;
  readonly region: string | null;
  readonly oppType: string | null;
}

interface ImportRec {
  id: number; bidRef: string; fileName: string; fileKind: FileKind; fileSize: number; grid: Grid; headerRow: number | null;
  colRef: number | null; colSection: number | null; colRequirement: number | null; colPriority: number | null;
  status: 'UPLOADED' | 'MAPPED' | 'COMMITTED' | 'REPLACED'; linesCreated: number | null; version: number;
  rows: R.Row[]; counts: Record<string, number>;
}

const BIDS = 'bidsetup.bids';
const SCALES = 'bidsetup.scales';
const IMPORTS = 'bidsetup.imports';
/** The bid stand-in's seeds as it ships them; this stand-in lays its own bids beside them. */
const ORIGINAL_SEEDS: readonly BidSeed[] = [...BID_SEEDS];

const storedBids = (store: MockStore) => store.getDoc<Record<string, SetupBid>>(BIDS, () => ({}));
const scales = (store: MockStore) => store.getDoc<ScaleRec[]>(SCALES, () => LIBRARY.map((s) => ({ ...s, codes: s.codes.map((c) => ({ ...c })), fits: { ...s.fits } })));
/** Each demo bid starts with its committed RFP import (demo migration V160), so set-up and the import page say the RFP is in. */
const imports = (store: MockStore) =>
  store.getDoc<ImportRec[]>(IMPORTS, () => BID_SEED_IMPORTS.map((i) => JSON.parse(JSON.stringify(i)) as ImportRec));

/** What set-up knows of a demo bid it has not changed: the service's demo migrations V100, V112 and V121. */
function defaultSetup(seed: BidSeed): SetupBid {
  const first = seed.bid.ref === BID_DEMO.bid.ref;
  return {
    record: seed.bid, oppRef: first ? 'OPP-2027-004' : null, timeZone: first ? 'Europe/London' : null, template: first ? 'WEALTH_PLATFORM_RFP' : null,
    scaleId: 1, bu: 'WEALTH', region: 'UK', oppType: 'NEW_LOGO',
  };
}

function setupOf(store: MockStore, ref: string): SetupBid | null {
  const s = storedBids(store)[ref];
  if (s) return s;
  const seed = ORIGINAL_SEEDS.find((x) => x.bid.ref === ref);
  return seed ? defaultSetup(seed) : null;
}

function saveSetup(store: MockStore, b: SetupBid): void {
  store.setDoc(BIDS, { ...storedBids(store), [b.record.ref]: b });
}

function scaleRecordOf(s: ScaleRec): ScaleRecord {
  return {
    codes: s.codes.map((c) => ({ code: c.code, label: c.label, score: c.score, moneyRule: c.moneyRule as 'NONE', note: c.note })),
    fits: { ...s.fits },
    releases: BID_DEMO.scale.releases,
  };
}

/**
 * Lays the bids this stand-in keeps into the bid stand-in's seed list, in the service's listBids order (due date, then
 * reference): a demo bid it changed replaces the shipped one, a new bid joins. Run before every request either serves.
 */
/** The people directory of the last set-up stand-in built, for naming people in the bid stand-in's views. */
let setupDirectory: () => readonly SetupPerson[] = () => [];

export function syncBidSeeds(store: MockStore): void {
  const stored = storedBids(store);
  const all = scales(store);
  const seeds: BidSeed[] = ORIGINAL_SEEDS.map((seed) => {
    const s = stored[seed.bid.ref];
    if (!s) return seed;
    const sc = all.find((x) => x.id === s.scaleId);
    return { ...seed, bid: s.record, scale: sc ? scaleRecordOf(sc) : seed.scale };
  });
  for (const s of Object.values(stored)) {
    if (ORIGINAL_SEEDS.some((x) => x.bid.ref === s.record.ref)) continue;
    const sc = all.find((x) => x.id === s.scaleId)!;
    seeds.push({
      businessDate: BID_DEMO.businessDate, now: BID_DEMO.now, bid: s.record, scale: scaleRecordOf(sc), lines: [],
      people: BID_DEMO.people, signoffRules: BID_DEMO.signoffRules,
    });
  }
  // The bid stand-in names people from its own seed list. The service names anyone in the directory, so the people a
  // set-up can put on a team are added to that list too (kenji.sato or clara.novak owning a section, for example).
  const known = BID_DEMO.people as PersonRef[];
  for (const p of setupDirectory()) if (!known.some((k) => k.login === p.login)) known.push({ login: p.login, name: p.name });
  seeds.sort((a, b) => (a.bid.dueAt < b.bid.dueAt ? -1 : a.bid.dueAt > b.bid.dueAt ? 1 : a.bid.ref < b.bid.ref ? -1 : a.bid.ref > b.bid.ref ? 1 : 0));
  (BID_SEEDS as BidSeed[]).splice(0, BID_SEEDS.length, ...seeds);
}

/** The bid stand-in's handlers, each laying this stand-in's bids into its seed list first. */
export function withBidSetupSeeds(handlers: readonly MockHandler[]): MockHandler[] {
  return handlers.map((h) => ({ ...h, handle: (req, ctx) => (syncBidSeeds(ctx.store), h.handle(req, ctx)) }));
}

// ------------------------------------------------------------------ small helpers

function text(o: unknown): string | null {
  if (o === null || o === undefined) return null;
  const s = String(o).trim();
  return s === '' ? null : s;
}

function map(...kv: unknown[]): Record<string, unknown> {
  const m: Record<string, unknown> = {};
  for (let i = 0; i < kv.length; i += 2) if (kv[i + 1] !== null && kv[i + 1] !== undefined) m[kv[i] as string] = kv[i + 1];
  return m;
}

const isMap = (o: unknown): o is Record<string, unknown> => !!o && typeof o === 'object' && !Array.isArray(o);
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const iso = (ms: number) => new Date(ms).toISOString().replace('.000Z', 'Z');

type Mode = 'edit' | 'read';
type Access = Record<string, Mode>;

/** FieldPolicyService.resolve with no record relation: a conditional edit is a read. */
function resolve(policy: WcScreenFieldPolicy, resource: string, roles: readonly string[]): Access {
  const out: Access = {};
  for (const f of policy.fields) {
    if ((f.resource ?? 'line') !== resource) continue;
    const rules = (f as { rules?: Record<string, string> }).rules ?? {};
    for (const r of roles) {
      const v = (rules[r] ?? '').trim();
      const mode: Mode | null = v === 'E' ? 'edit' : v.startsWith('E') || v === 'R' ? 'read' : null;
      if (mode && out[f.field] !== 'edit') out[f.field] = mode;
    }
  }
  return out;
}

function visible(full: Record<string, unknown>, access: Access, structural: Set<string>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(full).filter(([k]) => structural.has(k) || k in access));
}

function label(key: string): string {
  return ({
    account: 'the opportunity', dueAt: 'the due date', trackerTemplate: 'the tracker template', scale: 'the response scale',
    sectionOwner: 'section owners', productReviewer: 'the product reviewer', commercialReviewer: 'the commercial reviewer',
    finalApprover: 'the final approver', rfpFile: 'the RFP file', columnMapping: 'the column mapping', mergeOrSplit: 'the imported lines',
    bankCodeForEachOfOurFits: 'the fit mapping', moneyRulePerCode: 'the money rules',
  } as Record<string, string>)[key] ?? key;
}

/** BidGate.requireEdit: the first field (in sorted order) the person may not change. */
function requireEdit(access: Access, keys: Iterable<string>): void {
  for (const k of [...new Set(keys)].sort(cmp)) {
    const a = access[k];
    if (a === 'read') throw new Refusal('FIELD-READ-ONLY', `You can see ${label(k)} but not change it.`, k);
    if (!a) throw new Refusal('FIELD-HIDDEN', `You cannot change ${label(k)}.`, k);
  }
}

/** The controller's If-Match: the record's version, null when absent. */
function ifMatch(req: MockRequest): number | null {
  const raw = req.headers.get('If-Match');
  if (raw === null || raw.trim() === '') return null;
  let v = raw.trim();
  if (v.startsWith('W/')) v = v.slice(2);
  v = v.replace(/"/g, '');
  if (!/^[+-]?\d+$/.test(v)) throw new Refusal('VAL-FMT', 'If-Match must be the record\'s version, for example "3".', 'version');
  return Number(v);
}

// ------------------------------------------------------------------ time zones

function zoneOk(tz: string): boolean {
  if (!tz.includes('/')) return false;
  try {
    const r = new Intl.DateTimeFormat('en-GB', { timeZone: tz }).resolvedOptions().timeZone;
    return !!r && /^[A-Za-z]+(\/[A-Za-z0-9_+\-]+)+$/.test(tz);
  } catch {
    return false;
  }
}

function partsIn(ms: number, tz: string) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: +p['year'], mo: +p['month'], d: +p['day'], h: +p['hour'] % 24, mi: +p['minute'], s: +p['second'] };
}

function offsetAt(ms: number, tz: string): number {
  const p = partsIn(ms, tz);
  return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000;
}

/** A local date and time in the zone, as an instant (ZonedDateTime.of: a gap moves forward, an overlap takes the earlier). */
function toInstant(y: number, mo: number, d: number, h: number, mi: number, tz: string): number {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const o1 = offsetAt(guess - 86_400_000 / 2, tz);
  const o2 = offsetAt(guess + 86_400_000 / 2, tz);
  const candidates = [guess - Math.max(o1, o2), guess - Math.min(o1, o2)];
  for (const t of candidates) {
    const p = partsIn(t, tz);
    if (p.y === y && p.mo === mo && p.d === d && p.h === h && p.mi === mi) return t;
  }
  return guess - Math.min(o1, o2);
}

function validDate(y: number, mo: number, d: number): boolean {
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

// ------------------------------------------------------------------ handlers

export function bidSetupMockHandlersFor(apiBasePath: string, access: BidSetupMockAccess, now: () => Date): MockHandler[] {
  const SETUP = `${apiBasePath}/bid-setup`;
  const BIDS_PATH = `${apiBasePath}/bids`;
  const B = `${BIDS_PATH}/:bidRef`;
  const IMP = `${B}/imports/:importId`;

  const directory = (): SetupPerson[] => [...access.people(), ...SERVICE_ONLY_PEOPLE];
  setupDirectory = directory;
  const nameOf = (login: string | null | undefined): string => directory().find((p) => p.login === login)?.name ?? (login ?? '');
  const personOf = (login: string | null | undefined) => (login ? { login, name: nameOf(login) } : null);

  interface Scoped { bu: string | null; productLine: string | null; region: string | null; oppType: string | null }
  const contains = (g: SetupGrant, r: Scoped) =>
    (!g.bu || g.bu === r.bu) && (!g.productLine || g.productLine === r.productLine) && (!g.region || g.region === r.region);

  interface Me { login: string; name: string; grants: readonly SetupGrant[] }
  const who = (req: MockRequest): Me => {
    const c = access.caller(req);
    if (!c) throw new Refusal('AUTH-REQUIRED', 'Sign in to continue.');
    const p = directory().find((x) => x.login === c.login);
    return { login: c.login, name: p?.name ?? c.login, grants: p?.grants ?? [] };
  };
  const has = (g: SetupGrant, perm: string) => (PERMISSIONS[g.role] ?? []).includes(perm);

  const teamFilter = (grants: readonly SetupGrant[], onTeam: () => boolean): SetupGrant[] => {
    if (grants.some((g) => WHOLE_SCOPE.has(g.role))) {
      const team = !grants.every((g) => WHOLE_SCOPE.has(g.role)) && onTeam();
      return grants.filter((g) => WHOLE_SCOPE.has(g.role) || team);
    }
    return !grants.length || !onTeam() ? [] : [...grants];
  };

  /** AccessService.decide: the refusal code, or null when allowed. */
  const decide = (me: Me, perm: string, rec: Scoped, onTeam: () => boolean): string | null => {
    const withPerm = me.grants.filter((g) => has(g, perm));
    if (!withPerm.length) return 'ACCESS-NO-PERMISSION';
    const inScope = withPerm.filter((g) => contains(g, rec));
    if (!inScope.length) return 'ACCESS-OUT-OF-SCOPE';
    return teamFilter(inScope, onTeam).length ? null : 'ACCESS-NOT-ON-TEAM';
  };
  const require = (me: Me, perm: string, rec: Scoped, onTeam: () => boolean) => {
    const code = decide(me, perm, rec, onTeam);
    if (code) throw new Refusal(code, ACCESS_TEXT[code]);
  };
  const rolesOn = (me: Me, rec: Scoped, onTeam: () => boolean): string[] =>
    [...new Set(teamFilter(me.grants.filter((g) => contains(g, rec)), onTeam).map((g) => g.role))].sort(cmp);
  const requireScreen = (screen: string, roles: readonly string[]) => {
    if (!access.screenAllowed([screen], roles)) throw new Refusal('ACCESS-SCREEN', 'This screen is not part of your role. Ask an administrator if you need it.');
  };
  const fields = (screen: 'DS-BID-01' | 'DS-BID-02' | 'DS-BID-03', resource: string, roles: readonly string[]) => resolve(access.policies[screen], resource, roles);

  // ---------------------------------------------------------------- opportunities and holders

  const allBids = (store: MockStore): SetupBid[] => {
    const stored = storedBids(store);
    const out = ORIGINAL_SEEDS.map((s) => stored[s.bid.ref] ?? defaultSetup(s));
    for (const s of Object.values(stored)) if (!out.some((x) => x.record.ref === s.record.ref)) out.push(s);
    return out;
  };
  const bidRefOf = (store: MockStore, oppRef: string): string | null =>
    allBids(store).filter((b) => b.oppRef === oppRef).map((b) => b.record.ref).sort(cmp)[0] ?? null;
  const oppScope = (o: Opportunity): Scoped => ({ bu: o.bu, productLine: o.productLine, region: o.region, oppType: o.oppType });

  interface Holder { login: string; name: string; role: string }
  const holders = (rec: Scoped, roles: readonly string[]): Holder[] => {
    const out: Holder[] = [];
    for (const p of directory()) for (const g of p.grants) if (roles.includes(g.role) && contains(g, rec)) out.push({ login: p.login, name: p.name, role: g.role });
    return out.sort((a, b) => cmp(a.name, b.name) || cmp(a.login, b.login) || cmp(a.role, b.role));
  };
  const holder = (rec: Scoped, roles: readonly string[], login: string | null) => (login ? holders(rec, roles).find((h) => h.login === login) ?? null : null);
  const candidates = (rec: Scoped, roles: readonly string[]) => {
    const by = new Map<string, { login: string; name: string; roles: Set<string> }>();
    for (const h of holders(rec, roles)) {
      const e = by.get(h.login) ?? { login: h.login, name: h.name, roles: new Set<string>() };
      e.roles.add(h.role);
      by.set(h.login, e);
    }
    return [...by.values()].map((e) => ({ login: e.login, name: e.name, roles: [...e.roles].sort(cmp) })).sort((a, b) => cmp(a.name, b.name));
  };

  const requireCreatePermission = (me: Me) => {
    if (!me.grants.some((g) => has(g, 'BID_CREATE'))) throw new Refusal('ACCESS-NO-PERMISSION', 'Your role does not set up bids.');
  };
  const codesOut = (rows: readonly ScaleCode[]) => rows.map((r) => map('code', r.code, 'label', r.label, 'score', r.score, 'moneyRule', r.moneyRule.toLowerCase(), 'note', r.note));

  // ---------------------------------------------------------------- the gate on an existing bid

  interface Opened { b: SetupBid; roles: string[]; me: Me; rec: Scoped; onTeam: () => boolean }
  const open = (req: MockRequest, store: MockStore, screen: string): Opened => {
    const ref = req.params['bidRef'];
    const b = setupOf(store, ref);
    if (!b) throw new Refusal('NOT-FOUND', `There is no bid ${ref}.`);
    const me = who(req);
    const rec: Scoped = { bu: b.bu, productLine: b.record.productLine, region: b.region, oppType: b.oppType };
    const onTeam = () => b.record.team.includes(me.login);
    require(me, 'BID_READ', rec, onTeam);
    const roles = rolesOn(me, rec, onTeam);
    requireScreen(screen, roles);
    return { b, roles, me, rec, onTeam };
  };
  const requireChange = (store: MockStore, o: Opened, perm: string) => {
    require(o.me, perm, o.rec, o.onTeam);
    // Read as a plain string: the bid stand-in types fewer states than the service holds (LOCKED among them).
    const status: string = bidMeta(store, o.b.record.ref).status;
    // Signed off (DS-BID-11): refused with the same code as the line writes, as the service does.
    if (status === 'SUBMITTED' || status === 'LOCKED') {
      throw new Refusal('BID-LOCKED', `This bid is ${status.toLowerCase()}. The response is locked and its set-up can no longer change.`);
    }
    if (status !== 'OPEN') throw new Refusal('BID-STATE', `This bid is ${status.toLowerCase()}. Its set-up can no longer change.`);
  };
  const allSetupFields = (roles: readonly string[]): Access => ({ ...fields(SCREEN_SETUP, 'bid', roles), ...fields(SCREEN_SETUP, 'sections', roles), ...fields(SCREEN_SETUP, 'signOff', roles) });
  const policyKeys = (keys: string[]): string[] => {
    const out = new Set<string>();
    for (const k of keys) {
      if (k === 'opportunity') out.add('account');
      else if (k === 'dueDate' || k === 'dueTime' || k === 'timeZone') out.add('dueAt');
      else if (k === 'template') out.add('trackerTemplate');
      else if (k === 'scale') out.add('scale');
      else if (k === 'sections') out.add('sectionOwner');
      else if (k === 'productReviewer' || k === 'commercialReviewer' || k === 'finalApprover') out.add(k);
    }
    return [...out];
  };

  // ---------------------------------------------------------------- body rules

  const due = (body: Record<string, unknown>, stored: number | null): number => {
    const d = text(body['dueDate']), t = text(body['dueTime']), tz = text(body['timeZone']);
    if (d === null) throw new Refusal('VAL-REQ', 'Enter the date the response is due.', 'dueDate');
    if (t === null) throw new Refusal('VAL-REQ', 'Enter the time the response is due.', 'dueTime');
    if (tz === null) throw new Refusal('VAL-REQ', "Pick the bank's time zone.", 'timeZone');
    const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
    if (!dm || !validDate(+dm[1], +dm[2], +dm[3])) throw new Refusal('VAL-FMT', 'Enter the due date as a date, for example 26 Feb 2027.', 'dueDate');
    const tm = /^(\d{2}):(\d{2})$/.exec(t);
    if (!tm || +tm[1] > 23 || +tm[2] > 59) throw new Refusal('VAL-FMT', 'Enter the due time as hours and minutes, for example 17:00.', 'dueTime');
    if (!zoneOk(tz)) throw new Refusal('VAL-RANGE', "Pick the bank's time zone from the list.", 'timeZone');
    const at = toInstant(+dm[1], +dm[2], +dm[3], +tm[1], +tm[2], tz);
    // Re-sending the deadline the bid already has is never refused, even once it has passed.
    if (at !== stored && !(at > now().getTime())) throw new Refusal('VAL-RANGE', 'The due date and time have passed. Enter a time still to come.', 'dueDate');
    return at;
  };

  const person = (body: Record<string, unknown>, field: string, rec: Scoped, roles: string[], roleText: string): Holder => {
    const login = text(body[field]);
    if (login === null) {
      const what = field === 'productReviewer' ? 'product reviewer' : field === 'commercialReviewer' ? 'commercial reviewer' : 'final approver';
      throw new Refusal('VAL-REQ', `Pick the ${what}.`, field);
    }
    const h = holder(rec, roles, login);
    if (!h) throw new Refusal('VAL-RANGE', `${login} does not hold ${roleText} for this bid.`, field);
    return h;
  };

  interface SectionIn { code: string; name: string | null; owner: Holder }
  const sectionsIn = (raw: unknown, rec: Scoped, create: boolean): SectionIn[] => {
    if (!Array.isArray(raw) || !raw.length) throw new Refusal('VAL-REQ', 'Add at least one section.', 'sections');
    if (raw.length > MAX_SECTIONS) throw new Refusal('VAL-RANGE', 'A bid can have up to 30 sections.', 'sections');
    const out: SectionIn[] = [];
    const codes = new Set<string>();
    raw.forEach((s, i) => {
      const at = `sections[${i}]`;
      if (!isMap(s)) throw new Refusal('VAL-FMT', 'Each section needs a code, a name and an owner.', at);
      const code = text(s['code']);
      if (code === null) throw new Refusal('VAL-REQ', `Section ${i + 1} needs a code.`, `${at}.code`);
      if (!SECTION_CODE.test(code)) throw new Refusal('VAL-FMT', 'Section codes are up to 20 letters, digits, dots or dashes.', `${at}.code`);
      if (codes.has(code.toUpperCase())) throw new Refusal('VAL-RANGE', `Two sections share the code ${code}.`, `${at}.code`);
      codes.add(code.toUpperCase());
      const name = text(s['name']);
      if (!create && name !== null) throw new Refusal('VAL-UNKNOWN', 'Section names are set when the bid is created. Send the code and the owner.', `${at}.name`);
      if (create && name === null) throw new Refusal('VAL-REQ', `Section ${code} needs a name.`, `${at}.name`);
      if (name !== null && R.storedLength(name) > 300) throw new Refusal('VAL-RANGE', 'Section names can be up to 300 characters.', `${at}.name`);
      const login = text(s['owner']);
      if (login === null) throw new Refusal('VAL-REQ', `Pick who answers section ${code}.`, `${at}.owner`);
      const h = holder(rec, OWNER_ROLES, login);
      if (!h) throw new Refusal('VAL-RANGE', `${login} does not hold a lead role on this product line.`, `${at}.owner`);
      out.push({ code, name, owner: h });
    });
    return out;
  };

  // ---------------------------------------------------------------- views

  const setupView = (store: MockStore, o: Opened): Record<string, unknown> => {
    const b = o.b, r = b.record;
    const meta = bidMeta(store, r.ref);
    const lines = bidLines(store, r.ref);
    const bidFa = fields(SCREEN_SETUP, 'bid', o.roles), secFa = fields(SCREEN_SETUP, 'sections', o.roles), signFa = fields(SCREEN_SETUP, 'signOff', o.roles);
    const tz = b.timeZone ?? 'UTC';
    const due = Date.parse(r.dueAt);
    const p = partsIn(due, tz);
    const tpl = TEMPLATES.find((t) => t.code === b.template);
    const sc = scales(store).find((s) => s.id === b.scaleId)!;
    const m: Record<string, unknown> = map(
      'ref', r.ref, 'title', r.title, 'account', r.account, 'opportunity', b.oppRef, 'stage', r.stage, 'status', meta.status.toLowerCase(),
      'dueAt', iso(due), 'dueDate', `${p.y}-${String(p.mo).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`,
      'dueTime', `${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}`, 'timeZone', tz,
    );
    if (tpl) m['trackerTemplate'] = { code: tpl.code, name: tpl.name };
    m['scale'] = { name: r.scaleName, own: sc.scopeType === 'BID' };
    m['sections'] = r.sections.map((s) =>
      visible(map('code', s.code, 'name', s.name, 'totalLines', s.totalLines, 'importedLines', lines.filter((l) => l.sectionCode === s.code).length,
        'sectionOwner', personOf(s.owner)), secFa, new Set(['code', 'name', 'totalLines', 'importedLines'])));
    m['signOff'] = visible(map('productReviewer', personOf(r.productSigner), 'commercialReviewer', personOf(r.commercialSigner), 'finalApprover', personOf(r.finalApprover)), signFa, new Set());
    m['lineCount'] = lines.length;
    const cur = currentImport(store, r.ref);
    m['importStatus'] = cur ? cur.status.toLowerCase() : 'none';
    m['version'] = meta.version;
    m['access'] = { ...bidFa, ...secFa, ...signFa };
    const view: Access = { ...bidFa };
    if (bidFa['account']) view['opportunity'] = bidFa['account'];
    if (bidFa['dueAt']) {
      view['dueDate'] = bidFa['dueAt'];
      view['dueTime'] = bidFa['dueAt'];
      view['timeZone'] = bidFa['dueAt'];
    }
    return visible(m, view, BID_STRUCTURAL);
  };

  const scaleView = (o: Opened, s: ScaleRec): Record<string, unknown> => {
    const fa = fields(SCREEN_SCALE, 'scale', o.roles);
    const codes = s.codes.map((r) => map('code', r.code, 'label', r.label, 'note', r.note, 'score', fa['scorePerCode'] ? r.score : null,
      'moneyRule', fa['moneyRulePerCode'] ? r.moneyRule.toLowerCase() : null));
    const m = map('bidRef', o.b.record.ref, 'name', s.name, 'own', s.scopeType === 'BID', 'codes', codes, 'access', { ...fa }, 'version', s.version);
    if (fa['bankCodeForEachOfOurFits']) m['fits'] = FITS.map(([f, l]) => map('fit', l, 'code', s.fits[f]));
    // 10 Dec 2026: the bid's blended day rate, as the service shows it.
    if (fa['dayRate']) m['dayRate'] = o.b.record.dayRate ? map('amount', Number(o.b.record.dayRate), 'currency', o.b.record.currency) : null;
    return m;
  };

  // ---------------------------------------------------------------- imports

  const currentImport = (store: MockStore, ref: string): ImportRec | null =>
    imports(store).filter((i) => i.bidRef === ref && i.status !== 'REPLACED').sort((a, b) => b.id - a.id)[0] ?? null;
  const saveImport = (store: MockStore, rec: ImportRec) => store.setDoc(IMPORTS, imports(store).map((i) => (i.id === rec.id ? rec : i)));
  const importFields = (roles: readonly string[]): Access => ({ ...fields(SCREEN_IMPORT, 'import', roles), ...fields(SCREEN_IMPORT, 'lines', roles) });
  const sectionsOf = (b: SetupBid): R.Section[] => b.record.sections.map((s) => ({ code: s.code, name: s.name }));

  const countsOf = (sections: readonly R.Section[], rows: readonly R.Row[], expected: Record<string, number>) =>
    sections.map((s) => {
      const imported = rows.filter((r) => r.sectionCode === s.code).length;
      const exp = s.code in expected ? expected[s.code] : null;
      const status = exp === null ? 'missing' : exp === imported ? 'match' : imported < exp ? 'short' : 'over';
      return map('code', s.code, 'name', s.name, 'imported', imported, 'expected', exp, 'status', status);
    });

  const importView = (o: Opened, i: ImportRec): Record<string, unknown> => {
    const fa = importFields(o.roles);
    const m: Record<string, unknown> = { id: i.id, bidRef: o.b.record.ref, status: i.status.toLowerCase(), version: i.version };
    if (fa['rfpFile']) {
      m['fileName'] = i.fileName;
      m['fileKind'] = i.fileKind.toLowerCase();
      m['fileSize'] = i.fileSize;
      if (i.grid.sheetName !== null) m['sheet'] = i.grid.sheetName;
    }
    const sections = sectionsOf(o.b);
    if (fa['columnMapping']) {
      const g = i.grid;
      const header = i.headerRow ?? R.detectHeader(g);
      const hi = R.headerIndex(g, header);
      const cols: Record<string, unknown>[] = [];
      for (let col = 0; col < gridWidth(g); col++) {
        let sample = '';
        for (let r = hi + 1; r < g.rows.length && !sample; r++) sample = R.cell(g.rows[r], col);
        cols.push(map('index', col, 'letter', R.letter(col), 'header', hi < 0 ? '' : R.cell(g.rows[hi], col), 'sample', sample));
      }
      m['headerRow'] = header;
      m['columns'] = cols;
      const mp: R.Mapping = i.colRequirement === null ? R.suggest(g, header)
        : { headerRow: header, reference: i.colRef, section: i.colSection, requirement: i.colRequirement, priority: i.colPriority };
      m['mapping'] = map('reference', mp.reference, 'section', mp.section, 'requirement', mp.requirement, 'priority', mp.priority);
      m['mappingSuggested'] = i.colRequirement === null;
      const preview: Record<string, unknown>[] = [];
      for (let r = hi + 1; r < g.rows.length && preview.length < PREVIEW_ROWS; r++) preview.push({ rowNo: g.rows[r].rowNo, cells: [...g.rows[r].cells] });
      m['preview'] = preview;
    }
    if (fa['lineCountBySection'] && i.status !== 'UPLOADED') {
      const rows = i.rows;
      const problems = R.problems(rows);
      let blockers = 0, warnings = 0;
      let prev: R.Row | null = null;
      const rv: Record<string, unknown>[] = [];
      for (const r of rows) {
        const p = problems.get(r.key) ?? [];
        if (p.some((x) => R.BLOCKING.includes(x))) blockers++;
        else if (p.length) warnings++;
        const s = R.suggestion(r, prev);
        const rm = map('id', r.key, 'sourceRows', r.sourceRows, 'ref', r.ref, 'section', r.sectionText, 'sectionCode', r.sectionCode,
          'priority', r.priority, 'requirement', r.requirement, 'origin', r.origin.toLowerCase(), 'problems', p);
        if (s) rm['suggestion'] = map('kind', s.kind, 'at', s.at, 'ref', s.ref, 'with', s.with);
        rv.push(rm);
        prev = r;
      }
      m['rows'] = rv;
      m['counts'] = countsOf(sections, rows, i.counts);
      m['unmatched'] = rows.filter((r) => r.sectionCode === null).length;
      m['blockers'] = blockers;
      m['warnings'] = warnings;
    }
    if (i.linesCreated !== null) m['linesCreated'] = i.linesCreated;
    m['access'] = { ...fa };
    return m;
  };

  const requireNoLines = (store: MockStore, b: SetupBid) => {
    if (bidLines(store, b.record.ref).length > 0) throw new Refusal('IMPORT-STATE', 'This bid already has its requirement lines. Change them in the workbench.');
  };

  interface Step { o: Opened; imp: ImportRec; version: number }
  const step = (req: MockRequest, store: MockStore, states: readonly string[], keys: string[], perm: string): Step => {
    const version = ifMatch(req);
    const o = open(req, store, SCREEN_IMPORT);
    requireChange(store, o, perm);
    requireEdit(importFields(o.roles), keys);
    const id = Number(req.params['importId']);
    const imp = imports(store).find((i) => i.id === id && i.bidRef === o.b.record.ref);
    if (!imp) throw new Refusal('NOT-FOUND', `Bid ${o.b.record.ref} has no import ${req.params['importId']}.`);
    if (!states.includes(imp.status)) {
      throw new Refusal('IMPORT-STATE', imp.status === 'COMMITTED' ? 'The lines from this file have been created. Change them in the workbench.'
        : imp.status === 'REPLACED' ? 'A newer file was uploaded for this bid. Work on that one.' : 'Map the columns first.');
    }
    if (version === null) throw new Refusal('VAL-REQ', "Send the import's version as If-Match.", 'version');
    if (version !== imp.version) throw new Refusal('VERSION-STALE', STALE_IMPORT, 'version');
    return { o, imp, version };
  };

  const intOrNull = (o: unknown, field: string): number | null => {
    if (o === null || o === undefined) return null;
    if (typeof o === 'number' && Number.isFinite(o) && Math.floor(o) === o) {
      if (o < 0) throw new Refusal('VAL-RANGE', 'Column numbers start at 0.', field);
      return o;
    }
    throw new Refusal('VAL-FMT', 'Columns are picked by their number, starting at 0.', field);
  };

  const guard = (req: MockRequest, store: MockStore, fn: () => MockResponse | Promise<MockResponse>): MockResponse | Promise<MockResponse> => {
    const fail = (e: unknown): MockResponse => {
      if (e instanceof Refusal) return problemOf(req, e);
      if (e instanceof SheetError) return problemOf(req, new Refusal(e.code, e.message, 'file'));
      throw e;
    };
    try {
      syncBidSeeds(store);
      const r = fn();
      // A file read can hand back a native promise that is not the page's (patched) Promise, so test for a thenable
      // and return the page's Promise, which the mock engine recognises.
      return r && typeof (r as { then?: unknown }).then === 'function' ? Promise.resolve(r).catch(fail) : (r as MockResponse);
    } catch (e) {
      return fail(e);
    }
  };

  const bodyOf = (req: MockRequest): Record<string, unknown> => (isMap(req.body) ? (req.body as Record<string, unknown>) : {});

  // ---------------------------------------------------------------- operations

  const options = (req: MockRequest, store: MockStore) => {
    const me = who(req);
    requireCreatePermission(me);
    const opps = [...OPPORTUNITIES].sort((a, b) => cmp(a.account, b.account) || cmp(a.ref, b.ref))
      .filter((o) => decide(me, 'BID_CREATE', oppScope(o), () => true) === null)
      .map((o) => map('ref', o.ref, 'account', o.account, 'title', o.title, 'stage', o.stage, 'productLine', o.productLine, 'region', o.region,
        'timeZone', o.timeZone, 'bidRef', bidRefOf(store, o.ref)));
    const templates = TEMPLATES.map((t) => map('code', t.code, 'name', t.name, 'description', t.description, 'productLine', t.productLine,
      'sections', t.sections.map((s) => ({ ...s }))));
    const lib = scales(store).filter((s) => s.scopeType !== 'BID').sort((a, b) => cmp(a.name, b.name) || cmp(a.code, b.code))
      .map((s) => map('code', s.code, 'name', s.name, 'codes', codesOut(s.codes)));
    return new MockResponse(200, { opportunities: opps, templates, scales: lib });
  };

  const openableOpportunity = (me: Me, oppRef: string): Opportunity => {
    requireCreatePermission(me);
    const o = OPPORTUNITIES.find((x) => x.ref === oppRef);
    if (!o) throw new Refusal('NOT-FOUND', `There is no open opportunity ${oppRef}.`);
    require(me, 'BID_CREATE', oppScope(o), () => true);
    requireScreen(SCREEN_SETUP, rolesOn(me, oppScope(o), () => true));
    return o;
  };

  const people = (req: MockRequest) => {
    const o = openableOpportunity(who(req), req.params['oppRef']);
    const rec = oppScope(o);
    return new MockResponse(200, {
      sectionOwners: candidates(rec, OWNER_ROLES), productReviewers: candidates(rec, ['PRV']),
      commercialReviewers: candidates(rec, ['COM']), finalApprovers: candidates(rec, ['FAP']),
    });
  };

  const create = (req: MockRequest, store: MockStore) => {
    const me = who(req);
    const body = bodyOf(req);
    requireCreatePermission(me);
    const oppRef = text(body['opportunity']);
    if (oppRef === null) throw new Refusal('VAL-REQ', 'Pick the opportunity this bid answers.', 'opportunity');
    const opp = OPPORTUNITIES.find((x) => x.ref === oppRef);
    if (!opp) throw new Refusal('VAL-UNKNOWN', `There is no open opportunity ${oppRef}.`, 'opportunity');
    const rec = oppScope(opp);
    require(me, 'BID_CREATE', rec, () => true);
    const roles = rolesOn(me, rec, () => true);
    requireScreen(SCREEN_SETUP, roles);
    requireEdit(allSetupFields(roles), policyKeys(Object.keys(body)));
    const existing = bidRefOf(store, oppRef);
    if (existing) throw new Refusal('BID-EXISTS', `${opp.account} already has bid ${existing} for this opportunity. Open it instead.`, 'opportunity');

    const dueAt = due(body, null);
    const tz = text(body['timeZone'])!;
    const tplCode = text(body['template']);
    if (tplCode === null) throw new Refusal('VAL-REQ', 'Pick the tracker template.', 'template');
    const scaleCode = text(body['scale']);
    if (scaleCode === null) throw new Refusal('VAL-REQ', "Pick the bank's response scale.", 'scale');
    const sections = sectionsIn(body['sections'], rec, true);
    const prv = person(body, 'productReviewer', rec, ['PRV'], 'the product reviewer role');
    const com = person(body, 'commercialReviewer', rec, ['COM'], 'the commercial role');
    const fap = person(body, 'finalApprover', rec, ['FAP'], 'the final approver role');
    const tpl = TEMPLATES.find((t) => t.code === tplCode);
    if (!tpl) throw new Refusal('VAL-UNKNOWN', `There is no tracker template ${tplCode}.`, 'template');
    const all = scales(store);
    const lib = all.filter((s) => s.scopeType !== 'BID').find((s) => s.code === scaleCode);
    if (!lib) throw new Refusal('VAL-UNKNOWN', `There is no response scale ${scaleCode} in the library.`, 'scale');

    const prefix = `BID-${partsIn(dueAt, tz).y}-`;
    let max = 0;
    for (const b of allBids(store)) {
      if (!b.record.ref.startsWith(prefix)) continue;
      const n = b.record.ref.slice(prefix.length);
      if (/^[+-]?\d+$/.test(n)) max = Math.max(max, Number(n));
    }
    const ref = `${prefix}${String(max + 1).padStart(3, '0')}`;
    const copy: ScaleRec = { ...lib, id: Math.max(...all.map((s) => s.id)) + 1, code: `BID:${ref}`, scopeType: 'BID', version: 1, codes: lib.codes.map((c) => ({ ...c })), fits: { ...lib.fits } };
    store.setDoc(SCALES, [...all, copy]);
    const team: string[] = [];
    const join = (login: string) => {
      if (!team.includes(login)) team.push(login);
    };
    join(me.login);
    sections.forEach((s) => join(s.owner.login));
    [prv, com, fap].forEach((h) => join(h.login));
    const record: BidRecord = {
      ref, title: opp.title, account: opp.account, stage: opp.stage, productLine: opp.productLine, release: opp.release as string, status: 'OPEN',
      dueAt: iso(dueAt), scaleName: lib.name, totalLines: 0, dayRate: null as unknown as string, currency: null as unknown as string,
      bidManager: me.login, commercialSigner: com.login, productSigner: prv.login, finalApprover: fap.login, team,
      sections: sections.map((s) => ({ code: s.code, name: s.name!, totalLines: null as unknown as number, owner: s.owner.login })), version: 1,
    };
    saveSetup(store, { record, oppRef, timeZone: tz, template: tpl.code, scaleId: copy.id, bu: opp.bu, region: opp.region, oppType: opp.oppType });
    setBidMeta(store, ref, { status: 'OPEN', version: 1 });
    syncBidSeeds(store);
    const o = open({ ...req, params: { bidRef: ref } }, store, SCREEN_SETUP);
    const view = setupView(store, o);
    return withEtag(view, 201, { Location: `${apiBasePath}/bids/${ref}/setup` });
  };

  const updateSetup = (req: MockRequest, store: MockStore) => {
    const ifm = ifMatch(req);
    const o = open(req, store, SCREEN_SETUP);
    const body = bodyOf(req);
    requireChange(store, o, 'BID_ASSIGN');
    const allowed = new Set(['dueDate', 'dueTime', 'timeZone', 'sections', 'productReviewer', 'commercialReviewer', 'finalApprover', 'version']);
    const unknown = Object.keys(body).filter((k) => !allowed.has(k)).sort(cmp);
    if (unknown.length) throw new Refusal('VAL-UNKNOWN', `${unknown[0]} cannot be changed here.`, unknown[0]);
    requireEdit(allSetupFields(o.roles), policyKeys(Object.keys(body)));
    const v = ifm !== null ? ifm : typeof body['version'] === 'number' ? Math.trunc(body['version'] as number) : -1;
    if (v < 0) throw new Refusal('VAL-REQ', "Send the bid's version as If-Match.", 'version');
    const meta = bidMeta(store, o.b.record.ref);
    if (v !== meta.version) throw new Refusal('VERSION-STALE', STALE_BID, 'version');
    const r = o.b.record;
    const dueChange = 'dueDate' in body || 'dueTime' in body || 'timeZone' in body;
    const dueAt = dueChange ? due(body, Date.parse(r.dueAt)) : Date.parse(r.dueAt);
    const tz = dueChange ? text(body['timeZone']) : o.b.timeZone;
    const prv = 'productReviewer' in body ? person(body, 'productReviewer', o.rec, ['PRV'], 'the product reviewer role') : null;
    const com = 'commercialReviewer' in body ? person(body, 'commercialReviewer', o.rec, ['COM'], 'the commercial role') : null;
    const fap = 'finalApprover' in body ? person(body, 'finalApprover', o.rec, ['FAP'], 'the final approver role') : null;
    const sections = 'sections' in body ? sectionsIn(body['sections'], o.rec, false) : [];
    sections.forEach((s, i) => {
      if (!r.sections.some((x) => x.code === s.code)) throw new Refusal('VAL-UNKNOWN', `This bid has no section ${s.code}.`, `sections[${i}].code`);
    });

    const team = [...r.team];
    const join = (login: string) => {
      if (!team.includes(login)) team.push(login);
    };
    let lines: Line[] = bidLines(store, r.ref);
    let linesChanged = false;
    const newSections = r.sections.map((x) => ({ ...x }));
    for (const s of sections) {
      const was = newSections.find((x) => x.code === s.code)!;
      if (was.owner && was.owner === s.owner.login) continue;
      const previous = was.owner;
      was.owner = s.owner.login;
      join(s.owner.login);
      if (previous) {
        lines = lines.map((l) => {
          if (l.sectionCode !== s.code || l.owner !== previous || !['DRAFTED', 'IN_EDIT', 'RETURNED'].includes(l.status)) return l;
          linesChanged = true;
          return { ...l, owner: s.owner.login, version: l.version + 1 };
        });
      }
    }
    if (prv) join(prv.login);
    if (com) join(com.login);
    if (fap) join(fap.login);
    const record: BidRecord = {
      ...r, dueAt: iso(dueAt), productSigner: prv ? prv.login : r.productSigner, commercialSigner: com ? com.login : r.commercialSigner,
      finalApprover: fap ? fap.login : r.finalApprover, team, sections: newSections,
    };
    saveSetup(store, { ...o.b, record, timeZone: tz });
    setBidMeta(store, r.ref, { ...meta, version: meta.version + 1 });
    if (linesChanged) saveBidLines(store, r.ref, lines);
    syncBidSeeds(store);
    return withEtag(setupView(store, open(req, store, SCREEN_SETUP)));
  };

  const getScaleMapping = (req: MockRequest, store: MockStore) => {
    const o = open(req, store, SCREEN_SCALE);
    return withEtag(scaleView(o, scales(store).find((s) => s.id === o.b.scaleId)!));
  };

  const updateScaleMapping = (req: MockRequest, store: MockStore) => {
    const ifm = ifMatch(req);
    const o = open(req, store, SCREEN_SCALE);
    const body = bodyOf(req);
    requireChange(store, o, 'BID_READ');
    const unknown = Object.keys(body).filter((k) => !['fits', 'moneyRules', 'dayRate', 'version'].includes(k)).sort(cmp);
    if (unknown.length) throw new Refusal('VAL-UNKNOWN', `${unknown[0]} cannot be changed here.`, unknown[0]);
    const keys: string[] = [];
    if ('fits' in body) keys.push('bankCodeForEachOfOurFits');
    if ('moneyRules' in body) keys.push('moneyRulePerCode');
    if ('dayRate' in body) keys.push('dayRate');
    if (!keys.length) throw new Refusal('VAL-REQ', 'Send the fit mapping, the money rules or the day rate to change.', 'fits');
    requireEdit(fields(SCREEN_SCALE, 'scale', o.roles), keys);
    let all = scales(store);
    let s = all.find((x) => x.id === o.b.scaleId)!;
    const v = ifm !== null ? ifm : typeof body['version'] === 'number' ? Math.trunc(body['version'] as number) : -1;
    if (v < 0) throw new Refusal('VAL-REQ', "Send the scale's version as If-Match.", 'version');
    if (v !== s.version) throw new Refusal('VERSION-STALE', STALE_SCALE, 'version');
    const codes = s.codes.map((c) => c.code);
    const fitsIn: Record<string, string> = {};
    if ('fits' in body) {
      const fm = body['fits'];
      if (!isMap(fm)) throw new Refusal('VAL-FMT', "Send the fits as our fit to the bank's code.", 'fits');
      for (const [f, l] of FITS) {
        const code = text(fm[l]);
        if (code === null) throw new Refusal('VAL-REQ', `Pick the bank's code for ${l}.`, `fits.${l}`);
        if (!codes.includes(code)) throw new Refusal('VAL-RANGE', `${code} is not one of this scale's codes.`, `fits.${l}`);
        fitsIn[f] = code;
      }
      for (const k of Object.keys(fm)) if (!FITS.some(([, l]) => l === k)) throw new Refusal('VAL-UNKNOWN', `${k} is not one of our fits.`, 'fits');
    }
    const rulesIn: Record<string, string> = {};
    if ('moneyRules' in body) {
      const rm = body['moneyRules'];
      if (!isMap(rm) || !Object.keys(rm).length) throw new Refusal('VAL-FMT', 'Send the money rules as the bank\'s code to a rule.', 'moneyRules');
      for (const [code, val] of Object.entries(rm)) {
        if (!codes.includes(code)) throw new Refusal('VAL-UNKNOWN', `${code} is not one of this scale's codes.`, `moneyRules.${code}`);
        const rule = MONEY_RULES[String(val).toLowerCase()];
        if (!rule) throw new Refusal('VAL-RANGE', 'A money rule is priced, dated, free or none.', `moneyRules.${code}`);
        rulesIn[code] = rule;
      }
    }
    let rateIn: { amount: number; currency: string } | null = null;
    if ('dayRate' in body) {
      const dm = body['dayRate'];
      if (!isMap(dm)) throw new Refusal('VAL-FMT', 'Send the day rate as an amount and a currency.', 'dayRate');
      const raw = dm['amount'];
      if (raw === null || raw === undefined || String(raw).trim() === '') throw new Refusal('VAL-REQ', 'Enter the day rate.', 'dayRate.amount');
      const amount = Number(raw);
      if (!Number.isFinite(amount)) throw new Refusal('VAL-FMT', 'Enter the day rate as a number.', 'dayRate.amount');
      if (amount <= 0 || amount >= 1_000_000 || Math.round(amount * 100) !== amount * 100) {
        throw new Refusal('VAL-RANGE', 'A day rate is more than 0 and under 1,000,000, with at most two decimals.', 'dayRate.amount');
      }
      const currency = (text(dm['currency']) ?? '').toUpperCase();
      if (!/^[A-Z]{3}$/.test(currency)) throw new Refusal('VAL-FMT', 'Give the currency as its three-letter code, such as USD.', 'dayRate.currency');
      rateIn = { amount, currency };
    }
    let b = o.b;
    if (rateIn) {
      b = { ...b, record: { ...b.record, dayRate: String(rateIn.amount), currency: rateIn.currency } };
      saveSetup(store, b);
    }
    const scaleChanges = Object.keys(fitsIn).length > 0 || Object.keys(rulesIn).length > 0;
    if (!scaleChanges && s.scopeType !== 'BID') {
      // a day rate alone never copies the library scale
      syncBidSeeds(store);
      return withEtag(scaleView(open(req, store, SCREEN_SCALE), s));
    }
    if (s.scopeType !== 'BID') {
      const copy: ScaleRec = { ...s, id: Math.max(...all.map((x) => x.id)) + 1, code: `BID:${b.record.ref}`, scopeType: 'BID', version: 1, codes: s.codes.map((c) => ({ ...c })), fits: { ...s.fits } };
      all = [...all, copy];
      b = { ...b, scaleId: copy.id };
      saveSetup(store, b);
      s = copy;
    }
    const next: ScaleRec = {
      ...s, version: s.version + 1, fits: { ...s.fits, ...fitsIn },
      codes: s.codes.map((c) => (rulesIn[c.code] ? { ...c, moneyRule: rulesIn[c.code] } : c)),
    };
    store.setDoc(SCALES, all.map((x) => (x.id === next.id ? next : x)));
    syncBidSeeds(store);
    return withEtag(scaleView(open(req, store, SCREEN_SCALE), next));
  };

  const upload = (req: MockRequest, store: MockStore): MockResponse | Promise<MockResponse> => {
    // The service refuses these two before the request reaches it, so before any access check: a body that is not a
    // form (the upload accepts multipart/form-data only), and a file over the 10 MB upload limit.
    const body = req.body;
    if (typeof FormData === 'undefined' || !(body instanceof FormData)) {
      throw new Refusal('MEDIA-TYPE', 'Upload the RFP as multipart/form-data with the field "file".', 'file');
    }
    const file = body.get('file');
    const blob = file instanceof Blob ? file : null;
    if (blob && blob.size > MAX_BYTES) throw new Refusal('IMPORT-TOO-LARGE', 'RFP files can be up to 10 MB.', 'file');
    const o = open(req, store, SCREEN_IMPORT);
    requireChange(store, o, 'BID_CREATE');
    requireEdit(importFields(o.roles), ['rfpFile']);
    const finish = (bytes: Uint8Array | null, fileName: string | null): MockResponse | Promise<MockResponse> => {
      if (!bytes || bytes.length === 0) throw new Refusal('VAL-REQ', 'Attach the RFP spreadsheet as the form field "file".', 'file');
      if (bytes.length > MAX_BYTES) throw new Refusal('IMPORT-TOO-LARGE', 'RFP files can be up to 10 MB.', 'file');
      requireNoLines(store, o.b);
      let name = fileName === null || fileName.trim() === '' ? 'rfp' : fileName.trim();
      if (name.length > 260) name = name.slice(name.length - 260);
      const kind = kindOf(name, bytes);
      return readSheet(kind, bytes).then((g) => {
        const list = imports(store).map((i) => (i.bidRef === o.b.record.ref && (i.status === 'UPLOADED' || i.status === 'MAPPED') ? { ...i, status: 'REPLACED' as const, version: i.version + 1 } : i));
        const id = (store.getDoc<number>('bidsetup.importSeq', () => BID_SEED_IMPORTS.length)) + 1;
        store.setDoc('bidsetup.importSeq', id);
        const rec: ImportRec = {
          id, bidRef: o.b.record.ref, fileName: name, fileKind: kind, fileSize: bytes.length, grid: g, headerRow: R.detectHeader(g),
          colRef: null, colSection: null, colRequirement: null, colPriority: null, status: 'UPLOADED', linesCreated: null, version: 1, rows: [], counts: {},
        };
        store.setDoc(IMPORTS, [...list, rec]);
        return withEtag(importView(o, rec), 201);
      });
    };
    if (!blob) return finish(null, null);
    return blob.arrayBuffer().then((buf) => finish(new Uint8Array(buf), (blob as File).name ?? null));
  };

  const current = (req: MockRequest, store: MockStore) => {
    const o = open(req, store, SCREEN_IMPORT);
    const i = currentImport(store, o.b.record.ref);
    if (!i) throw new Refusal('NOT-FOUND', 'No RFP file has been uploaded for this bid yet.');
    return withEtag(importView(o, i));
  };

  const after = (store: MockStore, s: Step, changes: Partial<ImportRec>) => {
    const rec: ImportRec = { ...s.imp, ...changes, version: s.imp.version + 1 };
    saveImport(store, rec);
    return withEtag(importView(s.o, rec));
  };

  const mapColumns = (req: MockRequest, store: MockStore) => {
    const s = step(req, store, ['UPLOADED', 'MAPPED'], ['columnMapping'], 'BID_CREATE');
    const body = bodyOf(req);
    const g = s.imp.grid;
    const header = intOrNull(body['headerRow'], 'headerRow');
    const headerRow = header !== null ? header : s.imp.headerRow !== null ? s.imp.headerRow : R.detectHeader(g);
    if (R.headerIndex(g, headerRow) < 0) throw new Refusal('VAL-RANGE', `Row ${headerRow} is empty or not in the file.`, 'headerRow');
    const ref = intOrNull(body['reference'], 'reference');
    const section = intOrNull(body['section'], 'section');
    const reqCol = intOrNull(body['requirement'], 'requirement');
    const pri = intOrNull(body['priority'], 'priority');
    if (ref === null) throw new Refusal('VAL-REQ', "Pick the column that holds the bank's reference.", 'reference');
    if (reqCol === null) throw new Refusal('VAL-REQ', 'Pick the column that holds the requirement.', 'requirement');
    const used = new Set<number>();
    for (const [k, col] of [['reference', ref], ['section', section ?? -1], ['requirement', reqCol], ['priority', pri ?? -1]] as [string, number][]) {
      if (col === -1) continue;
      if (col < 0 || col >= gridWidth(g)) throw new Refusal('VAL-RANGE', `Column ${col + 1} is not in the file.`, k);
      if (used.has(col)) throw new Refusal('VAL-RANGE', `Column ${R.letter(col)} is picked twice.`, k);
      used.add(col);
    }
    const rows = R.build(g, { headerRow, reference: ref, section, requirement: reqCol, priority: pri }, sectionsOf(s.o.b));
    return after(store, s, { rows, headerRow, colRef: ref, colSection: section, colRequirement: reqCol, colPriority: pri, status: 'MAPPED' });
  };

  const setCounts = (req: MockRequest, store: MockStore) => {
    const s = step(req, store, ['MAPPED'], ['rfpFile'], 'BID_CREATE');
    const raw = bodyOf(req)['counts'];
    if (!isMap(raw)) throw new Refusal('VAL-REQ', "Send the RFP's own line count per section.", 'counts');
    const codes = sectionsOf(s.o.b).map((x) => x.code);
    const counts: Record<string, number> = {};
    for (const [code, val] of Object.entries(raw)) {
      if (!codes.includes(code)) throw new Refusal('VAL-UNKNOWN', `This bid has no section ${code}.`, `counts.${code}`);
      if (val === null || val === undefined) continue;
      if (typeof val !== 'number' || Math.floor(val) !== val || val < 0 || val > MAX_ROWS) {
        throw new Refusal('VAL-RANGE', `Enter a whole number from 0 to 5,000 for section ${code}.`, `counts.${code}`);
      }
      counts[code] = val;
    }
    return after(store, s, { counts });
  };

  const merge = (req: MockRequest, store: MockStore) => {
    const s = step(req, store, ['MAPPED'], ['mergeOrSplit'], 'BID_CREATE');
    const ids = bodyOf(req)['rows'];
    if (!Array.isArray(ids) || ids.length < 2) throw new Refusal('VAL-REQ', 'Pick two or more lines to join.', 'rows');
    const rows = s.imp.rows;
    const at: number[] = [];
    for (const id of ids) {
      if (typeof id !== 'number') throw new Refusal('VAL-FMT', 'Lines are picked by their id.', 'rows');
      const idx = rows.findIndex((r) => r.key === Math.trunc(id));
      if (idx < 0) throw new Refusal('VAL-UNKNOWN', `There is no line ${id} in this import.`, 'rows');
      if (at.includes(idx)) throw new Refusal('VAL-RANGE', 'A line is picked twice.', 'rows');
      at.push(idx);
    }
    at.sort((a, b) => a - b);
    for (let k = 1; k < at.length; k++) if (at[k] !== at[k - 1] + 1) throw new Refusal('VAL-RANGE', 'Only lines next to each other can be joined.', 'rows');
    const parts = at.map((i) => rows[i]);
    const anchor = parts.find((r) => r.ref !== null) ?? parts[0];
    const src = parts.map((r) => r.sourceRows).join(',');
    if (src.length > 4000) throw new Refusal('VAL-RANGE', 'That joins too many lines into one. Join fewer at a time.', 'rows');
    const joined = parts.map((r) => r.requirement).filter((t): t is string => t !== null && t.trim() !== '').map((t) => t.trim()).join(' ');
    const merged: R.Row = {
      key: parts[0].key, sort: 0, sourceRows: src, ref: anchor.ref, sectionText: anchor.sectionText,
      sectionCode: anchor.sectionCode, priority: parts.find((r) => r.priority !== null)?.priority ?? null, requirement: joined || null, origin: 'MERGED',
    };
    const out: R.Row[] = [];
    rows.forEach((r, k) => {
      if (k === at[0]) out.push(merged);
      else if (!at.includes(k)) out.push(r);
    });
    return after(store, s, { rows: R.renumber(out) });
  };

  const split = (req: MockRequest, store: MockStore) => {
    const s = step(req, store, ['MAPPED'], ['mergeOrSplit'], 'BID_CREATE');
    const rows = s.imp.rows;
    const rowId = Number(req.params['rowId']);
    const idx = rows.findIndex((r) => r.key === rowId);
    if (idx < 0) throw new Refusal('NOT-FOUND', `There is no line ${req.params['rowId']} in this import.`);
    const raw = bodyOf(req)['parts'];
    // 10 Dec 2026: one part changes the line's reference only (same as RfpImportService.split).
    if (!Array.isArray(raw) || raw.length < 1) throw new Refusal('VAL-REQ', 'Give the line at least one part.', 'parts');
    if (raw.length > MAX_PARTS) throw new Refusal('VAL-RANGE', 'A line can be split into up to 10 parts.', 'parts');
    const r = rows[idx];
    const refs: (string | null)[] = [], texts: string[] = [];
    raw.forEach((p, k) => {
      if (!isMap(p)) throw new Refusal('VAL-FMT', 'Each part needs its text.', `parts[${k}]`);
      const t = text(p['text']);
      if (t === null) throw new Refusal('VAL-REQ', `Part ${k + 1} has no text.`, `parts[${k}].text`);
      let ref = text(p['ref']);
      if (k === 0 && ref === null) ref = r.ref;
      refs.push(ref);
      texts.push(t);
    });
    if (!R.keepsText(r.requirement, refs, texts)) {
      throw new Refusal('VAL-RANGE', 'The parts must hold the line\'s text as the bank wrote it, in order, with nothing added or left out.', 'parts');
    }
    const sections = sectionsOf(s.o.b);
    let next = rows.reduce((m, x) => Math.max(m, x.key), 0) + 1;
    const out: R.Row[] = [];
    rows.forEach((x, k) => {
      if (k !== idx) {
        out.push(x);
        return;
      }
      texts.forEach((t, p) => {
        const key = p === 0 ? r.key : next++;
        const code = r.sectionText !== null ? r.sectionCode : R.resolveSection(null, refs[p], sections);
        out.push({ key, sort: 0, sourceRows: r.sourceRows, ref: refs[p], sectionText: r.sectionText, sectionCode: code, priority: r.priority, requirement: t, origin: 'SPLIT' });
      });
    });
    return after(store, s, { rows: R.renumber(out) });
  };

  const commit = (req: MockRequest, store: MockStore) => {
    const s = step(req, store, ['MAPPED'], ['rfpFile'], 'BID_CREATE');
    const b = s.o.b;
    requireNoLines(store, b);
    const rows = s.imp.rows;
    if (!rows.length) throw new Refusal('IMPORT-ROWS-UNFIXED', 'There are no lines to create. Check the column mapping.');
    const problems = R.problems(rows);
    const unfixed = [...problems.values()].filter((p) => p.some((x) => R.BLOCKING.includes(x))).length;
    if (unfixed > 0) {
      throw new Refusal('IMPORT-ROWS-UNFIXED', unfixed === 1 ? '1 line still needs fixing before the lines can be created.'
        : `${unfixed} lines still need fixing before the lines can be created.`);
    }
    const sections = sectionsOf(b);
    const counts = countsOf(sections, rows, s.imp.counts);
    const off = counts.filter((m) => m['status'] !== 'match').map((m) => m['code'] as string);
    const accepted = bodyOf(req)['acceptCountDifferences'] === true;
    if (off.length && !accepted) {
      throw new Refusal('IMPORT-COUNTS', `The counts do not match the RFP for section${off.length === 1 ? ' ' : 's '}${off.join(', ')}. Fix the lines, or confirm the difference to create them anyway.`, 'acceptCountDifferences');
    }
    const owners = Object.fromEntries(b.record.sections.map((x) => [x.code, x.owner]));
    const since = iso(now().getTime());
    // Each new line is matched to the approved answer library, so it arrives with a band (library-match.ts).
    const pool = matchPool(store, b.bu, b.record.productLine, b.region);
    const lines: Line[] = rows.map((r) => {
      const m = matchLine(r.requirement!, pool, b.record.release, BID_DEMO.businessDate);
      return {
      ref: r.ref!, sectionCode: r.sectionCode!, priority: r.priority, requirement: r.requirement!, answer: m?.answer ?? null, fit: m?.fit ?? null,
      band: m?.band ?? 'NONE', origin: m ? 'LIBRARY' : 'NONE',
      status: 'DRAFTED' as const, owner: owners[r.sectionCode!] ?? null, waitingFor: null, sinceDays: 0, since, source: m?.source ?? null, approvedText: null, changedWhy: null,
      nameFound: null, costDays: null, costNote: null, partnerCost: null, partnerCostPer: null, partnerCostNote: null, promiseRelease: null, promiseDate: null,
      claim: null, returnNote: null, returnNoteBy: null, approvedBy: null, approvedAt: null, approvedOnLabel: null, downgradeFrom: null, downgradeReason: null,
      flags: [], signedKinds: [], version: 1, contentBy: null,
      };
    });
    saveBidLines(store, b.record.ref, lines);
    let total = 0;
    const newSections = b.record.sections.map((x) => {
      const c = counts.find((m) => m['code'] === x.code)!;
      const n = x.code in s.imp.counts ? s.imp.counts[x.code] : (c['imported'] as number);
      total += n;
      return { ...x, totalLines: n };
    });
    saveSetup(store, { ...b, record: { ...b.record, sections: newSections, totalLines: total } });
    const meta = bidMeta(store, b.record.ref);
    setBidMeta(store, b.record.ref, { ...meta, version: meta.version + 1 });
    syncBidSeeds(store);
    return after(store, s, { status: 'COMMITTED', linesCreated: rows.length });
  };

  return [
    { method: 'GET', path: `${SETUP}/options`, operationId: 'getBidSetupOptions', handle: (req, ctx) => guard(req, ctx.store, () => options(req, ctx.store)) },
    { method: 'GET', path: `${SETUP}/opportunities/:oppRef/people`, operationId: 'getOpportunityPeople', handle: (req, ctx) => guard(req, ctx.store, () => people(req)) },
    { method: 'POST', path: BIDS_PATH, operationId: 'createBid', handle: (req, ctx) => guard(req, ctx.store, () => create(req, ctx.store)) },
    { method: 'GET', path: `${B}/setup`, operationId: 'getBidSetup', handle: (req, ctx) => guard(req, ctx.store, () => withEtag(setupView(ctx.store, open(req, ctx.store, SCREEN_SETUP)))) },
    { method: 'PUT', path: `${B}/setup`, operationId: 'updateBidSetup', handle: (req, ctx) => guard(req, ctx.store, () => updateSetup(req, ctx.store)) },
    { method: 'GET', path: `${B}/scale-mapping`, operationId: 'getScaleMapping', handle: (req, ctx) => guard(req, ctx.store, () => getScaleMapping(req, ctx.store)) },
    { method: 'PUT', path: `${B}/scale-mapping`, operationId: 'updateScaleMapping', handle: (req, ctx) => guard(req, ctx.store, () => updateScaleMapping(req, ctx.store)) },
    { method: 'POST', path: `${B}/imports`, operationId: 'uploadRfp', handle: (req, ctx) => guard(req, ctx.store, () => upload(req, ctx.store)) },
    { method: 'GET', path: `${B}/imports/current`, operationId: 'getCurrentImport', handle: (req, ctx) => guard(req, ctx.store, () => current(req, ctx.store)) },
    { method: 'PUT', path: `${IMP}/mapping`, operationId: 'mapImportColumns', handle: (req, ctx) => guard(req, ctx.store, () => mapColumns(req, ctx.store)) },
    { method: 'PUT', path: `${IMP}/counts`, operationId: 'setImportCounts', handle: (req, ctx) => guard(req, ctx.store, () => setCounts(req, ctx.store)) },
    { method: 'POST', path: `${IMP}/rows/actions/merge`, operationId: 'mergeImportRows', handle: (req, ctx) => guard(req, ctx.store, () => merge(req, ctx.store)) },
    { method: 'POST', path: `${IMP}/rows/:rowId/actions/split`, operationId: 'splitImportRow', handle: (req, ctx) => guard(req, ctx.store, () => split(req, ctx.store)) },
    { method: 'POST', path: `${IMP}/actions/commit`, operationId: 'commitImport', handle: (req, ctx) => guard(req, ctx.store, () => commit(req, ctx.store)) },
  ];
}
