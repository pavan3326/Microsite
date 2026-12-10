import {launch,ctx,go,shot,text,S,save} from './lib.mjs';
const b=await launch(); const c=await ctx(b); const p=await c.newPage(); p.setDefaultTimeout(8000);
const net=[]; p.on('response',async r=>{ if(r.url().includes('/api/')&&r.request().method()!=='GET'&&!r.url().includes('demo-sign')) net.push(r.status()+' '+r.request().method()+' '+r.url().replace(/^.*\/api\/ds\/v1/,'')+' '+(await r.text().catch(()=>'')).slice(0,200)); });
await go(p,S+'/presales/ds-bid-02?bid=BID-2027-003&demoUser=bid',4000);
const m=p.locator('main'); const cl=async()=>(await m.locator('input,button,a,mat-select,select').evaluateAll(es=>es.map(e=>e.tagName+'|'+(e.type||'')+'|'+(e.getAttribute('data-testid')||'')+'|'+(e.getAttribute('aria-label')||e.innerText||'').slice(0,40).replace(/\n/g,' ')))).join('\n');
console.log('START\n',(await m.innerText()).slice(0,300));
await p.getByTestId('DS-BID-02__read').click(); await p.waitForTimeout(2500);
console.log('CHECK\n',(await m.innerText()).slice(0,1500)); console.log(await cl()); await shot(p,'j1_bid02_check_bid_1440_light');
console.log(net.join('\n')); await b.close();
