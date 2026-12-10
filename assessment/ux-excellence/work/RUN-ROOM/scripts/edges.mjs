// RUN-ROOM edge states: invite tokens, login, signed-out, no-access, non-granted routes, OS dark, help panel. Read-only.
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire('D:/WealthForce-Local/workbench/package.json');
const { chromium } = require('playwright');
const axeSrc = fs.readFileSync(require.resolve('axe-core').replace(/axe\.js$/, 'axe.min.js'), 'utf8');
const ROOT = 'D:/Microsite/Deal_Studio/assessment/ux-excellence/';
const SHOTS = ROOT + 'evidence/screenshots/room/';
const BASE = 'http://127.0.0.1:4321';
const CASES = [
  ['AS-SCR-001', 'invite-missing', '/invite', null],
  ['AS-SCR-001', 'invite-invalid', '/invite?token=not-a-real-token-123', null],
  ['AS-SCR-001', 'invite-expired', '/invite?token=demo-invite-owen', null],
  ['AS-SCR-001', 'invite-revoked', '/invite?token=demo-invite-martin-old', null],
  ['AS-SCR-001', 'invite-expiredjwt', '/invite?token=eyJhbGciOiJIUzI1NiJ9.eyJleHAiOjE2MDAwMDAwMDB9.x', null],
  ['DR-GLB-00', 'login', '/login', null],
  ['DR-GLB-00', 'unsigned-home', '/home', null],
  ['DR-GLB-13', 'signed-out', '/signed-out', null],
  ['DR-GLB-12', 'no-access', '/no-access', 'ppr'],
  ['DR-GLB-12', 'unknown-route', '/nowhere/at-all', 'pbe'],
  ['DR-ROOM-03', 'notgranted-ppr', '/home/dr-room-03', 'ppr'],
  ['DR-ROOM-06', 'notgranted-pit', '/fit/dr-room-06', 'pit'],
  ['DR-ROOM-06', 'notgranted-psp', '/fit/dr-room-06', 'psp'],
  ['DR-ROOM-07', 'notgranted-pbe', '/technical/dr-room-07', 'pbe'],
  ['DR-ROOM-13', 'notgranted-ppr', '/technical/dr-room-13', 'ppr'],
  ['DR-ROOM-11', 'notgranted-pbe', '/proposal/dr-room-11', 'pbe'],
  ['DR-ROOM-14', 'unbuilt', '/home/dr-room-14', 'pbe'],
  ['AREA', 'area-technical-ppr', '/technical', 'ppr'],
  ['AREA', 'area-fit-pit', '/fit', 'pit'],
];
const res = [];
const b = await chromium.launch();
for (const [w, h] of [[1440, 900], [390, 844]]) for (const [id, name, route, persona] of CASES) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 500 });
  const p = await ctx.newPage();
  const cons = [], failed = [], api = [];
  p.on('console', m => { if (m.type() === 'error') cons.push(m.text().slice(0, 300)); });
  p.on('pageerror', e => cons.push('pageerror: ' + String(e).slice(0, 300)));
  p.on('requestfailed', r => failed.push(`${r.method()} ${r.url()} ${r.failure()?.errorText}`));
  p.on('response', async r => { if (r.url().includes('/api/')) { let body = ''; try { body = (await r.text()).slice(0, 300); } catch {} api.push(`${r.status()} ${r.request().method()} ${r.url().replace(BASE, '')} ${body}`); if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); } });
  const url = BASE + route + (persona ? (route.includes('?') ? '&' : '?') + 'demoUser=' + persona : '');
  const t0 = Date.now();
  for (let i = 0; i < 3; i++) { try { await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 }); break; } catch {} }
  const dcl = Date.now() - t0;
  await p.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(3500);
  const info = await p.evaluate(() => ({ url: location.pathname + location.search, h1: [...document.querySelectorAll('h1')].map(x => x.innerText).join(' | '), text: document.body.innerText.slice(0, 4000), docScroll: document.documentElement.scrollWidth, iw: innerWidth,
    buttons: [...document.querySelectorAll('button, a[href]')].filter(e => e.offsetParent).map(e => (e.innerText || e.getAttribute('aria-label') || '').trim().slice(0, 50)).filter(Boolean).slice(0, 30) }));
  let vio = [];
  try { await p.addScriptTag({ content: axeSrc }); vio = (await p.evaluate(async () => (await axe.run(document, { resultTypes: ['violations'] })).violations)).map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map(n => n.target.join(' ')), summary: v.nodes[0]?.failureSummary?.slice(0, 250) })); } catch {}
  const shot = `${id}_${name}_${persona ? persona.toUpperCase() : 'NONE'}_${w}_light.png`;
  await p.screenshot({ path: SHOTS + shot, fullPage: true });
  res.push({ id, name, route, persona, width: w, ...info, overflow: info.docScroll > info.iw + 1, console: cons, failed, api, axe: vio, dclMs: dcl, screenshot: 'evidence/screenshots/room/' + shot });
  console.log(w, id, name, '->', info.url, '|', info.h1, '| cons', cons.length, '| axe', vio.map(v => v.id + ':' + v.impact).join(','));
  await ctx.close();
}
// OS dark with no saved theme: does the room follow the OS?
{
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
  const p = await ctx.newPage();
  await p.goto(BASE + '/home?demoUser=pbe', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(4000);
  const t = await p.evaluate(() => ({ dataTheme: document.documentElement.getAttribute('data-theme'), bg: getComputedStyle(document.body).backgroundColor }));
  await p.screenshot({ path: SHOTS + 'DR-ROOM-01_PBE_1440_osdark-nosaved.png' });
  // open user menu to find the theme control
  const menuBtn = p.locator('header button').filter({ hasText: /HC|Harriet/ }).first();
  let themeMenu = null;
  try { await menuBtn.click({ timeout: 3000 }); await p.waitForTimeout(800); themeMenu = await p.evaluate(() => [...document.querySelectorAll('[role=menu] *, [role=menuitemradio], [role=menuitem]')].map(e => e.innerText.trim()).filter(Boolean).slice(0, 30)); await p.screenshot({ path: SHOTS + 'DR-GLB-00_usermenu_PBE_1440_light.png' }); } catch (e) { themeMenu = 'menu not opened: ' + String(e).slice(0, 100); }
  res.push({ id: 'THEME', name: 'os-dark-no-saved-theme', ...t, themeMenu });
  console.log('OS dark', t, themeMenu);
  // Help panel content as a guest
  await p.keyboard.press('Escape');
  const helpBtn = p.locator('header button[aria-label*="elp" i], header button:has-text("Help")').first();
  let help = null;
  try { await helpBtn.click({ timeout: 3000 }); await p.waitForTimeout(1000); help = await p.evaluate(() => (document.querySelector('wc-right-panel, [data-testid="DR-GLB-06"], aside')?.innerText || '').slice(0, 2000)); await p.screenshot({ path: SHOTS + 'DR-GLB-06_help_PBE_1440_light.png' }); } catch (e) { help = 'help not opened: ' + String(e).slice(0, 100); }
  res.push({ id: 'DR-GLB-06', name: 'help-panel-home-pbe', help });
  console.log('HELP', help);
  await ctx.close();
}
await b.close();
fs.writeFileSync(ROOT + 'evidence/runtime/room_edges.json', JSON.stringify(res, null, 1));
