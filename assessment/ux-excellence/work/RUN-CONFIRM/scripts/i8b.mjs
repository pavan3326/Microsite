import {launch,ctx,go,shot,text,R,S,save} from './lib.mjs';
const b=await launch(); const out={}; const net=[];
const hook=(p,w)=>p.on('response',async r=>{ if(r.url().includes('/api/')&&!r.url().includes('demo-sign')&&r.request().method()!=='GET') net.push({w,s:r.status(),u:r.request().method()+' '+r.url().replace(/^.*\/api\/ds\/v1/,''),body:(await r.text().catch(()=>'')).slice(0,300)}); });
const toastText=async p=>(await p.locator('wc-toast-host').innerText().catch(()=>'')).trim();
async function timeline(p,t0,n=12){ const tl=[]; for(let i=1;i<=n;i++){ await p.waitForTimeout(1000); tl.push({s:+((Date.now()-t0)/1000).toFixed(1), toast:(await toastText(p)).slice(0,140)}); } return tl; }
// conflict again
const cA=await ctx(b); const pA=await cA.newPage(); hook(pA,'A');
const cB=await ctx(b); const pB=await cB.newPage(); hook(pB,'B');
await go(pA,R+'/fit/dr-room-05?demoUser=pbe',4000); await go(pB,R+'/fit/dr-room-05?demoUser=pbe',4000);
await pA.getByTestId('DR-ROOM-05__feature-O-RMDASH').click(); await pA.waitForTimeout(2500);
await pB.mouse.move(900,150);
const t0=Date.now(); await pB.getByTestId('DR-ROOM-05__feature-O-ESG').click();
out.conflictTimeline=await timeline(pB,t0,10);
out.esgCheckedAfter=await pB.getByTestId('DR-ROOM-05__pick-O-ESG').isChecked(); out.rmdashNowShown=await pB.getByTestId('DR-ROOM-05__pick-O-RMDASH').isChecked();
out.fieldMarked=await pB.getByTestId('DR-ROOM-05__feature-O-ESG').evaluate(e=>e.getAttribute('aria-invalid')||e.className);
// revert A's change
await pA.reload(); await pA.waitForTimeout(3500); await pA.getByTestId('DR-ROOM-05__feature-O-RMDASH').click(); await pA.waitForTimeout(2000);
await cA.close(); await cB.close();
// validation error: room brand page with invalid colour as PBE
const c=await ctx(b); const p=await c.newPage(); hook(p,'PBE-brand');
await go(p,R+'/fit/dr-room-06?demoUser=pbe',4000);
out.brandControls=await p.locator('main input, main button').evaluateAll(es=>es.map(e=>e.tagName+'|'+(e.type||'')+'|'+(e.getAttribute('aria-label')||e.innerText||e.placeholder||e.getAttribute('data-testid')||'').slice(0,40)));
out.brandShot=await shot(p,'i8_room06_brand_pbe_1440_light');
console.log(JSON.stringify(out,null,1)); console.log(JSON.stringify(net,null,1)); save('i8b_conflict_timeline',{...out,net}); await b.close();
