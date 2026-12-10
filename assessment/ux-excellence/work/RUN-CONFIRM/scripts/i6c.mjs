import {launch,ctx,go,shot,text,S,save} from './lib.mjs';
const b=await launch(); const c=await ctx(b); const p=await c.newPage(); const out={}; const net=[];
p.on('response',async r=>{ if(r.url().includes('/api/')&&!r.url().includes('demo-sign')&&r.request().method()!=='GET') net.push(r.status()+' '+r.request().method()+' '+r.url().replace(/^.*\/api\/ds\/v1/,'')+' '+(await r.text().catch(()=>'')).slice(0,300)); });
await go(p,S+'/admin/ds-adm-11?demoUser=adm',4000);
await p.getByTestId('DS-ADM-11__register').click(); await p.waitForTimeout(1200);
const d=p.locator('[role=dialog]').last(); out.dialog=await d.innerText();
out.fields=await d.locator('input,select,textarea,button,[role=checkbox],[role=radio]').evaluateAll(es=>es.map(e=>({t:e.tagName,type:e.type,role:e.getAttribute('role'),n:(e.getAttribute('aria-label')||e.innerText||e.placeholder||'').slice(0,40)})));
await shot(p,'i6_adm11_register_dialog_adm_1440_light');
console.log(JSON.stringify(out,null,1)); await b.close();
