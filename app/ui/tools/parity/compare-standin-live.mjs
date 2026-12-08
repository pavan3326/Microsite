#!/usr/bin/env node
/**
 * Stand-in vs live: runs one scripted set of calls against the in-browser stand-in (in Node) and against the Studio
 * service, then compares status and body call by call. Slice 1a, 8 Dec 2026 (rebuilt: the earlier script was not
 * kept). Covers bids (reads, edits, field refusals, four eyes D1, sign-off and return) and meetings (visibility,
 * record, upload the sample minutes, check, confirm, actions, decisions).
 *
 *   1. start the service on its local profile, fresh (it loads the demo data at start):  java -jar target/deal-studio-api-0.1.0.jar
 *   2. npm run parity:live              (or LIVE=http://host:port npm run parity:live)
 *
 * Fields that depend on the clock (timestamps, `overdue`) and per-call ids (`instance`, `correlationId`) are left out
 * of the comparison: the service runs on the real clock, the stand-in on the demo clock. Everything else must match.
 * Exit code 1 on any difference. Run against a freshly started service: the script writes.
 */
import { build } from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const UI = path.resolve(HERE, '..', '..');
const STUDIO = path.resolve(UI, '..', '..');
const LIVE = (process.env.LIVE ?? 'http://127.0.0.1:8420').replace(/\/$/, '');
const API = '/api/ds/v1';
const BID = 'BID-2027-001';
const SAMPLE = path.join(STUDIO, 'app', 'db', 'demo-files', 'sample_minutes_solution_review.docx');
const IGNORE = new Set(['createdAt', 'recordedAt', 'closedAt', 'since', 'approvedAt', 'overdue', 'instance', 'correlationId', 'timestamp', 'updatedAt', 'confirmedAt']);

// ------------------------------------------------------------------ the stand-in, bundled for Node

const outFile = path.join(os.tmpdir(), `ds-parity-${process.pid}.mjs`);
await build({
  entryPoints: [path.join(HERE, 'standin-harness.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  outfile: outFile,
  tsconfig: path.join(UI, 'tsconfig.json'),
  logLevel: 'error',
  banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
});
const { standIn } = await import(pathToFileURL(outFile).href);

// ------------------------------------------------------------------ the service

const tokens = new Map();
async function token(login) {
  if (!tokens.has(login)) {
    const r = await fetch(`${LIVE}${API}/session/actions/demo-sign-in`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login }) });
    if (!r.ok) throw new Error(`Live sign-in failed for ${login}: ${r.status}`);
    tokens.set(login, (await r.json()).token);
  }
  return tokens.get(login);
}

async function live(c) {
  const headers = { Authorization: `Bearer ${await token(c.login)}`, Accept: 'application/json', ...(c.headers ?? {}) };
  let body;
  if (c.body instanceof FormData) body = c.body;
  else if (c.body !== undefined && c.body !== null) {
    body = JSON.stringify(c.body);
    headers['Content-Type'] = 'application/json';
  }
  const r = await fetch(`${LIVE}${c.path}`, { method: c.method, headers, body });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : null };
}

// ------------------------------------------------------------------ comparison

function normalise(v) {
  if (Array.isArray(v)) return v.map(normalise);
  if (v && typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v).sort()) if (!IGNORE.has(k) && v[k] !== null && v[k] !== undefined) out[k] = normalise(v[k]);
    // The service builds a line's flags from a Set (BidDao: Set.copyOf), so their order changes from run to run.
    if (Array.isArray(out.flags)) out.flags = [...out.flags].sort();
    // Who approved a line is compared; when (`approvedBy.on`) is the clock.
    if (out.approvedBy && typeof out.approvedBy === 'object') delete out.approvedBy.on;
    return out;
  }
  return v;
}

function diff(a, b, at = '', out = []) {
  if (out.length > 12) return out;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) out.push(`${at}: stand-in has ${a.length} items, live ${b.length}`);
    for (let i = 0; i < Math.min(a.length, b.length); i++) diff(a[i], b[i], `${at}[${i}]`, out);
  } else if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!(k in a)) out.push(`${at}.${k}: only live (${JSON.stringify(b[k]).slice(0, 120)})`);
      else if (!(k in b)) out.push(`${at}.${k}: only stand-in (${JSON.stringify(a[k]).slice(0, 120)})`);
      else diff(a[k], b[k], `${at}.${k}`, out);
    }
  } else if (JSON.stringify(a) !== JSON.stringify(b)) {
    out.push(`${at || '(body)'}: stand-in ${JSON.stringify(a)?.slice(0, 160)} | live ${JSON.stringify(b)?.slice(0, 160)}`);
  }
  return out;
}

