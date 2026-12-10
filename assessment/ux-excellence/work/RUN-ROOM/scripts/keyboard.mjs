// RUN-ROOM keyboard-only walk: home + three task screens. Tab order, focus visibility, skip link, dialogs. No submits.
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire('D:/WealthForce-Local/workbench/package.json');
const { chromium } = require('playwright');
const ROOT = 'D:/Microsite/Deal_Studio/assessment/ux-excellence/';
const SHOTS = ROOT + 'evidence/screenshots/room/';
const BASE = 'http://127.0.0.1:4321';
const WALKS = [
  ['DR-ROOM-01', '/home', 'pbe'],
  ['DR-ROOM-05', '/fit/dr-room-05', 'pbe'],
  ['DR-ROOM-07', '/technical/dr-room-07', 'pit'],
  ['DR-ROOM-09', '/conversation/dr-room-09', 'psp'],
  ['DR-ROOM-11', '/proposal/dr-room-11', 'psp'],
];
const res = [];
const b = await chromium.launch();
for (const [id, route, persona] of WALKS) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.goto(`${BASE}${route}?demoUser=${persona}`, { waitUntil: 'domcontentloaded' });
  await p.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(3500);
  // start from the top of the document
  await p.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
  await p.mouse.click(1, 1).catch(() => {});
  const stops = [];
  for (let i = 0; i < 70; i++) {
    await p.keyboard.press('Tab');
    await p.waitForTimeout(60);
    const s = await p.evaluate(() => {
      const e = document.activeElement; if (!e || e === document.body) return null;
      const cs = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none');
      const inMain = !!e.closest('main'), inHeader = !!e.closest('header'), inNav = !!e.closest('nav, [role=navigation]');
      return { tag: e.tagName.toLowerCase(), label: (e.getAttribute('aria-label') || e.innerText || e.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 50),
        ring, outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`, shadow: cs.boxShadow.slice(0, 60), region: inMain ? 'main' : inHeader ? 'header' : inNav ? 'nav' : 'other',
        visible: r.width > 0 && r.height > 0 && r.bottom > -1 && r.top < innerHeight + 2000, y: Math.round(r.top + scrollY) };
    });
    stops.push(s);
    if (i === 0) await p.screenshot({ path: SHOTS + `${id}_${persona.toUpperCase()}_1440_light_kbd-first-tab.png` });
    if (i === 6) await p.screenshot({ path: SHOTS + `${id}_${persona.toUpperCase()}_1440_light_kbd-tab7.png` });
  }
  // skip link: reload, Tab once, Enter, then report where focus lands
  await p.reload({ waitUntil: 'domcontentloaded' }); await p.waitForTimeout(3500);
  await p.mouse.click(1, 1).catch(() => {});
  await p.keyboard.press('Tab');
  const first = await p.evaluate(() => ({ text: document.activeElement?.innerText?.trim(), href: document.activeElement?.getAttribute('href') }));
  await p.keyboard.press('Enter'); await p.waitForTimeout(400);
  const afterSkip = await p.evaluate(() => { const e = document.activeElement; return { tag: e?.tagName, id: e?.id, inMain: !!e?.closest('main'), label: (e?.innerText || '').trim().slice(0, 40) }; });
  await p.keyboard.press('Tab');
  const nextAfterSkip = await p.evaluate(() => { const e = document.activeElement; return { tag: e?.tagName, inMain: !!e?.closest('main'), label: (e?.getAttribute('aria-label') || e?.innerText || '').trim().slice(0, 40) }; });
  // Help panel via keyboard (the room's only dialog-like surface): find the header Help button, focus it, Enter, check focus moves and Escape returns.
  let dialog = null;
  try {
    const helpBtn = p.locator('button[aria-label="Help"]').first();
    await helpBtn.focus({ timeout: 3000 });
    await p.keyboard.press('Enter'); await p.waitForTimeout(800);
    const inside = await p.evaluate(() => { const e = document.activeElement; return { tag: e?.tagName, label: (e?.getAttribute('aria-label') || e?.innerText || '').trim().slice(0, 40), inPanel: !!e?.closest('wc-right-panel, aside, [role=dialog], [role=complementary]') }; });
    const roles = await p.evaluate(() => [...document.querySelectorAll('[role=dialog], aside, wc-right-panel')].map(e => e.tagName + ' role=' + e.getAttribute('role') + ' modal=' + e.getAttribute('aria-modal')));
    await p.screenshot({ path: SHOTS + `${id}_${persona.toUpperCase()}_1440_light_kbd-help.png` });
    await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    const back = await p.evaluate(() => { const e = document.activeElement; return { tag: e?.tagName, label: (e?.getAttribute('aria-label') || e?.innerText || '').trim().slice(0, 40), panelOpen: !!document.querySelector('wc-right-panel') }; });
    dialog = { inside, roles, afterEscape: back };
  } catch (e) { dialog = { error: String(e).slice(0, 150) }; }
  const valid = stops.filter(Boolean);
  const noRing = valid.filter(s => !s.ring);
  res.push({ screen: id, persona: persona.toUpperCase(), firstTab: first, afterSkip, nextAfterSkip, stops, stopsCount: valid.length, noRingCount: noRing.length, noRing: noRing.slice(0, 10), dialog });
  console.log(id, persona, 'first', JSON.stringify(first), 'skip->', JSON.stringify(afterSkip), 'next', JSON.stringify(nextAfterSkip), 'noRing', noRing.length, '/', valid.length, 'dialog', JSON.stringify(dialog).slice(0, 300));
  await ctx.close();
}
await b.close();
fs.writeFileSync(ROOT + 'evidence/accessibility/keyboard_room.json', JSON.stringify(res, null, 1));
