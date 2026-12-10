import fs from 'fs';
import {chromium,gotoRetry,shotPath,rel,BASE,ROOT} from './lib.mjs';
const ids=['DS-HOM-01','DS-SEL-01','DS-BID-04','DS-DSK-02','DS-KNW-06','DS-ADM-01','DS-LDR-01','DS-STU-02'];
const all=JSON.parse(fs.readFileSync('screens.json','utf8')); const S=id=>all.find(s=>s.screen===id);
const out=`${ROOT}/work/RUN-VISUAL/scripts/kbd2.jsonl`; fs.writeFileSync(out,'');
const b=await chromium.launch();
const act=p=>p.evaluate(()=>{const e=document.activeElement; return e?{tag:e.tagName,testid:e.getAttribute('data-testid'),label:(e.getAttribute('aria-label')||e.innerText||'').trim().slice(0,40),inMain:!!e.closest('main'),id:e.id}:null;});
for(const id of ids){ const s=S(id); const c=await b.newContext({viewport:{width:1440,height:900}}); const p=await c.newPage(); const rec={screen:id,persona:s.persona,test:'skip-link'};
  try{ await gotoRetry(p,BASE+s.url); await p.waitForTimeout(3500);
    await p.keyboard.press('Tab'); await p.waitForTimeout(200); rec.firstTab=await act(p);
    const sp=shotPath(s.area,id+'_firsttab',s.persona,1440,'light'); await p.screenshot({path:sp,clip:{x:0,y:0,width:1440,height:200}}); rec.shot=rel(sp);
    await p.keyboard.press('Enter'); await p.waitForTimeout(500); rec.afterEnter=await act(p);
    await p.keyboard.press('Tab'); await p.waitForTimeout(200); rec.nextAfterSkip=await act(p);
  }catch(e){rec.error=String(e).slice(0,200);}
  fs.appendFileSync(out,JSON.stringify(rec)+'\n'); console.log(JSON.stringify(rec)); await c.close(); }
// user menu: open with keyboard, Escape, focus return
for(const [id,w] of [['DS-HOM-01',1440]]){ const s=S(id); const c=await b.newContext({viewport:{width:w,height:900}}); const p=await c.newPage(); const rec={screen:id,test:'user-menu-escape'};
  try{ await gotoRetry(p,BASE+s.url); await p.waitForTimeout(3500); const t=p.locator('[data-testid="PP-GLB-07__trigger"]'); await t.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(700);
    rec.open=await p.locator('[data-testid="PP-GLB-07__menu"]').count(); rec.focusOpen=await act(p); await p.keyboard.press('ArrowDown'); await p.waitForTimeout(200); rec.focusArrow=await act(p);
    await p.keyboard.press('Escape'); await p.waitForTimeout(600); rec.openAfterEsc=await p.locator('[data-testid="PP-GLB-07__menu"]').count(); rec.returned=await t.evaluate(e=>e===document.activeElement);
  }catch(e){rec.error=String(e).slice(0,200);}
  fs.appendFileSync(out,JSON.stringify(rec)+'\n'); console.log(JSON.stringify(rec)); await c.close(); }
// 390 bottom-nav More sheet
{ const s=S('DS-SEL-01'); const c=await b.newContext({viewport:{width:390,height:844},hasTouch:true}); const p=await c.newPage(); const rec={screen:'DS-SEL-01',test:'bottom-more-390'};
  try{ await gotoRetry(p,BASE+s.url); await p.waitForTimeout(3500); const t=p.locator('[data-testid="PP-GLB-01__bottom-more"]'); await t.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(1200);
    rec.dialog=await p.evaluate(()=>{const d=[...document.querySelectorAll('[role=dialog]')].pop(); return d?{modal:d.getAttribute('aria-modal'),label:d.getAttribute('aria-label')||d.getAttribute('aria-labelledby'),contains:d.contains(document.activeElement)}:null;});
    const sp=shotPath('sales','DS-SEL-01_overlay_more',s.persona,390,'light'); await p.screenshot({path:sp}); rec.shot=rel(sp);
    let esc=0; for(let i=0;i<30;i++){ await p.keyboard.press('Tab'); await p.waitForTimeout(60); const ins=await p.evaluate(()=>{const d=[...document.querySelectorAll('[role=dialog]')].pop(); return !!(d&&d.contains(document.activeElement));}); if(!ins) esc++; } rec.tabsEscapedOutOf30=esc;
    await p.keyboard.press('Escape'); await p.waitForTimeout(800); rec.dialogAfterEsc=await p.locator('[role=dialog]').count(); rec.returned=await t.evaluate(e=>e===document.activeElement).catch(()=>false); rec.focusAfter=await act(p);
  }catch(e){rec.error=String(e).slice(0,200);}
  fs.appendFileSync(out,JSON.stringify(rec)+'\n'); console.log(JSON.stringify(rec)); await c.close(); }
await b.close();
