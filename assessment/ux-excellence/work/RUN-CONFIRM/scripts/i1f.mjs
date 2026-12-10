import {launch,ctx,go,shot,text,controls,S,R,save} from './lib.mjs';
const b=await launch(); const net=[];
const hook=(p,who)=>p.on('response',async r=>{ if(r.url().includes('/api/')&&!r.url().includes('demo-sign-in')) net.push(who+' '+r.status()+' '+r.request().method()+' '+r.url().replace(/^.*\/api\/ds\/v1/,'')+' '+((r.request().method()!=='GET'||r.url().endsWith('/deal-rooms'))?(await r.text().catch(()=>'')).slice(0,1500):'')); });
const nf=x=>x.filter(x=>!String(x.tid).startsWith('PP-GLB'));
const c=await ctx(b); const p=await c.newPage(); hook(p,'SEL');
await go(p,S+'/sales/ds-sel-01?demoUser=sel',4000);
// any room picker?
console.log('selects:', await p.locator('select,[role=combobox]').count());
await p.getByTestId('DS-SEL-01__invite').click(); await p.waitForTimeout(1200);
const d=p.locator('[role=dialog]').last(); console.log('INVITE DIALOG\n', await d.innerText().catch(()=>'(none)'));
console.log(JSON.stringify(await d.locator('input,select,textarea,button').evaluateAll(es=>es.map(e=>({t:e.tagName,type:e.type,n:e.getAttribute('aria-label')||e.getAttribute('formcontrolname')||e.name||e.innerText,ph:e.placeholder})))));
await shot(p,'i1_sel01_invite_dialog_sel_1440_light');
const st=await p.evaluate(()=>({ls:{...localStorage},ss:{...sessionStorage}})); save('i1_sel_storage',st);
console.log(net.join('\n'));
await b.close();
