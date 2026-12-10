import {launch,ctx,go,shot,text,S,save} from './lib.mjs';
const b=await launch(); const c=await ctx(b); const p=await c.newPage(); p.setDefaultTimeout(8000);
const net=[]; p.on('response',async r=>{ if(r.url().includes('/api/')&&r.request().method()!=='GET'&&!r.url().includes('demo-sign')) net.push(r.status()+' '+r.request().method()+' '+r.url().replace(/^.*\/api\/ds\/v1/,'')+' '+(await r.text().catch(()=>'')).slice(0,200)); });
await go(p,S+'/presales/ds-bid-01?demoUser=bid',4000);
const m=p.locator('main'); const ms=()=>m.locator('mat-select');
const pickN=async(n,re)=>{ await ms().nth(n).click(); await p.waitForTimeout(500); const o=p.locator('[role=option]'); const all=await o.allInnerTexts(); await o.filter({hasText:re}).first().click(); await p.waitForTimeout(400); return all; };
await pickN(0,/Harrowgate/);
const t=m.locator('input'); await t.nth(0).fill('29/01/2027'); await t.nth(0).blur(); await t.nth(1).fill('17:00'); await t.nth(1).blur();
console.log('tz',(await pickN(1,/London/)).slice(0,5)); console.log('scale',await pickN(3,/./));
await p.getByTestId('DS-BID-01__next').click(); await p.waitForTimeout(1500);
for(let i=0;i<6;i++){ await m.locator('mat-select').filter({hasText:'Choose a lead'}).first().click(); await p.waitForTimeout(400); const o=p.locator('[role=option]'); if(i==0) console.log('leads',await o.allInnerTexts()); await o.first().click(); await p.waitForTimeout(300); }
await p.getByTestId('DS-BID-01__next').click(); await p.waitForTimeout(1500);
for(let i=0;i<3;i++){ await m.locator('mat-select').filter({hasText:'Choose a person'}).first().click(); await p.waitForTimeout(400); const o=p.locator('[role=option]'); console.log('signoff opts',i,await o.allInnerTexts()); await o.first().click(); await p.waitForTimeout(300); }
await p.getByTestId('DS-BID-01__next').click(); await p.waitForTimeout(1500);
await p.getByTestId('DS-BID-01__create').click(); await p.waitForTimeout(3000);
console.log('CREATED', p.url(), '\n',(await m.innerText()).slice(0,1500));
const cl=(await m.locator('input,button,a,mat-select').evaluateAll(es=>es.map(e=>e.tagName+'|'+(e.type||'')+'|'+(e.getAttribute('data-testid')||'')+'|'+(e.getAttribute('aria-label')||e.innerText||'').slice(0,40).replace(/\n/g,' ')))); console.log(cl.join('\n'));
await shot(p,'j1_after_create_bid_1440_light'); console.log(net.join('\n')); await b.close(); process.exit(0);
console.log((await m.locator('input,button,mat-select').evaluateAll(es=>es.map(e=>e.tagName+'|'+(e.getAttribute('data-testid')||'')+'|'+(e.getAttribute('aria-label')||e.innerText||e.value||'').slice(0,40).replace(/\n/g,' ')))).join('\n'));
await shot(p,'j1_bid01_step4_bid_1440_light');
console.log(net.join('\n')); await b.close();