const results = [];
/** Runs one call on both sides; `make(side)` builds the call from that side's earlier answers. */
async function step(name, make) {
  const sides = {};
  for (const side of ['standIn', 'live']) {
    const c = make(side);
    if (c.body instanceof Function) c.body = c.body();
    sides[side] = side === 'standIn' ? await standIn(c) : await live(c);
    memo[side][name] = sides[side].body;
  }
  const d = [];
  if (sides.standIn.status !== sides.live.status) d.push(`status: stand-in ${sides.standIn.status} | live ${sides.live.status}`);
  diff(normalise(sides.standIn.body), normalise(sides.live.body), '', d);
  results.push({ name, status: sides.live.status, d });
  const code = sides.live.body?.errors?.[0]?.code ?? '';
  console.log(`${d.length ? 'DIFF' : 'same'}  ${String(sides.live.status).padEnd(3)}  ${name}${code ? `  (${code})` : ''}`);
  if (process.env.VERBOSE && sides.live.status >= 400) console.log(`        ${sides.live.body?.detail ?? ''}`);
  for (const x of d) console.log(`        ${x}`);
}
const memo = { standIn: {}, live: {} };
const v = (side, name) => `"${memo[side][name]?.version}"`;
const get = (login, p) => () => ({ method: 'GET', path: `${API}${p}`, login });

// ------------------------------------------------------------------ bids

for (const who of ['asha.rao', 'sam.okafor', 'elena.duarte', 'sofia.costa', 'jordan.lee', 'li.wei']) await step(`bids list as ${who}`, get(who, '/bids'));
for (const who of ['asha.rao', 'sofia.costa', 'elena.duarte']) await step(`bid as ${who}`, get(who, `/bids/${BID}`));
await step('scale as asha.rao', get('asha.rao', `/bids/${BID}/scale`));
for (const who of ['asha.rao', 'daniel.mensah', 'sofia.costa', 'jordan.lee', 'li.wei']) await step(`lines as ${who}`, get(who, `/bids/${BID}/lines`));
for (const who of ['asha.rao', 'sofia.costa', 'daniel.mensah', 'jordan.lee']) await step(`line B.52 as ${who}`, get(who, `/bids/${BID}/lines/B.52`));
await step('line B.41 as daniel.mensah', get('daniel.mensah', `/bids/${BID}/lines/B.41`));

const L = (l) => `${API}/bids/${BID}/lines/${l}`;
await step('li.wei edits asha\'s answer: refused', (s) => ({ method: 'PUT', path: L('A.07'), login: 'li.wei', headers: { 'If-Match': '"1"' }, body: { answer: 'We cover this as standard.' } }));
await step('asha edits A.07 with a stale version', () => ({ method: 'PUT', path: L('A.07'), login: 'asha.rao', headers: { 'If-Match': '"99"' }, body: { answer: 'Standard, configured per entity.' } }));
await step('asha reads A.07', get('asha.rao', `/bids/${BID}/lines/A.07`));
await step('asha edits A.07', (s) => ({ method: 'PUT', path: L('A.07'), login: 'asha.rao', headers: { 'If-Match': v(s, 'asha reads A.07') }, body: { answer: 'Standard. Configured per legal entity, no code change.' } }));
await step('asha reads A.31', get('asha.rao', `/bids/${BID}/lines/A.31`));
await step('asha changes the partner cost on A.31', (s) => ({ method: 'PUT', path: L('A.31'), login: 'asha.rao', headers: { 'If-Match': v(s, 'asha reads A.31') }, body: { partnerCost: { amount: '21000.00' } } }));

