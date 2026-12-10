import fs from 'fs';
import {chromium,gotoRetry,shotPath,rel,BASE,ROOT} from './lib.mjs';
const ids=['DS-HOM-01','DS-SEL-01','DS-BID-04','DS-DSK-02','DS-KNW-06','DS-ADM-01','DS-LDR-01','DS-STU-02'];
const all=JSON.parse(fs.readFileSync('screens.json','utf8'));
const screens=ids.map(i=>all.find(s=>s.screen===i));
const out=`${ROOT}/work/RUN-VISUAL/scripts/kbd.jsonl`; fs.writeFileSync(out,'');
const b=await chromium.launch();
const focusInfo=p=>p.evaluate(()=>{const e=document.activeElement; if(!e||e===document.body) return {tag:'BODY'};
  const r=e.getBoundingClientRect(); const s=getComputedStyle(e);
  const ow=parseFloat(s.outlineWidth)||0; const ring=(s.outlineStyle!=='none'&&ow>0)||(s.boxShadow&&s.boxShadow!=='none');
  let fv=false; try{fv=e.matches(':focus-visible')}catch{}
  const region=e.closest('header')?'header':e.closest('nav,[role=navigation]')?'nav':e.closest('main')?'main':e.closest('[role=dialog],.cdk-overlay-pane')?'overlay':'other';
  return {tag:e.tagName, label:(e.getAttribute('aria-label')||e.innerText||e.getAttribute('placeholder')||e.id||'').trim().replace(/\s+/g,' ').slice(0,50), x:Math.round(r.left), y:Math.round(r.top+scrollY), w:Math.round(r.width), h:Math.round(r.height), inView:r.top>=0&&r.bottom<=innerHeight, ring, outline:s.outlineStyle+' '+s.outlineWidth+' '+s.outlineColor, shadow:(s.boxShadow||'').slice(0,60), focusVisible:fv, region};});
async function stops(p,n){ const seq=[]; for(let i=0;i<n;i++){ await p.keyboard.press('Tab'); await p.waitForTimeout(120); seq.push(await focusInfo(p)); } return seq; }
for(const s of screens){
  const c=await b.newContext({viewport:{width:1440,height:900}}); const p=await c.newPage();
  const rec={screen:s.screen,persona:s.persona,url:s.url};
  try{ await gotoRetry(p,BASE+s.url); await p.waitForTimeout(3500);
    await p.evaluate(()=>{document.activeElement?.blur(); window.scrollTo(0,0);});
    await p.mouse.click(1,1).catch(()=>{});
    await p.evaluate(()=>{ (document.activeElement)?.blur?.(); });
    rec.start=await focusInfo(p);
    const seq=await stops(p,25); rec.stops=seq;
    // screenshot with focus on stop 25 and on first main stop
    const sp=shotPath(s.area,s.screen+'_focus25',s.persona,1440,'light'); await p.screenshot({path:sp}); rec.shot=rel(sp);
    // order heuristics: backward vertical jumps within the same region
    let back=0; const notes=[];
    for(let i=1;i<seq.length;i++){ const a=seq[i-1],z=seq[i]; if(a.region===z.region&&z.y<a.y-40&&!(z.region==='main'&&z.x>a.x+200)){back++; notes.push(`${i}:${a.label}->${z.label}`);} }
    const regs=seq.map(x=>x.region); const regionChanges=regs.filter((r,i)=>i&&r!==regs[i-1]).length;
    rec.summary={visible:seq.filter(x=>x.tag!=='BODY'&&x.ring).length, noRing:seq.filter(x=>x.tag!=='BODY'&&!x.ring).map(x=>x.label).slice(0,8), body:seq.filter(x=>x.tag==='BODY').length, firstStop:seq[0]?.label, backwardJumps:back, backNotes:notes.slice(0,5), regionChanges, firstMainStop:seq.findIndex(x=>x.region==='main')+1, offscreen:seq.filter(x=>!x.inView).length};
  }catch(e){rec.error=String(e).slice(0,200);}
  fs.appendFileSync(out,JSON.stringify(rec)+'\n'); console.log(s.screen,JSON.stringify(rec.summary));
  await c.close();
}
// ---- overlays: focus move, trap, escape return
async function overlayTest(name,s,width,openSel,dialogSel){
  const c=await b.newContext({viewport:{width,height:width<500?844:900},hasTouch:width<500}); const p=await c.newPage();
  const rec={overlay:name,screen:s.screen,persona:s.persona,width};
  try{ await gotoRetry(p,BASE+s.url); await p.waitForTimeout(3500);
    const trig=p.locator(openSel).first(); await trig.focus(); rec.triggerLabel=(await trig.innerText().catch(()=>'')).trim().slice(0,40);
    await p.keyboard.press('Enter'); await p.waitForTimeout(1500);
    rec.dialogPresent=await p.locator(dialogSel).count();
    rec.dialogRole=await p.evaluate(sel=>{const d=document.querySelector(sel); return d?{role:d.getAttribute('role'),modal:d.getAttribute('aria-modal'),label:d.getAttribute('aria-label')||d.getAttribute('aria-labelledby')}:null;},dialogSel);
    rec.focusAfterOpen=await focusInfo(p);
    rec.focusInside=await p.evaluate(sel=>{const d=document.querySelector(sel); return !!(d&&d.contains(document.activeElement));},dialogSel);
    const sp=shotPath(s.area,s.screen+'_overlay_'+name,s.persona,width,'light'); await p.screenshot({path:sp}); rec.shot=rel(sp);
    let escaped=0; const labels=[];
    for(let i=0;i<30;i++){ await p.keyboard.press('Tab'); await p.waitForTimeout(80); const ins=await p.evaluate(sel=>{const d=document.querySelector(sel); return !!(d&&d.contains(document.activeElement));},dialogSel); if(!ins) escaped++; if(i<12) labels.push((await focusInfo(p)).label); }
    rec.tabsEscapedOutOf30=escaped; rec.tabLabels=labels;
    await p.keyboard.press('Escape'); await p.waitForTimeout(1000);
    rec.dialogAfterEsc=await p.locator(dialogSel).count();
    rec.focusAfterClose=await focusInfo(p);
    rec.returnedToTrigger=await trig.evaluate(e=>e===document.activeElement).catch(()=>false);
  }catch(e){rec.error=String(e).slice(0,250);}
  fs.appendFileSync(out,JSON.stringify(rec)+'\n'); console.log('overlay',name,JSON.stringify({p:rec.dialogPresent,inside:rec.focusInside,esc:rec.tabsEscapedOutOf30,closed:rec.dialogAfterEsc,ret:rec.returnedToTrigger,err:rec.error}));
  await c.close();
}
const S=id=>all.find(s=>s.screen===id);
await overlayTest('person-panel',S('DS-ADM-01'),1440,'[data-testid^="DS-ADM-01__open-"]','[role=dialog]');
await overlayTest('line-panel',S('DS-ADM-11'),1440,'[data-testid^="DS-ADM-11__open-"]','[role=dialog]');
await overlayTest('user-menu',S('DS-HOM-01'),1440,'[data-testid="PP-GLB-07__trigger"]','[data-testid="PP-GLB-07__menu"]');
await overlayTest('nav-drawer',S('DS-SEL-01'),390,'[data-testid="PP-GLB-01__hamburger"]','[role=dialog]');
await b.close();
