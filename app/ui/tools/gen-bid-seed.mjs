#!/usr/bin/env node
/**
 * Generates the bid stand-in's demo data from the workbench prototype's sample bid, the same file the API's demo
 * migration is generated from: design/options_workbench/shared/bid.js (window.BID).
 *
 *   node tools/gen-bid-seed.mjs
 *
 * Output: projects/wc-api/src/lib/domains/bid/bid.seed.generated.ts. Do not edit the output.
 *
 * The rows here are the API's stored rows (app/db/tools/generate_seed.py gen_demo: the bid, its sections, its lines,
 * their open flags), not its responses. The stand-in builds each response from them the way the API does
 * (bid.mock.ts mirrors LineView and the field policy), so the two serve the same JSON for the same person.
 * Kept in step with generate_seed.py by hand where it holds constants: the demo people's logins, the sign-off rules,
 * the release list, the bid's reference and codes. If those change there, change them here.
 *
 * bid.js is our own design file, read as text and evaluated in an isolated context with only `window` defined.
 * The sample bank and every person in it are fictional.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const SRC = path.resolve(ROOT, '..', '..', 'design', 'options_workbench', 'shared', 'bid.js');
const OUT = path.join(ROOT, 'projects', 'wc-api', 'src', 'lib', 'domains', 'bid', 'bid.seed.generated.ts');

const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(SRC, 'utf8'), ctx, { filename: 'bid.js', timeout: 2000 });
const B = ctx.window.BID;
if (!B?.lines?.length) throw new Error('bid.js: no window.BID.lines');

// ---- constants from app/db/tools/generate_seed.py
/** Prototype initials -> the API's demo logins and names (DEMO_PEOPLE). */
const PEOPLE = {
  AR: ['asha.rao', 'Asha Rao'],
  LW: ['li.wei', 'Li Wei'],
  DM: ['daniel.mensah', 'Daniel Mensah'],
  SC: ['sofia.costa', 'Sofia Costa'],
  TH: ['tom.hale', 'Tom Hale'],
  SO: ['sam.okafor', 'Sam Okafor'],
  JL: ['jordan.lee', 'Jordan Lee'],
};
const TEAM = ['AR', 'LW', 'DM', 'SC', 'TH', 'SO', 'JL'];
const SIGNOFF_RULES = [
  { flag: 'DOWNGRADE', signerKind: 'PRODUCT', priority: 1, reason: 'The fit moved away from a priced or dated code' },
  { flag: 'COSTED', signerKind: 'COMMERCIAL', priority: 2, reason: 'A priced build goes into the commercial' },
  { flag: 'DATED', signerKind: 'PRODUCT', priority: 3, reason: 'A release date becomes part of the contract' },
  { flag: 'PARTNER', signerKind: 'COMMERCIAL', priority: 4, reason: 'A partner cost goes into the commercial' },
  { flag: 'PERSONAL', signerKind: 'PRODUCT', priority: 5, reason: 'The answer was written by a person with no source behind it' },
];
const RELEASES = { 'R27.1': 'Jun 2027', 'R27.2': 'Sep 2027', 'R27.3': 'Dec 2027' };
const MONEY = { C: 'PRICED', E: 'DATED' };
const FIT = { Standard: 'STANDARD', Configure: 'CONFIGURE', Extend: 'EXTEND', Roadmap: 'ROADMAP', Partner: 'PARTNER', 'Not supported': 'NOT_SUPPORTED' };
const STATUS = { drafted: 'DRAFTED', in_edit: 'IN_EDIT', signoff: 'SIGNOFF', returned: 'RETURNED', approved: 'APPROVED', changed: 'CHANGED' };
const ORIGIN = { library: 'LIBRARY', ai: 'AI', edited: 'PERSON' };
const OTHER_CLIENTS = ['Northgate Bank'];

const login = (ini) => {
  if (!ini) return null;
  if (!PEOPLE[ini]) throw new Error(`bid.js: no demo person for ${ini}`);
  return PEOPLE[ini][0];
};
/** Oracle (and H2 in Oracle mode) stores an empty string as null, so the API never sends "": nor do we. */
const txt = (v) => (v === undefined || v === null || String(v).trim() === '' ? null : v);
const need = (map, v, what) => {
  if (!(v in map)) throw new Error(`bid.js: unknown ${what} ${v}`);
  return map[v];
};

