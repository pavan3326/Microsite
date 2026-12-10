import {launch,ctx,go,shot,text,R,save} from './lib.mjs';
const b=await launch(); const out={}; const net=[];
const hook=(p,w)=>p.on('response',async r=>{ if(r.url().includes('/api/')&&!r.url().includes('demo-sign')&&r.request().method()!=='GET') net.push({w,t:Date.now(),s:r.status(),u:r.request().method()+' '+r.url().replace(/^.*\/api\/ds\/v1/,''),ifMatch:r.request().headers()['if-match']||null,body:(await r.text().catch(()=>'')).slice(0,400)}); });
const cA=await ctx(b); const pA=await cA.newPage(); hook(pA,'A-PBE');
const cB=await ctx(b); const pB=await cB.newPage(); hook(pB,'B-PBE');
await go(pA,R+'/fit/dr-room-05?demoUser=pbe',4000); await go(pB,R+'/fit/dr-room-05?demoUser=pbe',4000);
await pA.getByTestId('DR-ROOM-05__feature-O-WELSH').click(); await pA.waitForTimeout(2500); // A reverts Welsh
const tB=Date.now(); await pB.getByTestId('DR-ROOM-05__feature-O-RMDASH').click(); await pB.waitForTimeout(800);
out.B_seenAt800ms={toasts:(await pB.locator('wc-toast,[role=status],[role=alert]').allInnerTexts()).filter(x=>x.trim()), status:await pB.getByTestId('DR-ROOM-05__status').innerText().catch(()=>null), rmdashChecked:await pB.getByTestId('DR-ROOM-05__pick-O-RMDASH').isChecked()};
out.B_shot1=await shot(pB,'i8_conflict_room05_b_pbe_1440_light');
// sample toast presence every second for 12s (no hover)
out.toastTimeline=[]; await pB.mouse.move(700,200);
for(let i=1;i<=12;i++){ await pB.waitForTimeout(1000); out.toastTimeline.push({s:Math.round((Date.now()-tB)/1000), toasts:(await pB.locator('wc-toast').allInnerTexts()).filter(x=>x.trim()).map(x=>x.slice(0,120))}); }
out.B_afterText=(await text(pB)).split('Collapse menu').slice(-1)[0].slice(0,600); out.B_shot2=await shot(pB,'i8_conflict_room05_b_after12s_pbe_1440_light');
out.net=net; console.log(JSON.stringify(out,null,1)); save('i8a_conflict_room_features',out); await b.close();
