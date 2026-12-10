import {launch,ctx,go,shot,text,controls,S,R,save} from './lib.mjs';
const b=await launch(); const net=[];
const c=await ctx(b); const p=await c.newPage();
p.on('response',async r=>{ if(r.url().includes('/api/')) net.push(r.status()+' '+r.request().method()+' '+r.url().replace(/^.*\/api\/ds\/v1/,'')); });
await go(p,'http://127.0.0.1:4321/invite?token=UcsIOqlbQR3tU9424ICh4kIhEosqCQ5dVjP7vQTuj5c',4500);
console.log('URL',p.url()); console.log(await text(p)); await shot(p,'i1_room_invite_open_testguest_1440_light');
const btn=p.getByRole('button').first(); console.log('buttons', await p.getByRole('button').allInnerTexts());
const open=p.getByRole('button',{name:/open|enter|continue/i}); if(await open.count()){ await open.first().click(); await p.waitForTimeout(4000); console.log('AFTER', p.url()); console.log(await text(p)); await shot(p,'i1_room_home_testguest_1440_light'); }
// published slug path
await go(p,'http://127.0.0.1:4321/rooms/northwind-test-bank',3500); console.log('SLUG URL',p.url()); console.log((await text(p)).slice(0,600)); await shot(p,'i1_room_slug_northwind_1440_light');
console.log(net.join('\n')); await b.close();
