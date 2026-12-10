import fs from 'fs';
import {chromium,gotoRetry,shotPath,rel,pageState,runAxe,BASE,ROOT} from './lib.mjs';
const ids=['DS-HOM-01','DS-SEL-01','DS-MTG-01','DS-STU-01','DS-STU-02','DS-BID-01','DS-BID-04','DS-BID-11','DS-DSK-01','DS-DSK-02','DS-LDR-01','DS-SBX-01','DS-SBX-02','DS-KNW-06','DS-KNW-07','DS-KNW-13','DS-ENB-01','DS-PTR-01','DS-ADM-01','DS-ADM-04'];
const screens=JSON.parse(fs.readFileSync('screens.json','utf8')).filter(s=>ids.includes(s.screen));
const out=`${ROOT}/work/RUN-VISUAL/scripts/dark.jsonl`; fs.writeFileSync(out,'');
const b=await chromium.launch();
async function measure(p){ return p.evaluate(()=>{
  const lum=c=>{const m=c.match(/[\d.]+/g); if(!m) return null; const [r,g,b]=m.map(Number); return Math.round((0.2126*r+0.7152*g+0.0722*b));};
  const bodyBg=getComputedStyle(document.body).backgroundColor, htmlBg=getComputedStyle(document.documentElement).backgroundColor;
  const W=innerWidth,H=innerHeight; let lightArea=0; const islands=[];
  for(const e of document.querySelectorAll('main *, body > *')){ const s=getComputedStyle(e); const bg=s.backgroundColor; if(!bg||bg==='rgba(0, 0, 0, 0)'||/, 0\)$/.test(bg)) continue; const L=lum(bg); if(L===null||L<200) continue;
    const r=e.getBoundingClientRect(); const a=Math.max(0,Math.min(r.right,W)-Math.max(r.left,0))*Math.max(0,Math.min(r.bottom,H)-Math.max(r.top,0)); if(a>W*H*0.02){ islands.push((e.tagName.toLowerCase()+'.'+(typeof e.className==='string'?e.className.split(' ')[0]:''))+' '+bg+' '+Math.round(100*a/(W*H))+'%'); lightArea=Math.max(lightArea,a);} }
  return {dataTheme:document.documentElement.getAttribute('data-theme'), bodyBg, htmlBg, bodyLum:lum(bodyBg), lightIslands:islands.slice(0,6), maxLightIslandPct:Math.round(100*lightArea/(W*H))};});}
// control: OS dark only, no saved preference
{ const s=screens[0]; const c=await b.newContext({viewport:{width:1440,height:900},colorScheme:'dark'}); const p=await c.newPage();
  await gotoRetry(p,BASE+s.url); await p.waitForTimeout(3500);
  const m=await measure(p);
  // theme control in user menu: open the menu (read-only) and list options
  let menu=null; try{ const btn=p.locator('[data-testid="PP-GLB-07__trigger"]').first(); await btn.click({timeout:4000}); await p.waitForTimeout(800);
    menu=await p.evaluate(()=>[...document.querySelectorAll('[data-testid=PP-GLB-07__menu] *')].filter(e=>e.children.length===0).map(e=>e.textContent.trim()).filter(Boolean).slice(0,40));
    const sp=shotPath('global','DS-HOM-01_usermenu',s.persona,1440,'light'); await p.screenshot({path:sp}); m.menuShot=rel(sp);
  }catch(e){ menu='menu not found: '+String(e).slice(0,100);} 
  fs.appendFileSync(out,JSON.stringify({control:'os-dark-no-pref',screen:s.screen,...m,menu})+'\n'); console.log('control',m.dataTheme,m.bodyBg,JSON.stringify(menu).slice(0,400)); await c.close(); }
for(const mode of ['dark','system']){
 for(const s of (mode==='dark'?screens:screens.filter(x=>['DS-KNW-06','DS-KNW-07','DS-KNW-13','DS-BID-11','DS-BID-04'].includes(x.screen)))){
  const c=await b.newContext({viewport:{width:1440,height:900},colorScheme:'dark'});
  await c.addInitScript(m=>{try{localStorage.setItem('ds.theme.v1',m)}catch{}},mode);
  const p=await c.newPage(); const cons=[]; p.on('console',m=>{if(m.type()==='error')cons.push(m.text().slice(0,200))});
  const rec={mode,screen:s.screen,persona:s.persona,url:s.url};
  try{ await gotoRetry(p,BASE+s.url); await p.waitForTimeout(3500);
    Object.assign(rec,await measure(p)); rec.h1=(await pageState(p)).h1;
    const sp=shotPath(s.area,s.screen,s.persona,1440,mode==='dark'?'dark':'systemdark'); await p.screenshot({path:sp,fullPage:true}); rec.shot=rel(sp);
    const ax=await runAxe(p); rec.contrast=ax.filter(v=>v.id==='color-contrast'); rec.axeCounts=ax.reduce((a,v)=>{a[v.impact]=(a[v.impact]||0)+1;return a;},{}); rec.axeIds=ax.map(v=>v.id+':'+v.nodes);
  }catch(e){rec.error=String(e).slice(0,200);}
  rec.console=cons; fs.appendFileSync(out,JSON.stringify(rec)+'\n');
  console.log(mode,s.screen,rec.dataTheme,rec.bodyBg,'islands',rec.maxLightIslandPct,'contrast',rec.contrast?.[0]?.nodes||0);
  await c.close(); }}
await b.close();
