// RUN-ROOM sweep: every built Deal Room screen x granted prospect persona x 2 widths x 2 themes. Read-only.
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire('D:/WealthForce-Local/workbench/package.json');
const { chromium } = require('playwright');
const axeSrc = fs.readFileSync(require.resolve('axe-core').replace(/axe\.js$/, 'axe.min.js'), 'utf8');
const ROOT = 'D:/Microsite/Deal_Studio/assessment/ux-excellence/';
const SHOTS = ROOT + 'evidence/screenshots/room/';
const BASE = 'http://127.0.0.1:4321';
const SCREENS = [
  ['DR-ROOM-01', '/home', ['pbe','psp','pit','ppr']],
  ['DR-ROOM-02', '/home/dr-room-02', ['pbe','psp']],
  ['DR-ROOM-03', '/home/dr-room-03', ['pbe']],
  ['DR-ROOM-04', '/fit/dr-room-04', ['pbe','pit','psp']],
  ['DR-ROOM-05', '/fit/dr-room-05', ['pbe','psp']],
  ['DR-ROOM-06', '/fit/dr-room-06', ['pbe']],
  ['DR-ROOM-07', '/technical/dr-room-07', ['pit','psp']],
  ['DR-ROOM-08', '/technical/dr-room-08', ['pit','ppr']],
  ['DR-ROOM-09', '/conversation/dr-room-09', ['pbe','pit','psp','ppr']],
  ['DR-ROOM-10', '/conversation/dr-room-10', ['psp','pbe']],
  ['DR-ROOM-11', '/proposal/dr-room-11', ['psp','ppr','pit']],
  ['DR-ROOM-12', '/technical/dr-room-12', ['pbe','pit']],
  ['DR-ROOM-13', '/technical/dr-room-13', ['pbe','pit']],
];
const ONLY = process.argv[2];
const WIDTHS = [[1440,900],[390,844]];
const THEMES = ['light','dark'];
const INTERNAL = /DR-ROOM-\d+|DR-GLB|DS-[A-Z]{3}-\d+|\bROOM-\d{4}\b|\(assisted\)|internal|\bSOCK\b|\bmock\b|tenant|undefined|\bnull\b|NaN|\{\{|TODO|lorem|stub|fixture|\bSEL\b|\bPBE\b|\bPIT\b|\bPSP\b|\bPPR\b|score|win prob|engagement|DR-G-/gi;
const out = [], axeAll = [], perf = [];
const b = await chromium.launch();
for (const [id, route, personas] of SCREENS) {
  if (ONLY && id !== ONLY) continue;
  for (const persona of personas) for (const [w,h] of WIDTHS) for (const theme of THEMES) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: theme, isMobile: w < 500, hasTouch: w < 500 });
    if (theme === 'dark') await ctx.addInitScript(() => { try { localStorage.setItem('dr.theme.v1', 'dark'); } catch {} });
    const p = await ctx.newPage();
    const cons = [], failed = [];
    p.on('console', m => { if (m.type() === 'error') cons.push(m.text().slice(0, 300)); });
    p.on('pageerror', e => cons.push('pageerror: ' + String(e).slice(0, 300)));
    p.on('requestfailed', r => failed.push(`${r.request ? '' : ''}${r.method()} ${r.url()} ${r.failure()?.errorText}`));
    p.on('response', r => { if (r.status() >= 400) failed.push(`${r.status()} ${r.request().method()} ${r.url()}`); });
    const url = `${BASE}${route}?demoUser=${persona}`;
    let ok = false, dcl = null, idle = null, err = null;
    for (let i = 0; i < 3 && !ok; i++) {
      try {
        const t0 = Date.now();
        await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        dcl = Date.now() - t0;
        await p.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
        idle = Date.now() - t0;
        ok = true;
      } catch (e) { err = String(e).slice(0, 200); }
    }
    await p.waitForTimeout(3000);
    const nav = await p.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; return n ? { dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd) } : null; }).catch(() => null);
    const info = await p.evaluate(() => {
      const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
      const iw = window.innerWidth;
      const over = [];
      for (const el of document.querySelectorAll('main *')) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > iw + 1 && vis(el)) {
          let anc = el.parentElement, clipped = false;
          while (anc && anc !== document.body) { const ov = getComputedStyle(anc).overflowX; if (ov === 'auto' || ov === 'scroll' || ov === 'hidden') { clipped = true; break; } anc = anc.parentElement; }
          if (!clipped) over.push((el.tagName + '.' + (el.className?.toString?.() || '').split(' ')[0] + ' r=' + Math.round(r.right)).slice(0, 80));
        }
      }
      const controls = [...document.querySelectorAll('main button, main a[href], main input, main select, main textarea, main [role=button], main [role=tab], main [role=switch], main [role=checkbox]')].filter(vis).map(el => ({
        tag: el.tagName.toLowerCase(), type: el.getAttribute('type') || el.getAttribute('role') || '',
        label: (el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || el.value || '').trim().replace(/\s+/g, ' ').slice(0, 60),
        disabled: el.disabled || el.getAttribute('aria-disabled') === 'true', readonly: el.readOnly || false,
        describedby: el.getAttribute('aria-describedby') ? (document.getElementById(el.getAttribute('aria-describedby'))?.innerText || '').slice(0, 120) : '',
        title: el.getAttribute('title') || '' }));
      const banners = [...document.querySelectorAll('main [role=status], main [role=alert], main wc-banner, main .wc-banner, main [class*=banner], main [class*=readonly], main [class*=read-only], main [class*=notice]')].filter(vis).map(e => e.innerText.trim().replace(/\s+/g, ' ').slice(0, 200)).filter(Boolean);
      const main = document.querySelector('main');
      return {
        url: location.pathname + location.search, title: document.title,
        h1: [...document.querySelectorAll('h1')].map(h => h.innerText.trim()).join(' | '),
        theme: document.documentElement.getAttribute('data-theme'),
        bodyBg: getComputedStyle(document.body).backgroundColor,
        docScroll: document.documentElement.scrollWidth, iw,
        overflowEls: [...new Set(over)].slice(0, 8),
        controls, banners: [...new Set(banners)].slice(0, 6),
        text: (main || document.body).innerText.slice(0, 20000),
        nav: [...document.querySelectorAll('nav a, [role=navigation] a')].filter(vis).map(a => a.innerText.trim()).filter(Boolean),
      };
    }).catch(e => ({ error: String(e) }));
    const internal = [...new Set(((info.text || '').match(INTERNAL) || []))];
    let axe = { violations: [] };
    try { await p.addScriptTag({ content: axeSrc }); axe = await p.evaluate(async () => await axe.run(document, { resultTypes: ['violations'] })); } catch (e) { axe = { error: String(e), violations: [] }; }
    const vio = axe.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, targets: v.nodes.slice(0, 4).map(n => n.target.join(' ')), summary: v.nodes[0]?.failureSummary?.slice(0, 300) }));
    const shot = `${id}_${persona.toUpperCase()}_${w}_${theme}.png`;
    await p.screenshot({ path: SHOTS + shot, fullPage: true }).catch(() => {});
    const rec = { screen: id, persona: persona.toUpperCase(), width: w, theme, route, ok: ok && !info.error, err, finalUrl: info.url, h1: info.h1, dataTheme: info.theme, bodyBg: info.bodyBg,
      console: cons, failed, dclMs: dcl, idleMs: idle, nav, overflow: info.docScroll > info.iw + 1, docScroll: info.docScroll, overflowEls: info.overflowEls,
      controls: info.controls, banners: info.banners, internal, navItems: info.nav, textLen: (info.text || '').length, text: info.text, screenshot: 'evidence/screenshots/room/' + shot };
    out.push(rec);
    axeAll.push({ screen: id, persona: rec.persona, width: w, theme, violations: vio });
    perf.push({ screen: id, persona: rec.persona, width: w, theme, gotoDomContentLoadedMs: dcl, networkIdleMs: idle, navTiming: nav });
    console.log(id, rec.persona, w, theme, rec.finalUrl, 'h1=', rec.h1, 'cons', cons.length, 'fail', failed.length, 'axe', vio.map(v => v.id + ':' + v.impact).join(','), 'ovf', rec.overflow, dcl, idle);
    await ctx.close();
  }
}
await b.close();
const tag = ONLY || 'all';
fs.writeFileSync(ROOT + `evidence/runtime/room_sweep_${tag}.json`, JSON.stringify(out, null, 1));
fs.writeFileSync(ROOT + `evidence/accessibility/axe_room${ONLY ? '_' + tag : ''}.json`, JSON.stringify(axeAll, null, 1));
fs.writeFileSync(ROOT + `evidence/performance/load_room${ONLY ? '_' + tag : ''}.json`, JSON.stringify(perf, null, 1));