// Four eyes (D1): Daniel owns C.24 (Roadmap, so DATED) and is the product signer, so his own line routes past him to
// the final approver. B.41 (Extend) shows the commercial signer comes first.
await step('daniel edits his B.41', (s) => ({ method: 'PUT', path: L('B.41'), login: 'daniel.mensah', headers: { 'If-Match': v(s, 'line B.41 as daniel.mensah') }, body: { answer: 'Extension in R27.1: a new rebalancing rule type, built and tested by us.' } }));
await step('daniel sends B.41 for sign-off', (s) => ({ method: 'POST', path: `${L('B.41')}/actions/send-for-signoff`, login: 'daniel.mensah', headers: { 'If-Match': v(s, 'daniel edits his B.41') } }));
await step('B.41 as sofia after sending', get('sofia.costa', `/bids/${BID}/lines/B.41`));
await step('C.24 as daniel', get('daniel.mensah', `/bids/${BID}/lines/C.24`));
await step('daniel promises a release on C.24', (s) => ({ method: 'PUT', path: L('C.24'), login: 'daniel.mensah', headers: { 'If-Match': v(s, 'C.24 as daniel') }, body: { answer: 'On the roadmap for R27.1, with the bank as design partner.', promise: { release: 'R27.1' } } }));
await step('daniel sends C.24 for sign-off', (s) => ({ method: 'POST', path: `${L('C.24')}/actions/send-for-signoff`, login: 'daniel.mensah', headers: { 'If-Match': v(s, 'daniel promises a release on C.24') } }));
await step('C.24 as daniel after sending', get('daniel.mensah', `/bids/${BID}/lines/C.24`));
await step('C.24 as jordan after sending', get('jordan.lee', `/bids/${BID}/lines/C.24`));
await step('daniel approves his own C.24: four eyes', (s) => ({ method: 'POST', path: `${L('C.24')}/actions/approve`, login: 'daniel.mensah', headers: { 'If-Match': v(s, 'C.24 as daniel after sending') } }));
await step('jordan approves C.24', (s) => ({ method: 'POST', path: `${L('C.24')}/actions/approve`, login: 'jordan.lee', headers: { 'If-Match': v(s, 'C.24 as jordan after sending') } }));
await step('asha approves her own B.52: refused', (s) => ({ method: 'POST', path: `${L('B.52')}/actions/approve`, login: 'asha.rao', headers: { 'If-Match': v(s, 'line B.52 as asha.rao') } }));
await step('sofia approves B.52', (s) => ({ method: 'POST', path: `${L('B.52')}/actions/approve`, login: 'sofia.costa', headers: { 'If-Match': v(s, 'line B.52 as sofia.costa') } }));
await step('B.58 as daniel', get('daniel.mensah', `/bids/${BID}/lines/B.58`));
await step('daniel returns B.58 without a note', (s) => ({ method: 'POST', path: `${L('B.58')}/actions/return`, login: 'daniel.mensah', headers: { 'If-Match': v(s, 'B.58 as daniel') }, body: { note: ' ' } }));
await step('daniel returns B.58', (s) => ({ method: 'POST', path: `${L('B.58')}/actions/return`, login: 'daniel.mensah', headers: { 'If-Match': v(s, 'B.58 as daniel') }, body: { note: 'Name the release, the bank will hold us to it.' } }));
await step('lines as sofia after the changes', get('sofia.costa', `/bids/${BID}/lines`));

// ------------------------------------------------------------------ meetings

const M = `${API}/bids/${BID}/meetings`;
for (const who of ['sam.okafor', 'asha.rao', 'elena.duarte', 'sofia.costa', 'li.wei', 'jordan.lee', 'tom.hale']) await step(`meetings as ${who}`, get(who, `/bids/${BID}/meetings`));
for (const who of ['asha.rao', 'sam.okafor', 'elena.duarte']) await step(`pricing review as ${who}`, get(who, '/meetings/2'));
await step('kick-off as tom.hale', get('tom.hale', '/meetings/1'));
await step('kick-off as daniel.mensah', get('daniel.mensah', '/meetings/1'));
await step('asha records a meeting: refused field', () => ({ method: 'POST', path: M, login: 'li.wei', body: { title: 'Integration walkthrough', meetingType: 'SOLUTION_REVIEW', meetingAt: '2027-01-07T14:00:00Z' } }));
await step('sam records with no title', () => ({ method: 'POST', path: M, login: 'sam.okafor', body: { meetingType: 'SOLUTION_REVIEW', meetingAt: '2027-01-08T10:00:00Z' } }));
await step('sam records the solution review', () => ({ method: 'POST', path: M, login: 'sam.okafor', body: { title: 'Solution review with the bank', meetingType: 'SOLUTION_REVIEW', meetingAt: '2027-01-08T10:00:00Z', attendees: ['asha.rao', 'li.wei', 'tom.hale'] } }));
const id = (s) => memo[s]['sam records the solution review']?.id;
await step('sofia records a pricing review (defaults)', () => ({ method: 'POST', path: M, login: 'sofia.costa', body: { title: 'Second pricing call', meetingType: 'PRICING_REVIEW', meetingAt: '2027-01-09T16:00:00Z' } }));
await step('asha cannot see the second pricing call', (s) => ({ method: 'GET', path: `${API}/meetings/${memo[s]['sofia records a pricing review (defaults)']?.id}`, login: 'asha.rao' }));

