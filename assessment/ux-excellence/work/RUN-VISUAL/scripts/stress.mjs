import fs from 'fs';
import {chromium,gotoRetry,shotPath,rel,overflow,BASE,ROOT} from './lib.mjs';
const ids=['DS-SEL-01','DS-ADM-01','DS-KNW-06','DS-LDR-01','DS-BID-04'];
const all=JSON.parse(fs.readFileSync('screens.json','utf8'));
const out=`${ROOT}/work/RUN-VISUAL/scripts/stress.jsonl`; fs.writeFileSync(out,'');
const b=await chromium.launch();
// Stress snippet: client-side DOM only. Long synthetic names and big numbers; nothing is saved.
const inject=()=>{
  const LONG=' Northwind Transcontinental Wealth and Private Banking Holdings Group Limited';
  const main=document.querySelector('main')||document.body; let names=0, nums=0;
  const w=document.createTreeWalker(main,NodeFilter.SHOW_TEXT); const nodes=[]; while(w.nextNode()) nodes.push(w.currentNode);
  for(const n of nodes){ const t=n.nodeValue.trim(); if(!t) continue; const el=n.parentElement; if(!el||el.closest('button,[role=tab],h1,input,select,label')) continue;
    if(/^[£$€]?\s?\d[\d,.]*\s?(k|m|bn|%|days?)?$/i.test(t)){ n.nodeValue=n.nodeValue.replace(t, t.replace(/\d[\d,.]*/, '9,876,543,210.99')); nums++; continue; }
    const cell=el.closest('td,[role=cell],[role=gridcell],li,a,.wc-card,[class*=title],[class*=name]');
    if(cell && /^[A-Za-z][A-Za-z .,'&()-]{2,40}$/.test(t) && names%2===0){ n.nodeValue=n.nodeValue+LONG; }
    if(cell && /^[A-Za-z][A-Za-z .,'&()-]{2,40}$/.test(t)) names++;
  }
  return {names, nums};
};
for(const id of ids){ const s=all.find(x=>x.screen===id);
  for(const width of [1440,390]){
    const c=await b.newContext({viewport:{width,height:width<500?844:900},hasTouch:width<500}); const p=await c.newPage();
    const rec={screen:id,persona:s.persona,width};
    try{ await gotoRetry(p,BASE+s.url); await p.waitForTimeout(3500);
      rec.before=await overflow(p); rec.injected=await p.evaluate(inject); await p.waitForTimeout(500);
      rec.after=await overflow(p);
      rec.textOverlap=await p.evaluate(()=>{ // count table/list cells whose text overflows its box without ellipsis or wrap
        let clipped=0, ellipsis=0; const sample=[]; for(const e of document.querySelectorAll('main td, main [role=cell], main [role=gridcell], main li, main [class*=title], main [class*=name]')){ const s=getComputedStyle(e); if(e.scrollWidth>e.clientWidth+2){ if(s.textOverflow==='ellipsis') ellipsis++; else if(s.overflow!=='visible'||s.overflowX!=='visible'){clipped++; if(sample.length<4) sample.push(e.innerText.slice(0,50));} else { clipped++; if(sample.length<4) sample.push('spill: '+e.innerText.slice(0,50)); } } } return {clipped, ellipsis, sample}; });
      const sp=shotPath(s.area,id+'_stress',s.persona,width,'light'); await p.screenshot({path:sp,fullPage:true}); rec.shot=rel(sp);
    }catch(e){rec.error=String(e).slice(0,200);}
    fs.appendFileSync(out,JSON.stringify(rec)+'\n'); console.log(id,width,JSON.stringify(rec.injected),'ovf',rec.before?.overflow,'->',rec.after?.overflow,rec.after?.scrollWidth,'cells',JSON.stringify(rec.textOverlap));
    await c.close(); } }
await b.close();
