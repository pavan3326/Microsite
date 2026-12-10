// RUN-ROOM shell probes: user menu (theme, switch user), help panel, signed-out Sign in target. Read-only.
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire('D:/WealthForce-Local/workbench/package.json');
const { chromium } = require('playwright');
const ROOT = 'D:/Microsite/Deal_Studio/assessment/ux-excellence/';
const SHOTS = ROOT + 'evidence/screenshots/room/';
const BASE = 'http://127.0.0.1:4321';
const res = {};
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
await p.goto(BASE + '/fit/dr-room-04?demoUser=pbe', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(4500);
res.headerButtons = await p.evaluate(() => [...document.querySelectorAll('button')].filter(e => e.offsetParent && !e.closest('main')).map(e => ({ text: e.innerText.trim().replace(/\s+/g, ' ').slice(0, 50), aria: e.getAttribute('aria-label'), testid: e.getAttribute('data-testid') })));
// help
await p.getByRole('button', { name: /^Help/ }).first().click();
await p.waitForTimeout(1200);
res.help = await p.evaluate(() => { const e = document.querySelector('wc-right-panel'); return e ? e.innerText.slice(0, 2500) : null; });
await p.screenshot({ path: SHOTS + 'DR-GLB-06_help_PBE_1440_light.png' });
await p.keyboard.press('Escape'); await p.waitForTimeout(500);
// user menu
await p.getByRole('button', { name: /Harriet Cole/ }).first().click();
await p.waitForTimeout(1000);
res.userMenu = await p.evaluate(() => { const m = document.querySelector('[role=menu], .cdk-overlay-pane, wc-user-menu, [class*=user-menu]'); return m ? m.innerText.slice(0, 1500) : document.body.innerText.slice(0, 300); });
await p.screenshot({ path: SHOTS + 'DR-GLB-00_usermenu_PBE_1440_light.png' });
await p.keyboard.press('Escape');
await ctx.close();
// signed-out: where does Sign in go
const c2 = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p2 = await c2.newPage();
await p2.goto(BASE + '/signed-out', { waitUntil: 'domcontentloaded' }); await p2.waitForTimeout(3000);
await p2.getByRole('button', { name: 'Sign in' }).or(p2.getByRole('link', { name: 'Sign in' })).first().click();
await p2.waitForTimeout(3500);
res.signedOutSignInGoesTo = p2.url();
res.signedOutTargetH1 = await p2.evaluate(() => [...document.querySelectorAll('h1')].map(h => h.innerText).join(' | '));
await p2.screenshot({ path: SHOTS + 'DR-GLB-13_signin-target_NONE_1440_light.png' });
await c2.close();
await b.close();
fs.writeFileSync(ROOT + 'evidence/runtime/room_shell.json', JSON.stringify(res, null, 1));
console.log(JSON.stringify(res, null, 1));
