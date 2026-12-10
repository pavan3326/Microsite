// RUN-ROOM: single-key "G then P" (Go to Proposal) as PBE, who has no proposal page. Read-only.
import { createRequire } from 'module';
const require = createRequire('D:/WealthForce-Local/workbench/package.json');
const { chromium } = require('playwright');
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await p.goto('http://127.0.0.1:4321/home?demoUser=pbe', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(4500);
await p.mouse.click(700, 500);
await p.keyboard.press('g'); await p.keyboard.press('p'); await p.waitForTimeout(2500);
console.log('after G P as PBE:', p.url(), await p.evaluate(() => [...document.querySelectorAll('h1')].map(h => h.innerText).join('|')));
await p.screenshot({ path: 'D:/Microsite/Deal_Studio/assessment/ux-excellence/evidence/screenshots/room/DR-GLB-12_shortcut-GP_PBE_1440_light.png' });
await b.close();
