// RUN-ROOM: focus look on the question box (DR-ROOM-09) and the boot call sequence. Read-only, nothing typed or sent.
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire('D:/WealthForce-Local/workbench/package.json');
const { chromium } = require('playwright');
const b = await chromium.launch();
const out = {};
for (const theme of ['light', 'dark']) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  if (theme === 'dark') await ctx.addInitScript(() => localStorage.setItem('dr.theme.v1', 'dark'));
  const p = await ctx.newPage();
  const seq = [];
  p.on('request', r => { if (r.url().includes('/api/')) seq.push(`REQ ${r.method()} ${r.url().split('/api/ds/v1')[1]}`); });
  p.on('requestfailed', r => seq.push(`FAIL ${r.url().split('/api/ds/v1')[1]} ${r.failure()?.errorText}`));
  p.on('framenavigated', f => { if (f === p.mainFrame()) seq.push('NAV ' + f.url()); });
  await p.goto('http://127.0.0.1:4321/conversation/dr-room-09?demoUser=psp', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(4500);
  out['seq_' + theme] = seq.slice();
  const ta = p.locator('main textarea').first();
  const before = await ta.evaluate(e => { const s = getComputedStyle(e); return { border: s.borderColor + ' ' + s.borderWidth, outline: s.outlineStyle + ' ' + s.outlineWidth, shadow: s.boxShadow, label: e.labels?.[0]?.innerText || e.getAttribute('aria-label') }; });
  await ta.focus(); await p.waitForTimeout(300);
  const after = await ta.evaluate(e => { const s = getComputedStyle(e); return { border: s.borderColor + ' ' + s.borderWidth, outline: s.outlineStyle + ' ' + s.outlineWidth, shadow: s.boxShadow, focusVisible: e.matches(':focus-visible') }; });
  const box = await ta.boundingBox();
  await p.screenshot({ path: `D:/Microsite/Deal_Studio/assessment/ux-excellence/evidence/screenshots/room/DR-ROOM-09_PSP_1440_${theme}_textarea-focus.png`, clip: { x: box.x - 30, y: box.y - 60, width: box.width + 60, height: box.height + 120 } });
  out['textarea_' + theme] = { before, after };
  await ctx.close();
}
await b.close();
fs.writeFileSync('D:/Microsite/Deal_Studio/assessment/ux-excellence/evidence/accessibility/focus_question_box.json', JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
