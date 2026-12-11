/**
 * Parity calls for the deal room (`deal-room.yaml`): the buying team's room (DR-ROOM-01, 02, 04, 05, 09, 10) as each
 * of the four guest roles, guest sign-in by demo login and by personal link (good, expired, revoked, unknown), and the
 * seller's side (DS-SEL-01 buying-team access, answering questions, our plan steps, publishing).
 *
 * Run by compare-standin-live.mjs after the other calls. Guests are not staff, so this file keeps its own stand-in (the
 * studio's handlers and the deal room's room handlers over one store, as the two apps share one service) and its own
 * runner; each result is handed back to the main report through `record`.
 *
 * Left out of the comparison: tokens and links (each side issues its own), and moments (asked, answered, ticked,
 * invited, last seen, published: the service runs on the real time of day). Publishing is compared by version.
 */
import { build } from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const UI = path.resolve(HERE, '..', '..');
const ROOM = 'ROOM-1001';
const IGNORE = new Set([
  'token', 'link', 'askedAt', 'at', 'doneAt', 'invitedAt', 'lastSeenAt', 'updatedAt', 'publishedAt', 'instance', 'correlationId', 'timestamp',
]);

/** The stand-in: the studio's handlers (staff, the seller's side) and the deal room's room and guest-session handlers. */
async function standInRunner() {
  const outFile = path.join(os.tmpdir(), `ds-parity-room-${process.pid}.mjs`);
  await build({
    stdin: {
      contents: `
        import '@angular/compiler';
        import { HttpHeaders, HttpRequest } from '@angular/common/http';
        import { dispatch } from '@wc/api/lib/mock/mock-engine';
        import { MockStore } from '@wc/api/lib/mock/mock-store';
        import { APP_MOCK_HANDLERS as STUDIO, APP_MOCK_RUNTIME } from './projects/studio/src/app/core/mock/mock-runtime';
        import { roomMockHandlersFor } from '@wc/api/lib/domains/room/room.mock';
        import { DR_SCREENS } from './projects/deal-room/src/app/policy/policy.generated';
        import { demoPersonByUsername } from './projects/studio/src/app/core/auth/demo-directory';
        import { encodeDemoToken } from './projects/studio/src/app/core/auth/demo-token';
        // Guests only by the tokens the room issues, as on the service: no demo fallback guest.
        const ROOM_ACCESS = {
          caller: () => null,
          screenMode: (id, persona) => DR_SCREENS.find((s) => s.screenId === id)?.personas[persona]?.mode ?? null,
          screens: (persona) => DR_SCREENS.filter((s) => persona in s.personas).map((s) => ({ screenId: s.screenId, mode: s.personas[persona].mode })),
        };
        const handlers = [...STUDIO, ...roomMockHandlersFor('/api/ds/v1', ROOM_ACCESS, () => new Date('2027-01-11T09:00:00Z'))];
        const store = new MockStore();
        const ctx = { store, session: () => APP_MOCK_RUNTIME.resolveSession(store), now: APP_MOCK_RUNTIME.now };
        export async function standIn(c) {
          let auth = c.bearer ? 'Bearer ' + c.bearer : null;
          if (!auth && c.login) {
            const p = demoPersonByUsername(c.login);
            if (!p) throw new Error('No demo person ' + c.login);
            auth = 'Bearer ' + encodeDemoToken({ userId: p.userId, activeRole: null, nonce: null });
          }
          const [p, qs] = c.path.split('?');
          const h = { ...(c.headers ?? {}) };
          if (auth) h.Authorization = auth;
          const req = new HttpRequest(c.method, p, c.body ?? null, { headers: new HttpHeaders(h) });
          const res = await dispatch(handlers, req, p, new URLSearchParams(qs ?? ''), ctx);
          return { status: res.status, body: res.body === undefined ? null : JSON.parse(JSON.stringify(res.body ?? null)) };
        }`,
      resolveDir: UI,
      loader: 'ts',
      sourcefile: 'room-standin.ts',
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    outfile: outFile,
    tsconfig: path.join(UI, 'tsconfig.json'),
    logLevel: 'error',
    banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
  });
  const mod = await import(pathToFileURL(outFile).href);
  return { standIn: mod.standIn, done: () => fs.rmSync(outFile, { force: true }) };
}

function normalise(v) {
  if (Array.isArray(v)) return v.map(normalise);
  if (v && typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v).sort()) if (!IGNORE.has(k) && v[k] !== null && v[k] !== undefined) out[k] = normalise(v[k]);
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

/**
 * @param {{ API: string, LIVE: string, staffToken: (login: string) => Promise<string>, record: (r: object) => void }} env
 */
export async function roomCalls({ API, LIVE, staffToken, record }) {
  const { standIn, done } = await standInRunner();
  try {
    await run();
  } finally {
    done();
  }

  async function run() {
  const memo = { standIn: {}, live: {} };
  const guestTokens = { standIn: {}, live: {} };

  async function live(c) {
    const headers = { Accept: 'application/json', ...(c.headers ?? {}) };
    const bearer = c.bearer ?? (c.login ? await staffToken(c.login) : null);
    if (bearer) headers.Authorization = `Bearer ${bearer}`;
    let body;
    if (c.body !== undefined && c.body !== null) {
      body = JSON.stringify(c.body);
      headers['Content-Type'] = 'application/json';
    }
    const r = await fetch(`${LIVE}${c.path}`, { method: c.method, headers, body });
    const text = await r.text();
    return { status: r.status, body: text ? JSON.parse(text) : null };
  }

  /** One call on both sides. `make(side)` builds it; `guest` names a guest whose room token the call carries. */
  async function step(name, make, { compare = (b) => b } = {}) {
    const sides = {};
    for (const side of ['standIn', 'live']) {
      const c = make(side);
      if (c.guest) c.bearer = guestTokens[side][c.guest] ?? 'no-token';
      sides[side] = side === 'standIn' ? await standIn(c) : await live(c);
      memo[side][name] = sides[side].body;
    }
    const d = [];
    if (sides.standIn.status !== sides.live.status) d.push(`status: stand-in ${sides.standIn.status} | live ${sides.live.status}`);
    diff(normalise(compare(sides.standIn.body)), normalise(compare(sides.live.body)), '', d);
    record({ name, status: sides.live.status, d });
    const code = sides.live.body?.errors?.[0]?.code ?? '';
    console.log(`${d.length ? 'DIFF' : 'same'}  ${String(sides.live.status).padEnd(3)}  ${name}${code ? `  (${code})` : ''}`);
    for (const x of d) console.log(`        ${x}`);
    return sides;
  }

  const R = `${API}/rooms/${ROOM}`;
  const S = `${API}/deal-rooms/${ROOM}`;
  const q = (v) => `"${v}"`;
  const g = (who, p, extra = {}) => () => ({ method: 'GET', path: `${R}${p}`, guest: who, ...extra });

  /** A guest signs in by demo login on both sides and keeps each side's token. */
  async function signIn(login, as = login) {
    const s = await step(`guest demo sign-in ${login}`, () => ({ method: 'POST', path: `${API}/guest-session/actions/demo-sign-in`, body: { login } }));
    for (const side of ['standIn', 'live']) guestTokens[side][as] = s[side].body?.token;
  }

  // ---------------------------------------------------------------- sign-in
  for (const who of ['harriet.cole', 'jonathan.reeve', 'priyanka.shah', 'martin.doyle']) await signIn(who);
  await step('guest demo sign-in, unknown login', () => ({ method: 'POST', path: `${API}/guest-session/actions/demo-sign-in`, body: { login: 'nobody.here' } }));
  await step('guest demo sign-in, no login', () => ({ method: 'POST', path: `${API}/guest-session/actions/demo-sign-in`, body: {} }));
  for (const who of ['harriet.cole', 'priyanka.shah']) await step(`guest session as ${who}`, () => ({ method: 'GET', path: `${API}/guest-session`, guest: who }));
  await step('guest session with no token', () => ({ method: 'GET', path: `${API}/guest-session` }));

  // ---------------------------------------------------------------- the room, by role
  for (const who of ['harriet.cole', 'jonathan.reeve', 'priyanka.shah', 'martin.doyle']) await step(`room as ${who}`, g(who, ''));
  await step('another room as harriet: not found', () => ({ method: 'GET', path: `${API}/rooms/ROOM-9999`, guest: 'harriet.cole' }));
  for (const who of ['harriet.cole', 'jonathan.reeve', 'priyanka.shah', 'martin.doyle']) await step(`requirements as ${who}`, g(who, '/requirements'));
  await step('requirements, technical, as harriet', g('harriet.cole', '/requirements?area=technical'));
  await step('requirements, business, as priyanka (filtered on the server)', g('priyanka.shah', '/requirements?area=business'));
  await step('requirements searched "statement" as harriet', g('harriet.cole', '/requirements?q=statement'));
  await step('requirements, bad area: refused', g('harriet.cole', '/requirements?area=other'));
  await step('requirements, bad code: refused', g('harriet.cole', '/requirements?code=ZZ'));
  for (const who of ['harriet.cole', 'jonathan.reeve', 'priyanka.shah']) await step(`journeys as ${who}`, g(who, '/journeys'));
  for (const who of ['harriet.cole', 'jonathan.reeve', 'martin.doyle']) await step(`features as ${who}`, g(who, '/features'));
  for (const who of ['harriet.cole', 'martin.doyle']) await step(`questions as ${who}`, g(who, '/questions'));
  for (const who of ['jonathan.reeve', 'harriet.cole', 'martin.doyle']) await step(`plan as ${who}`, g(who, '/plan'));

  // ---------------------------------------------------------------- the live parts
  const sel = (body, headers = {}) => ({ method: 'PUT', path: `${R}/features/selection`, guest: 'harriet.cole', headers, body });
  await step('jonathan picks features: read only', () => ({ ...sel({ featureIds: [] }), guest: 'jonathan.reeve' }));
  await step('harriet picks with a stale version', () => sel({ featureIds: ['O-SUIT'] }, { 'If-Match': '"1"' }));
  await step('harriet picks an unknown feature', () => sel({ featureIds: ['NOPE'] }));
  await step('harriet sends no list', () => sel({}));
  await step('harriet picks features', (s) => sel({ featureIds: ['O-SUIT'] }, { 'If-Match': q(memo[s]['features as harriet.cole']?.selection?.version) }));
  await step('features as jonathan after the pick', g('jonathan.reeve', '/features'));

  const ask = (who, body, key) => () => ({ method: 'POST', path: `${R}/questions`, guest: who, headers: key ? { 'Idempotency-Key': key } : {}, body });
  await step('harriet asks with no text', ask('harriet.cole', { text: '  ', topic: 'product' }));
  await step('harriet asks with no topic', ask('harriet.cole', { text: 'Can we keep our report layouts?' }));
  await step('harriet asks a question', ask('harriet.cole', { text: 'Can we keep our report layouts?', topic: 'product' }, 'room-parity-q1'));
  await step('harriet asks it again (same key)', ask('harriet.cole', { text: 'Can we keep our report layouts?', topic: 'product' }, 'room-parity-q1'));
  await step('priyanka asks a question', ask('priyanka.shah', { text: 'Where are the backups kept?', topic: 'technical' }, 'room-parity-q2'));
  await step('questions as martin after asking', g('martin.doyle', '/questions'));

  const tick = (who, step_, verb, version) => () => ({ method: 'POST', path: `${R}/plan/steps/${step_}/actions/${verb}`, guest: who, headers: version ? { 'If-Match': version } : {} });
  await step('harriet ticks S5: read only', tick('harriet.cole', 'S5', 'complete'));
  await step('jonathan ticks our S7: refused', tick('jonathan.reeve', 'S7', 'complete'));
  await step('jonathan ticks S9 with a stale version', tick('jonathan.reeve', 'S9', 'complete', '"1"'));
  await step('jonathan ticks S4', (s) => tick('jonathan.reeve', 'S4', 'complete', q(memo[s]['plan as jonathan.reeve']?.version))());
  await step('jonathan ticks S4 again', tick('jonathan.reeve', 'S4', 'complete'));
  await step('jonathan reopens S4', tick('jonathan.reeve', 'S4', 'reopen'));
  await step('jonathan ticks a step that does not exist', tick('jonathan.reeve', 'S99', 'complete'));

  // ---------------------------------------------------------------- the seller's side
  const staff = (login, method, p, body, headers = {}) => () => ({ method, path: `${S}${p}`, login, body, headers });
  for (const who of ['sam.okafor', 'asha.rao', 'tom.hale']) await step(`seller rooms as ${who}`, () => ({ method: 'GET', path: `${API}/deal-rooms`, login: who }));
  await step('guests as sam', staff('sam.okafor', 'GET', '/guests'));
  await step('guests as asha: refused', staff('asha.rao', 'GET', '/guests'));
  await step('guests of another room: not found', () => ({ method: 'GET', path: `${API}/deal-rooms/ROOM-9999/guests`, login: 'sam.okafor' }));
  const draft = { name: 'Grace Lin', email: 'Grace.Lin@ashcombehale.example', role: 'PIT', linkDays: 7 };
  await step('sam previews with no name', staff('sam.okafor', 'POST', '/guests/actions/preview', { ...draft, name: ' ' }));
  await step('sam previews a bad email', staff('sam.okafor', 'POST', '/guests/actions/preview', { ...draft, email: 'grace.lin' }));
  await step('sam previews a bad role', staff('sam.okafor', 'POST', '/guests/actions/preview', { ...draft, role: 'CEO' }));
  await step('sam previews 90 days', staff('sam.okafor', 'POST', '/guests/actions/preview', { ...draft, linkDays: 90 }));
  await step('sam previews someone already invited', staff('sam.okafor', 'POST', '/guests/actions/preview', { ...draft, email: 'harriet.cole@ashcombehale.example' }));
  await step('sam previews the invitation', staff('sam.okafor', 'POST', '/guests/actions/preview', draft));
  const invited = await step('sam invites grace', staff('sam.okafor', 'POST', '/guests', draft, { 'Idempotency-Key': 'room-parity-inv-1' }));
  await step('sam invites grace again (same key)', staff('sam.okafor', 'POST', '/guests', draft, { 'Idempotency-Key': 'room-parity-inv-1' }));
  const linkToken = (side) => (invited[side].body?.invite?.link ?? '').split('token=')[1] ?? '';

  // Links: good, expired, revoked, unknown.
  const accept = (token) => ({ method: 'POST', path: `${API}/guest-session/actions/accept-invite`, body: { token } });
  const graceIn = await step('grace opens her link', (s) => accept(linkToken(s)));
  for (const side of ['standIn', 'live']) guestTokens[side]['grace.lin'] = graceIn[side].body?.token;
  await step('room as grace (technical lines only)', g('grace.lin', '/requirements'));
  await step('owen opens his expired link', () => accept('demo-invite-owen'));
  await step("martin opens his old link", () => accept('demo-invite-martin-old'));
  await step('someone opens a made-up link', () => accept('no-such-link'));
  await step('a link with no token', () => ({ method: 'POST', path: `${API}/guest-session/actions/accept-invite`, body: {} }));
  await step('eleanor opens her link', () => accept('demo-invite-eleanor'));

  const gid = (s) => invited[s].body?.guest?.id;
  const gv = (s, name) => q(memo[s][name]?.version ?? memo[s][name]?.guest?.version);
  await step('sam extends grace by 90 days: refused', (s) => staff('sam.okafor', 'POST', `/guests/${gid(s)}/actions/extend`, { days: 90 })());
  await step('sam extends grace with a stale version', (s) => staff('sam.okafor', 'POST', `/guests/${gid(s)}/actions/extend`, { days: 7 }, { 'If-Match': '"99"' })());
  await step('sam extends grace by 14 days', (s) => staff('sam.okafor', 'POST', `/guests/${gid(s)}/actions/extend`, { days: 14 }, { 'If-Match': gv(s, 'sam invites grace') })());
  await step('sam ends grace\'s link', (s) => staff('sam.okafor', 'POST', `/guests/${gid(s)}/actions/expire`, {}, { 'If-Match': gv(s, 'sam extends grace by 14 days') })());
  await step('grace\'s session after the link ended', g('grace.lin', ''));
  await step('sam ends it again: refused', (s) => staff('sam.okafor', 'POST', `/guests/${gid(s)}/actions/expire`, {})());
  // Seats by email, so the ids each side gave its seed rows do not matter.
  const idOf = (side, email) => (memo[side]['guests as sam']?.items ?? []).find((x) => x.email === email)?.id;
  const OWEN = 'owen.pritchard@ashcombehale.example';
  const ELEANOR = 'eleanor.marsh@ashcombehale.example';
  await step('sam extends owen from today', (s) => staff('sam.okafor', 'POST', `/guests/${idOf(s, OWEN)}/actions/extend`, { days: 7 })());
  await step('sam sends grace a new link', (s) => staff('sam.okafor', 'POST', `/guests/${gid(s)}/actions/reissue`, { days: 7 })());
  await step('grace opens her first link after the reissue', (s) => accept(linkToken(s)));
  await step('sam removes eleanor', (s) => staff('sam.okafor', 'POST', `/guests/${idOf(s, ELEANOR)}/actions/remove`, {})());
  await step('sam removes eleanor again: refused', (s) => staff('sam.okafor', 'POST', `/guests/${idOf(s, ELEANOR)}/actions/remove`, {})());
  await step('eleanor\'s link after removal', () => accept('demo-invite-eleanor'));
  await step('sam reissues a removed seat: refused', (s) => staff('sam.okafor', 'POST', `/guests/${idOf(s, ELEANOR)}/actions/reissue`, { days: 7 })());
  await step('sam extends someone not in the room', staff('sam.okafor', 'POST', '/guests/999/actions/extend', { days: 7 }));
  await step('guests as sam after the changes', staff('sam.okafor', 'GET', '/guests'));

  // Questions.
  await step('questions as sam', staff('sam.okafor', 'GET', '/questions'));
  await step('questions as asha: refused', staff('asha.rao', 'GET', '/questions'));
  await step('sam answers with no text', staff('sam.okafor', 'POST', '/questions/3/actions/answer', { text: ' ' }));
  await step('sam answers with a stale version', staff('sam.okafor', 'POST', '/questions/3/actions/answer', { text: 'For 90 days.' }, { 'If-Match': '"9"' }));
  await step('sam answers question 3', staff('sam.okafor', 'POST', '/questions/3/actions/answer', { text: 'Our prices stand for 90 days from the proposal date.' }, { 'If-Match': '"1"' }));
  await step('sam answers question 3 again: refused', staff('sam.okafor', 'POST', '/questions/3/actions/answer', { text: 'Again.' }));
  await step('sam answers a question that does not exist', staff('sam.okafor', 'POST', '/questions/99/actions/answer', { text: 'Yes.' }));
  await step('questions as martin after the answer', g('martin.doyle', '/questions'));

  // Our side of the plan.
  await step('plan as sam', staff('sam.okafor', 'GET', '/plan'));
  await step('sam ticks the bank\'s S5: refused', staff('sam.okafor', 'POST', '/plan/steps/S5/actions/complete'));
  await step('sam ticks S7', (s) => staff('sam.okafor', 'POST', '/plan/steps/S7/actions/complete', null, { 'If-Match': q(memo[s]['plan as sam']?.version) })());
  await step('sam reopens S1', staff('sam.okafor', 'POST', '/plan/steps/S1/actions/reopen'));
  await step('plan as jonathan after our ticks', g('jonathan.reeve', '/plan'));
  await step('room as harriet after our ticks', g('harriet.cole', ''));

  // Publishing (compared by version: what a new version holds is built from the bid on the service).
  await step('asha publishes: refused', staff('asha.rao', 'POST', '/actions/publish'));
  await step('sam publishes a new version', staff('sam.okafor', 'POST', '/actions/publish'));
  await step('room version as harriet after publishing', g('harriet.cole', ''), { compare: (b) => ({ version: b?.snapshot?.version }) });

  // Sign-out.
  await signIn('harriet.cole', 'harriet-second');
  await step('harriet signs out', () => ({ method: 'POST', path: `${API}/guest-session/actions/sign-out`, guest: 'harriet-second' }));
  await step('the signed-out room token: refused', g('harriet-second', ''));
  await step("harriet's other session still works", g('harriet.cole', '/questions'));

  }
}
