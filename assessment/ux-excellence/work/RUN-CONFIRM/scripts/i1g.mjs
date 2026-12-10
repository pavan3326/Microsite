import {launch,ctx,go,shot,text,controls,S,R,save} from './lib.mjs';
const b=await launch(); const net=[];
const hook=(p,who)=>p.on('response',async r=>{ if(r.url().includes('/api/')&&!r.url().includes('demo-sign-in')) net.push(who+' '+r.status()+' '+r.request().method()+' '+r.url().replace(/^.*\/api\/ds\/v1/,'')+' '+((r.request().method()!=='GET')?(await r.text().catch(()=>'')).slice(0,1200):'')); });
const c=await ctx(b); const p=await c.newPage(); hook(p,'SEL');
await go(p,S+'/sales/ds-sel-01?room=RM-NEW-101&demoUser=sel',4000);
console.log('WITH ?room=RM-NEW-101 heading:', (await text(p)).split('Collapse menu')[1].slice(0,200));
await shot(p,'i1_sel01_roomparam_sel_1440_light');
await p.getByTestId('DS-SEL-01__invite').click(); await p.waitForTimeout(1200);
const d=p.locator('[role=dialog]').last();
await d.locator('input').nth(0).fill('Test Guest One');
await d.locator('input[type=email]').fill('test.guest@northwind-test.example');
// role select (custom)
await d.getByText('Select',{exact:true}).click(); await p.waitForTimeout(600);
const opts=await p.locator('[role=option]').allInnerTexts(); console.log('role options',opts);
await p.locator('[role=option]').filter({hasText:/Business/}).first().click(); await p.waitForTimeout(400);
await d.getByRole('button',{name:'Preview email'}).click(); await p.waitForTimeout(1500);
console.log('PREVIEW\n', await p.locator('[role=dialog]').last().innerText());
await shot(p,'i1_sel01_invite_preview_sel_1440_light');
const btns=await p.locator('[role=dialog]').last().locator('button').allInnerTexts(); console.log('buttons',btns);
const send=p.locator('[role=dialog]').last().getByRole('button',{name:/Send/});
if(await send.count()){ await send.first().click(); await p.waitForTimeout(2500); }
console.log('AFTER SEND\n', (await text(p)).split('Collapse menu')[1].slice(0,2500));
await shot(p,'i1_sel01_invite_sent_sel_1440_light');
console.log(net.join('\n'));
await b.close();
