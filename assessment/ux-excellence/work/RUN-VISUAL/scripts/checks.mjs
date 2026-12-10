import fs from 'fs';
import {chromium,gotoRetry,BASE,ROOT} from './lib.mjs';
const all=JSON.parse(fs.readFileSync('screens.json','utf8')).filter(s=>s.persona);
const out=`${ROOT}/work/RUN-VISUAL/scripts/checks.jsonl`; fs.writeFileSync(out,'');
const b=await chromium.launch();
for(const s of all){
  const c=await b.newContext({viewport:{width:1440,height:900}}); const p=await c.newPage(); const rec={screen:s.screen,persona:s.persona};
  try{ await gotoRetry(p,BASE+s.url); await p.waitForTimeout(3500);
    Object.assign(rec, await p.evaluate(()=>{
      const vis=e=>{const r=e.getBoundingClientRect(); const s=getComputedStyle(e); return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';};
      const main=document.querySelector('main')||document.body;
      // 1. fields named only by placeholder
      const fields=[...main.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),textarea,select')].filter(vis);
      const phOnly=fields.filter(f=>{ const id=f.id; const lab=(id&&document.querySelector(`label[for="${CSS.escape(id)}"]`))||f.closest('label'); const al=f.getAttribute('aria-label'); const alb=f.getAttribute('aria-labelledby'); const t=f.getAttribute('title'); return !lab&&!al&&!alb&&!t&&f.getAttribute('placeholder'); });
      // 2. small text
      const sizes={}; let small=0; const smallSample=new Set();
      const w=document.createTreeWalker(main,NodeFilter.SHOW_TEXT); while(w.nextNode()){ const n=w.currentNode; if(!n.nodeValue.trim()) continue; const e=n.parentElement; if(!vis(e)) continue; const fs=parseFloat(getComputedStyle(e).fontSize); sizes[fs]=(sizes[fs]||0)+1; if(fs<12){small++; if(smallSample.size<5) smallSample.add(fs+'px '+n.nodeValue.trim().slice(0,30));} }
      // 3. field border contrast against the surface behind
      const parse=c=>{const m=c.match(/[\d.]+/g); return m?m.map(Number):null;};
      const L=([r,g,b])=>{const f=v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)}; return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b);};
      const bgOf=e=>{ while(e){ const c=parse(getComputedStyle(e).backgroundColor); if(c&&(c[3]===undefined||c[3]>0.5)) return c; e=e.parentElement;} return [255,255,255]; };
      const ratios=[]; for(const f of fields){ const s=getComputedStyle(f); if(parseFloat(s.borderBottomWidth)>0&&s.borderBottomStyle!=='none'){ const bc=parse(s.borderBottomColor); const bg=bgOf(f.parentElement); if(bc){ const a=L(bc),z=L(bg); ratios.push(+(((Math.max(a,z)+0.05)/(Math.min(a,z)+0.05))).toFixed(2)); } } }
      return {fields:fields.length, placeholderOnly:phOnly.length, phSample:phOnly.slice(0,4).map(f=>f.getAttribute('placeholder').slice(0,40)), smallTextNodes:small, smallSample:[...smallSample], minBorderRatio:ratios.length?Math.min(...ratios):null, bordersBelow3:ratios.filter(r=>r<3).length, bordersMeasured:ratios.length};
    }));
  }catch(e){rec.error=String(e).slice(0,200);}
  fs.appendFileSync(out,JSON.stringify(rec)+'\n'); console.log(s.screen,rec.fields,rec.placeholderOnly,rec.smallTextNodes,rec.minBorderRatio,rec.error||'');
  await c.close(); }
await b.close();
