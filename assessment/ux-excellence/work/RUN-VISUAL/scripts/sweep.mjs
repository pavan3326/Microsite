import fs from 'fs';
import {chromium,gotoRetry,shotPath,rel,pageState,runAxe,overflow,BASE,ROOT,AXE_VERSION} from './lib.mjs';
const screens=JSON.parse(fs.readFileSync(process.env.SCREENS||'screens.json','utf8'));
const [from,to]=[+(process.argv[2]||0),+(process.argv[3]||screens.length)];
const out=`${ROOT}/work/RUN-VISUAL/scripts/sweep.jsonl`;
const b=await chromium.launch();
for(const s of screens.slice(from,to)){
  const rec={screen:s.screen,persona:s.persona,route:s.route,url:s.url,area:s.area,axeVersion:AXE_VERSION,ts:new Date().toISOString()};
  // ---- 1440 light
  let c=await b.newContext({viewport:{width:1440,height:900},colorScheme:'light'});
  let p=await c.newPage(); const cons=[], fails=[], reqs=[];
  p.on('console',m=>{ if(m.type()==='error') cons.push(m.text().slice(0,300)); });
  p.on('pageerror',e=>cons.push('pageerror: '+String(e.message).slice(0,300)));
  p.on('response',r=>{ if(r.status()>=400) fails.push(r.status()+' '+r.request().method()+' '+r.url().replace(BASE,'')); });
  p.on('requestfailed',r=>{ const f=r.failure()?.errorText||''; if(!/ERR_ABORTED/.test(f)) fails.push('FAILED '+r.method()+' '+r.url().replace(BASE,'')+' '+f); });
  p.on('request',r=>{ if(r.url().includes('/api/')) reqs.push(r.method()+' '+r.url().replace(BASE,'').split('?')[0]); });
  try{
    const t=await gotoRetry(p,BASE+s.url); rec.dclMs=t.dcl; rec.loadMs=t.idle; rec.attempts=t.attempt;
    await p.waitForTimeout(3500);
    rec.finalUrl=p.url().replace(BASE,'');
    rec.state=await pageState(p);
    rec.nav=await p.evaluate(()=>{const n=performance.getEntriesByType('navigation')[0]; const res=performance.getEntriesByType('resource'); return {domInteractive:Math.round(n?.domInteractive||0), loadEvent:Math.round(n?.loadEventEnd||0), resources:res.length, transferKB:Math.round(res.reduce((a,r)=>a+(r.transferSize||0),0)/1024), apiCalls:res.filter(r=>r.name.includes('/api/')).length, slowestApi:res.filter(r=>r.name.includes('/api/')).sort((a,b)=>b.duration-a.duration).slice(0,3).map(r=>({u:r.name.replace(location.origin,'').split('?')[0],ms:Math.round(r.duration)}))};});
    const sp=shotPath(s.area,s.screen,s.persona,1440,'light'); await p.screenshot({path:sp,fullPage:true}); rec.shot1440=rel(sp);
    try{ rec.axe=await runAxe(p);}catch(e){ rec.axeError=String(e).slice(0,200); }
    rec.ok=true;
  }catch(e){ rec.ok=false; rec.error=String(e).slice(0,300); }
  rec.console=cons; rec.failed=fails; rec.apiRequests=[...new Set(reqs)].slice(0,30);
  await c.close();
  // ---- 390 light
  c=await b.newContext({viewport:{width:390,height:844},colorScheme:'light',deviceScaleFactor:1,hasTouch:true});
  p=await c.newPage();
  try{ await gotoRetry(p,BASE+s.url); await p.waitForTimeout(3500);
    rec.m390=await overflow(p); rec.m390.finalUrl=p.url().replace(BASE,'');
    const sp=shotPath(s.area,s.screen,s.persona,390,'light'); await p.screenshot({path:sp,fullPage:true}); rec.shot390=rel(sp);
  }catch(e){ rec.m390={error:String(e).slice(0,200)}; }
  await c.close();
  fs.appendFileSync(out,JSON.stringify(rec)+'\n');
  const ax=(rec.axe||[]).reduce((a,v)=>{a[v.impact]=(a[v.impact]||0)+1;return a;},{});
  console.log(s.screen,s.persona,rec.ok,rec.loadMs,rec.finalUrl,'h1=',rec.state?.h1?.[0],'cons',cons.length,'fail',fails.length,JSON.stringify(ax),'ovf',rec.m390?.overflow);
}
await b.close();