await step('asha, an attendee, types minutes on sam\'s meeting', (s) => ({ method: 'POST', path: `${API}/meetings/${id(s)}/minutes`, login: 'asha.rao', body: { text: 'Action: Li to send the API list by Friday.' } }));
await step('sam uploads the sample minutes', (s) => {
  const form = new FormData();
  form.append('document', new File([fs.readFileSync(SAMPLE)], path.basename(SAMPLE), { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
  return { method: 'POST', path: `${API}/meetings/${id(s)}/minutes`, login: 'sam.okafor', body: form };
});
await step('draft as sam', (s) => ({ method: 'GET', path: `${API}/meetings/${id(s)}/draft`, login: 'sam.okafor' }));
await step('draft as asha', (s) => ({ method: 'GET', path: `${API}/meetings/${id(s)}/draft`, login: 'asha.rao' }));
await step('sam confirms with gaps: refused', (s) => ({ method: 'POST', path: `${API}/meetings/${id(s)}/minutes/actions/confirm`, login: 'sam.okafor', headers: { 'If-Match': v(s, 'draft as sam') } }));
await step('sam fills the gaps', (s) => {
  const d = memo[s]['draft as sam'];
  return {
    method: 'PUT',
    path: `${API}/meetings/${id(s)}/draft`,
    login: 'sam.okafor',
    headers: { 'If-Match': `"${d.version}"` },
    body: {
      summary: d.summary || 'We walked the bank through the rebalancing and reporting answers.',
      actions: (d.actions ?? []).map((a) => ({ id: a.id, text: a.text, ownerId: a.ownerId ?? 2, dueDate: a.dueDate ?? '2027-01-20' })),
    },
  };
});
await step('sam confirms', (s) => ({ method: 'POST', path: `${API}/meetings/${id(s)}/minutes/actions/confirm`, login: 'sam.okafor', headers: { 'If-Match': v(s, 'sam fills the gaps') } }));
await step('sam uploads again: refused', (s) => ({ method: 'POST', path: `${API}/meetings/${id(s)}/minutes`, login: 'sam.okafor', body: { text: 'Decision: none.' } }));
for (const who of ['li.wei', 'sam.okafor', 'asha.rao', 'tom.hale', 'elena.duarte']) await step(`my actions as ${who}`, get(who, '/actions/mine'));
for (const who of ['tom.hale', 'elena.duarte', 'asha.rao']) await step(`deal actions as ${who}`, get(who, `/bids/${BID}/actions`));
const liAction = (s) => (memo[s]['my actions as li.wei']?.items ?? []).find((a) => !a.closed);
await step('li closes without a note: refused', (s) => ({ method: 'POST', path: `${API}/actions/${liAction(s)?.id}/actions/close`, login: 'li.wei', headers: { 'If-Match': `"${liAction(s)?.version}"` }, body: { note: '  ' } }));
await step('asha closes li\'s action: refused', (s) => ({ method: 'POST', path: `${API}/actions/${liAction(s)?.id}/actions/close`, login: 'asha.rao', headers: { 'If-Match': `"${liAction(s)?.version}"` }, body: { note: 'Done.' } }));
await step('li closes with a note', (s) => ({ method: 'POST', path: `${API}/actions/${liAction(s)?.id}/actions/close`, login: 'li.wei', headers: { 'If-Match': `"${liAction(s)?.version}"` }, body: { note: 'Sent the API list to the bank on 12 Jan.' } }));
await step('li reopens it', (s) => ({ method: 'PUT', path: `${API}/actions/${liAction(s)?.id}`, login: 'li.wei', headers: { 'If-Match': v(s, 'li closes with a note') }, body: { status: 'OPEN' } }));
await step('li reassigns it to tom', (s) => ({ method: 'PUT', path: `${API}/actions/${liAction(s)?.id}`, login: 'li.wei', headers: { 'If-Match': v(s, 'li reopens it') }, body: { owner: 'tom.hale', dueDate: '2027-01-22' } }));
for (const who of ['elena.duarte', 'sam.okafor', 'asha.rao', 'sofia.costa']) await step(`decisions as ${who}`, get(who, `/bids/${BID}/decisions`));
await step('meetings as asha after confirm', get('asha.rao', `/bids/${BID}/meetings`));

// ------------------------------------------------------------------ result

fs.rmSync(outFile, { force: true });
const bad = results.filter((r) => r.d.length);
console.log(`\n${results.length} calls compared, ${bad.length} with differences.`);
process.exit(bad.length ? 1 : 0);
