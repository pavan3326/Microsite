// RUN-ROOM: skip link from a fresh load (no mouse), and Escape on the help panel. Read-only.
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire('D:/WealthForce-Local/workbench/package.json');
const { chromium } = require('playwright');
const out = [];
const b = await chromium.launch();
for (const [route, who] of [['/home', 'pbe'], ['/fit/dr-room-05', 'pbe'], ['/technical/dr-room-07', 'pit'], ['/conversation/dr-room-09', 'psp']]) {
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await p.goto(`http://127.0.0.1:4321${route}?demoUser=${who}`, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(4500);
  const start = await p.evaluate(() => ({ tag: document.activeElement?.tagName, text: (document.activeElement?.innerText || '').slice(0, 40) }));
  await p.keyboard.press('Tab');
  const first = await p.evaluate(() => { const e = document.activeElement; const r = e.getBoundingClientRect(); return { tag: e.tagName, text: e.innerText?.trim().slice(0, 40), visible: r.top >= 0 && r.top < innerHeight && r.width > 2 }; });
  await p.screenshot({ path: `D:/Microsite/Deal_Studio/assessment/ux-excellence/evidence/screenshots/room/skiplink_${who.toUpperCase()}_${route.split('/').pop()}_1440_light.png` });
  await p.keyboard.press('Enter'); await p.waitForTimeout(400);
  const afterEnter = await p.evaluate(() => { const e = document.activeElement; return { tag: e.tagName, id: e.id, inMain: !!e.closest('main') || e.tagName === 'MAIN', text: (e.innerText || '').trim().slice(0, 40) }; });
  await p.keyboard.press('Tab');
  const next = await p.evaluate(() => { const e = document.activeElement; return { tag: e.tagName, inMain: !!e.closest('main'), text: (e.getAttribute('aria-label') || e.innerText || '').trim().slice(0, 40) }; });
  // Help panel then Escape, then the close button
  await p.locator('button[aria-label="Help"]').first().click(); await p.waitForTimeout(800);
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  const openAfterEsc = await p.evaluate(() => !!document.querySelector('wc-right-panel'));
  const closeBtn = await p.evaluate(() => [...(document.querySelector('wc-right-panel')?.querySelectorAll('button') || [])].map(x => x.getAttribute('aria-label') || x.innerText.trim()).slice(0, 5));
  out.push({ route, who, start, first, afterEnter, next, helpOpenAfterEscape: openAfterEsc, helpPanelButtons: closeBtn });
  console.log(JSON.stringify(out.at(-1)));
  await p.context().close();
}
await b.close();
fs.writeFileSync('D:/Microsite/Deal_Studio/assessment/ux-excellence/evidence/accessibility/skiplink_room.json', JSON.stringify(out, null, 1));
