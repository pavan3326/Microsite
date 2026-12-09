#!/usr/bin/env node
/**
 * Screen sweep: opens every Studio screen in the live build (Studio UI -> Studio service -> database) as each person
 * the screen policy lets in, and records what went wrong. Written 9 Dec 2026 for the end-to-end check after the
 * Replit merges.
 *
 *   1. start the service (any profile) on 8420, and `ng serve studio -c live --port 4310`
 *   2. node tools/e2e/screen-sweep.mjs [--out <dir>] [--only DS-SEL-03,DS-BID-04] [--all-personas]
 *
 * Per screen and person it records: where the page ended up (a refused screen lands on "not available"), whether the
 * page is still the placeholder, every service call answering 4xx or 5xx (a 404 on a call the page makes means the
 * endpoint does not exist), every failed request, every console error and page error, any error state shown on the
 * page, and a screenshot. Writes sweep.json and prints one line per screen. Exit code 1 if any screen has a problem.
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
const BASE = (process.env.STUDIO ?? 'http://127.0.0.1:4310').replace(/\/$/, '');
const OUT = path.resolve(opt('--out', path.join(UI, '..', '..', 'build', 'e2e-sweep')));
const ONLY = opt('--only', '') ? new Set(opt('--only', '').split(',')) : null;
const ALL = args.includes('--all-personas');
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });

// ------------------------------------------------------------------ the screens and who may open them

const policySrc = fs.readFileSync(path.join(UI, 'projects/studio/src/app/policy/policy.generated.ts'), 'utf8');
const screensJson = policySrc.slice(policySrc.indexOf('= [', policySrc.indexOf('export const DS_SCREENS')) + 2);
const screens = JSON.parse(screensJson.slice(0, screensJson.indexOf('\n];') + 2));
const consoles = fs.readFileSync(path.join(UI, 'projects/studio/src/app/core/consoles.ts'), 'utf8');
const routeOf = {};
for (const m of consoles.matchAll(/console: '(C\d+)', id: '[^']+', route: '([^']+)'/g)) routeOf[m[1]] = m[2];

function urlFor(s) {
  if (s.screenId === 'DS-PTR-01') return '/ds-ptr-01';
  return `${routeOf[s.console]}/${s.screenId.toLowerCase()}`;
}

const order = { work: 0, review: 1, read: 2 };
const plan = [];
for (const s of screens) {
  if (!s.screenId.startsWith('DS-')) continue;
  if (ONLY && !ONLY.has(s.screenId)) continue;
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
  page.on('console', (m) => { if (m.type() === 'error') r.problems.push(`console: ${m.text().slice(0, 300)}`); });
  page.on('pageerror', (e) => r.problems.push(`page error: ${String(e.message).slice(0, 300)}`));
  page.on('requestfailed', (q) => { if (q.url().includes('/api/')) r.problems.push(`request failed: ${q.method()} ${q.url().replace(BASE, '')} ${q.failure()?.errorText}`); });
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
    r.textLength = (await page.locator('main').innerText().catch(() => '')).length;
    await page.screenshot({ path: path.join(OUT, 'shots', `${screen.screenId}_${persona}.png`), fullPage: false });
  } catch (e) {
    r.problems.push(`navigation: ${String(e.message).split('\n')[0]}`);
  }
  results.push(r);
  const flag = r.problems.length ? 'FAIL' : 'ok  ';
  console.log(`${flag} ${screen.screenId.padEnd(10)} ${persona.padEnd(4)} ${mode.padEnd(6)} calls=${r.calls.length} ${r.problems.slice(0, 3).join(' | ')}`);
  await context.close();
}
await browser.close();
fs.writeFileSync(path.join(OUT, 'sweep.json'), JSON.stringify(results, null, 2));
const bad = results.filter((r) => r.problems.length);
console.log(`\n${results.length - bad.length} of ${results.length} clean. Results: ${path.join(OUT, 'sweep.json')}`);
process.exit(bad.length ? 1 : 0);
