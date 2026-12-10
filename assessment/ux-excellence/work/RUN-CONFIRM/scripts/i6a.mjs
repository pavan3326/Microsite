import {launch,ctx,go,shot,text,controls,S,save} from './lib.mjs';
const b=await launch(); const c=await ctx(b); const p=await c.newPage(); const out={}; const net=[];
p.on('response',async r=>{ if(r.url().includes('/api/')&&!r.url().includes('demo-sign')) net.push(r.status()+' '+r.request().method()+' '+r.url().replace(/^.*\/api\/ds\/v1/,'')+(r.request().method()!=='GET'?' '+(await r.text().catch(()=>'')).slice(0,400):'')); });
await go(p,S+'/knowledge/ds-knw-11?demoUser=pla',4000);
await p.getByTestId('DS-KNW-11__run').click(); await p.waitForTimeout(2000);
out.afterRun=await p.getByTestId('DS-KNW-11__readiness').innerText();
for(const line of ['iGTB / Corporate Liquidity','eMACH.ai Core']){
  await p.locator('main select').first().selectOption({label:line}); await p.waitForTimeout(2000);
  await p.getByTestId('DS-KNW-11__run').click(); await p.waitForTimeout(2000);
  out[line]={text:await p.getByTestId('DS-KNW-11__readiness').innerText(), fixes: await p.locator('[data-testid^="DS-KNW-11__fix-"]').evaluateAll(es=>es.map(e=>e.getAttribute('href'))), shot:await shot(p,'i6_knw11_'+line.replace(/\W+/g,'_')+'_pla_1440_light')};
}
await go(p,S+'/knowledge/ds-knw-02?productLine=iGCB%20%2F%20Wealth',4000);
out.knw02=(await text(p)).split('Collapse menu')[1]; out.knw02controls=(await controls(p)).filter(x=>!String(x.tid).startsWith('PP-GLB')); out.knw02shot=await shot(p,'i6_knw02_pla_1440_light');
out.net=net; console.log(JSON.stringify(out,null,1)); save('i6a_readiness',out); await b.close();
