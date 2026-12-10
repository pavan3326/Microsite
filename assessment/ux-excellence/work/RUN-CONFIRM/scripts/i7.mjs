import {launch,ctx,go,shot,text,controls,R,save} from './lib.mjs';
const b=await launch(); const out={}; const net=[];
const hook=(p,w)=>p.on('response',async r=>{ if(r.url().includes('/api/')&&!r.url().includes('demo-sign')) net.push(w+' '+r.status()+' '+r.request().method()+' '+r.url().replace(/^.*\/api\/ds\/v1/,'')+(r.request().method()!=='GET'?' '+(await r.text().catch(()=>'')).slice(0,500):'')); });
const body=async p=>(await text(p)).split('Collapse menu').slice(-1)[0];
let c=await ctx(b); let p=await c.newPage(); hook(p,'PSP');
await go(p,R+'/proposal/dr-room-11?demoUser=psp',4000);
await p.locator('main input').first().fill('RC test acceptance note');
const t0=Date.now(); await p.getByRole('button',{name:'Accept proposal'}).click(); await p.waitForTimeout(600);
out.dialogAfterAccept=await p.locator('[role=dialog],[role=alertdialog]').count();
await p.waitForTimeout(2000);
out.afterAccept=await body(p); out.shotAccepted=await shot(p,'i7_room11_accepted_psp_1440_light');
await c.close();
// PBE changes features
c=await ctx(b); p=await c.newPage(); hook(p,'PBE');
await go(p,R+'/fit/dr-room-05?demoUser=pbe',4000);
out.room05=(await body(p)).slice(0,2500); out.room05controls=(await controls(p)).filter(x=>!String(x.tid).startsWith('PP-GLB')).map(x=>x.tag+'|'+x.tid+'|'+x.name.replace(/\n/g,' ').slice(0,50)+'|'+x.type).slice(0,60);
await shot(p,'i7_room05_before_pbe_1440_light');
console.log(JSON.stringify(out,null,1)); console.log(net.join('\n')); save('i7a_accept',{...out,net}); await b.close();
