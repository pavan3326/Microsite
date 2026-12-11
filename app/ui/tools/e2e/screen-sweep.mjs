#!/usr/bin/env node
/**
 * Screen sweep: opens every screen in the live build (UI -> Studio service -> database) as each person the screen
 * policy lets in, and records what went wrong. Written 9 Dec 2026 for the end-to-end check after the Replit merges.
 *
 *   1. start the service (any profile) on 8420, and `ng serve studio -c live --port 4310`
 *      (for the deal room: `ng serve deal-room -c live --port 4311`)
 *   2. node tools/e2e/screen-sweep.mjs [--app studio|room] [--out <dir>] [--only DS-SEL-03,DS-BID-04] [--all-personas]
 *
 * Per screen and person it records: where the page ended up (a refused screen lands on "not available"), whether the
 * page is still the placeholder, every service call answering 4xx or 5xx (a 404 on a call the page makes means the
 * endpoint does not exist), every failed request, every console error and page error, any error state shown on the
 * page, and a screenshot. Writes sweep.json and prints one line per screen. Exit code 1 if any screen has a problem.
 *
 * A request the browser cancelled (ERR_ABORTED) counts only if the same call never answered: Angular cancels a
 * duplicate read when a page re-routes, and that is not a fault.
 *
 * Playwright comes from the local workbench (it is not a dependency of this repo): set PLAYWRIGHT_FROM to another
 * package.json to use a different install.
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const UI = path.resolve(HERE, '..', '..');
const require = createRequire(process.env.PLAYWRIGHT_FROM ?? 'D:/WealthForce-Local/workbench/package.json');
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const ROOM = opt('--app', 'studio') === 'room';
const BASE = (process.env.APP_URL ?? (ROOM ? 'http://127.0.0.1:4311' : 'http://127.0.0.1:4310')).replace(/\/$/, '');
const OUT = path.resolve(opt('--out', path.join(UI, '..', '..', 'build', ROOM ? 'e2e-sweep-room' : 'e2e-sweep')));
const ONLY = opt('--only', '') ? new Set(opt('--only', '').split(',')) : null;
const ALL = args.includes('--all-personas');
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });

// ------------------------------------------------------------------ the screens and who may open them

const project = ROOM ? 'deal-room' : 'studio';
const policySrc = fs.readFileSync(path.join(UI, `projects/${project}/src/app/policy/policy.generated.ts`), 'utf8');
const listName = ROOM ? 'export const DR_SCREENS' : 'export const DS_SCREENS';
const screensJson = policySrc.slice(policySrc.indexOf('= [', policySrc.indexOf(listName)) + 2);
const screens = JSON.parse(screensJson.slice(0, screensJson.indexOf('\n];') + 2));
const consoles = fs.readFileSync(path.join(UI, `projects/${project}/src/app/core/consoles.ts`), 'utf8');
const routeOf = {};
if (ROOM) {
  // The deal room's areas list their screens: { id: 'fit', route: '/fit', ..., screens: ['DR-ROOM-04', ...] }
  for (const m of consoles.matchAll(/route: '([^']+)'[^\n]*screens: \[([^\]]*)\]/g)) {
    for (const id of m[2].match(/DR-ROOM-\d+/g) ?? []) routeOf[id] = m[1];
  }
} else {
  for (const m of consoles.matchAll(/console: '(C\d+)', id: '[^']+', route: '([^']+)'/g)) routeOf[m[1]] = m[2];
}
// Deal room pages built so far (DR-ROOM-14 and 15 belong to an existing client after the win and are not routed).
const builtRoom = ROOM
  ? new Set(fs.readFileSync(path.join(UI, 'projects/deal-room/src/app/core/built-screens.ts'), 'utf8').match(/DR-ROOM-\d+/g))
  : null;

function urlFor(s) {
  if (s.screenId === 'DR-ROOM-01') return '/home';
  if (ROOM) return `${routeOf[s.screenId] ?? ''}/${s.screenId.toLowerCase()}`;
  return `${routeOf[s.console]}/${s.screenId.toLowerCase()}`;
}

const order = { work: 0, review: 1, read: 2 };
const plan = [];
const skipped = [];
for (const s of screens) {
  if (!s.screenId.startsWith(ROOM ? 'DR-' : 'DS-')) continue;
  if (ONLY && !ONLY.has(s.screenId)) continue;
  if (ROOM && s.screenId !== 'DR-ROOM-01' && !builtRoom.has(s.screenId)) {
    skipped.push(s.screenId);
    continue;
  }
  const people = Object.entries(s.personas).sort((a, b) => order[a[1].mode] - order[b[1].mode]);
  for (const [persona, p] of ALL ? people : people.slice(0, 1)) plan.push({ screen: s, persona, mode: p.mode });
}

// ------------------------------------------------------------------ the sweep

const browser = await chromium.launch();
const results = [];
for (const { screen, persona, mode } of plan) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const r = { screen: screen.screenId, menu: screen.menu, persona, mode, url: urlFor(screen), calls: [], problems: [] };
  const aborted = [];
  page.on('console', (m) => { if (m.type() === 'error') r.problems.push(`console: ${m.text().slice(0, 300)}`); });
  page.on('pageerror', (e) => r.problems.push(`page error: ${String(e.message).slice(0, 300)}`));
  page.on('requestfailed', (q) => {
    if (!q.url().includes('/api/')) return;
    const what = `${q.method()} ${q.url().replace(BASE, '').replace(/\?.*$/, '')}`;
    if (q.failure()?.errorText === 'net::ERR_ABORTED') aborted.push(what);
    else r.problems.push(`request failed: ${what} ${q.failure()?.errorText}`);
  });
  page.on('response', async (res) => {
    const u = res.url();
    if (!u.includes('/api/')) return;
    const call = `${res.request().method()} ${u.replace(BASE, '').replace(/\?.*$/, '')} ${res.status()}`;
    r.calls.push(call);
    if (res.status() >= 400) {
      let detail = '';
      try { const b = await res.json(); detail = b.code ? `${b.code}: ${b.detail ?? b.title ?? ''}` : (b.title ?? ''); } catch { /* not json */ }
      r.problems.push(`http: ${call} ${detail}`.trim());
    }
  });
  try {
    await page.goto(`${BASE}${r.url}?demoUser=${persona.toLowerCase()}`, { waitUntil: 'networkidle', timeout: 45000 });
    await page.waitForTimeout(600);
    r.landed = new URL(page.url()).pathname;
    if (r.landed !== r.url) r.problems.push(`landed on ${r.landed}`);
    if (await page.locator('ds-not-available, wc-error-page').count()) r.problems.push('not available page');
    if (await page.locator('ds-screen-placeholder').count()) r.problems.push('placeholder: screen not built');
    const errors = await page.locator('.wc-state--error').allInnerTexts();
    for (const e of errors) r.problems.push(`error state: ${e.replace(/\s+/g, ' ').slice(0, 200)}`);
    r.heading = (await page.locator('h1').first().innerText().catch(() => '')).trim();
    r.textLength = (await page.locator('body').innerText().catch(() => '')).length;
    await page.screenshot({ path: path.join(OUT, 'shots', `${screen.screenId}_${persona}.png`), fullPage: false });
  } catch (e) {
    r.problems.push(`navigation: ${String(e.message).split('\n')[0]}`);
  }
  // A cancelled call is a fault only if that call never answered.
  for (const what of aborted) {
    if (!r.calls.some((c) => c.startsWith(what + ' '))) r.problems.push(`request cancelled and never answered: ${what}`);
  }
  r.cancelled = aborted.length;
  results.push(r);
  const flag = r.problems.length ? 'FAIL' : 'ok  ';
  console.log(`${flag} ${screen.screenId.padEnd(10)} ${persona.padEnd(4)} ${mode.padEnd(6)} calls=${r.calls.length} ${r.problems.slice(0, 3).join(' | ')}`);
  await context.close();
}
await browser.close();
fs.writeFileSync(path.join(OUT, 'sweep.json'), JSON.stringify({ app: project, skipped, results }, null, 2));
const bad = results.filter((r) => r.problems.length);
if (skipped.length) console.log(`\nNot built, not swept: ${skipped.join(', ')}`);
console.log(`\n${results.length - bad.length} of ${results.length} clean. Results: ${path.join(OUT, 'sweep.json')}`);
process.exit(bad.length ? 1 : 0);