const bid = {
  ref: 'BID-2027-001',
  title: B.rfp,
  account: B.bank,
  stage: 'P3',
  productLine: 'EMACH_WEALTH',
  release: B.release,
  status: 'OPEN',
  dueAt: '2027-01-15T17:00:00Z',
  scaleName: B.bankScale.name,
  totalLines: B.totalLines,
  dayRate: Number(B.dayRate).toFixed(2),
  currency: 'GBP',
  bidManager: login('TH'),
  commercialSigner: login(B.signoff.costed.by),
  productSigner: login(B.signoff.dated.by),
  finalApprover: login('JL'),
  team: TEAM.map(login),
  sections: B.sections.map((s) => {
    const owners = B.lines.filter((l) => l.sec === s.id).map((l) => l.owner);
    const owner = owners.length ? [...new Set(owners)].sort((a, b) => owners.filter((o) => o === b).length - owners.filter((o) => o === a).length)[0] : null;
    return { code: s.id, name: s.name, totalLines: s.lines, owner: login(owner) };
  }),
  version: 1,
};

const scale = {
  codes: B.bankScale.codes.map((c) => ({ code: c.code, label: c.label, score: c.score, moneyRule: MONEY[c.code] ?? 'NONE', note: c.note })),
  fits: Object.fromEntries(Object.entries(B.ourFit).map(([fit, code]) => [need(FIT, fit, 'fit'), code])),
  releases: RELEASES,
};

const lines = B.lines.map((l) => {
  const status = need(STATUS, l.status, 'status');
  const waiting = l.waitingFor ?? (status === 'RETURNED' ? l.owner : null);
  const flags = (l.flags ?? []).map((f) => f.toUpperCase());
  return {
    ref: l.ref,
    sectionCode: l.sec,
    priority: txt(l.pri),
    requirement: l.req,
    answer: txt(l.draft),
    fit: l.fit ? need(FIT, l.fit, 'fit') : null,
    band: l.band.toUpperCase(),
    origin: ORIGIN[l.origin] ?? 'NONE',
    status,
    owner: login(l.owner),
    waitingFor: login(waiting),
    sinceDays: Number(l.since ?? 0),
    source: l.src ? { where: l.src.where ?? null, release: l.src.rel ?? null, passage: l.src.passage ?? null } : null,
    approvedText: status === 'CHANGED' ? txt(l.prev) : status === 'APPROVED' ? txt(l.draft) : null,
    changedWhy: txt(l.changedWhy),
    nameFound: flags.includes('NAME') ? (OTHER_CLIENTS.find((n) => (l.draft ?? '').includes(n)) ?? null) : null,
    costDays: l.cost?.days ?? null,
    costNote: txt(l.cost?.note),
    partnerCost: l.partnerCost ? Number(l.partnerCost.amount).toFixed(2) : null,
    partnerCostPer: txt(l.partnerCost?.per),
    partnerCostNote: txt(l.partnerCost?.note),
    promiseRelease: l.promise?.release ?? null,
    promiseDate: txt(l.promise?.date),
    claim: l.claim ? { says: l.claim.says, source: l.claim.source ?? null, fix: l.claim.fix ?? null } : null,
    returnNote: txt(l.note),
    returnNoteBy: login(l.noteBy),
    approvedBy: login(l.approvedBy),
    approvedAt: null,
    approvedOnLabel: txt(l.approvedOn),
    downgradeFrom: null,
    downgradeReason: null,
    flags,
    signedKinds: [],
    version: 1,
  };
});

const people = Object.values(PEOPLE).map(([lg, name]) => ({ login: lg, name }));

const body =
  '// GENERATED by tools/gen-bid-seed.mjs from design/options_workbench/shared/bid.js. Do not edit by hand.\n' +
  '// The API\'s stored rows for the demo bid (app/db/tools/generate_seed.py gen_demo). The sample bank and every person are fictional.\n' +
  "import type { BidRecord, LineRecord, ScaleRecord, SignoffRuleRecord, PersonRef } from './bid.records';\n\n" +
  `export const BID_PEOPLE: readonly PersonRef[] = ${JSON.stringify(people, null, 2)};\n\n` +
  `export const BID_SIGNOFF_RULES: readonly SignoffRuleRecord[] = ${JSON.stringify(SIGNOFF_RULES, null, 2)};\n\n` +
  `export const BID_RECORD: BidRecord = ${JSON.stringify(bid, null, 2)};\n\n` +
  `export const BID_SCALE_RECORD: ScaleRecord = ${JSON.stringify(scale, null, 2)};\n\n` +
  `export const BID_LINE_RECORDS: readonly LineRecord[] = ${JSON.stringify(lines, null, 2)};\n`;
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, body);
console.log(`bid seed: ${lines.length} lines, ${bid.sections.length} sections, ${people.length} people, ${scale.codes.length} scale codes`);
