// RUN-ROOM: accessible names on the brand hex fields (DR-ROOM-06) and stage markers (DR-ROOM-12). Read-only.
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire('D:/WealthForce-Local/workbench/package.json');
const { chromium } = require('playwright');
const b = await chromium.launch();
const out = {};
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await p.goto('http://127.0.0.1:4321/fit/dr-room-06?demoUser=pbe', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(4500);
out.brandInputs = await p.evaluate(() => [...document.querySelectorAll('main input')].map(e => ({ type: e.type, id: e.id, aria: e.getAttribute('aria-label'), labelledby: e.getAttribute('aria-labelledby'), labels: [...(e.labels || [])].map(l => l.innerText.trim()), title: e.title, value: e.value })));
const snap = await p.locator('main').ariaSnapshot().catch(e => String(e));
out.brandAria = snap.slice(0, 2500);
await p.goto('http://127.0.0.1:4321/technical/dr-room-12?demoUser=pbe', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(4500);
out.sandboxAria = (await p.locator('main').ariaSnapshot().catch(e => String(e))).slice(0, 2500);
await b.close();
fs.writeFileSync('D:/Microsite/Deal_Studio/assessment/ux-excellence/evidence/accessibility/names_room.json', JSON.stringify(out, null, 1));
console.log(JSON.stringify(out.brandInputs, null, 1)); console.log(out.brandAria.slice(0, 1500)); console.log(out.sandboxAria.slice(0, 1800));
