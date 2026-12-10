import {launch,ctx,go,shot,text,S,save} from './lib.mjs';
const b=await launch(); const c=await ctx(b); const p=await c.newPage(); const out={}; const net=[];
p.on('response',async r=>{ if(r.url().includes('/api/')&&!r.url().includes('demo-sign')&&r.request().method()!=='GET') net.push(r.status()+' '+r.request().method()+' '+r.url().replace(/^.*\/api\/ds\/v1/,'')+' '+(await r.text().catch(()=>'')).slice(0,300)); });
await go(p,S+'/admin/ds-adm-11?demoUser=adm',4000);
await p.getByTestId('DS-ADM-11__register').click(); await p.waitForTimeout(1200);
const d=p.locator('[role=dialog]').last();
await d.locator('input[type=text]').first().fill('RC Test Line');
for(let i=0;i<3;i++){ const sel=d.getByText('Select',{exact:true}).first(); if(!(await sel.count())) break; await sel.click(); await p.waitForTimeout(500);
  const opt=p.locator('[role=option]').first(); out['opt'+i]=await opt.innerText().catch(()=>null); await opt.click().catch(()=>{}); await p.waitForTimeout(400); await p.keyboard.press('Escape').catch(()=>{}); await p.waitForTimeout(300); }
out.beforeSubmit=await p.locator('[role=dialog]').last().innerText().catch(()=>'(closed by escape)');
await p.locator('[role=dialog]').last().getByRole('button',{name:'Register a line'}).click().catch(e=>out.err=String(e).slice(0,100)); await p.waitForTimeout(2500);
out.afterText=(await text(p)).split('Collapse menu')[1]?.slice(0,900); await shot(p,'i6_adm11_registered_adm_1440_light');
await c.close();
const c2=await ctx(b); const p2=await c2.newPage();
await go(p2,S+'/knowledge/ds-knw-11?demoUser=pla',4000);
out.readinessPicker=await p2.locator('main select').first().evaluate(s=>[...s.options].map(o=>o.text));
await go(p2,S+'/knowledge/ds-knw-11?productLine=RC%20Test%20Line',4000);
out.readinessDirect=await p2.getByTestId('DS-KNW-11__readiness').innerText().catch(()=>(null));
out.net=net; console.log(JSON.stringify(out,null,1)); save('i6d_register_line',out); await b.close();
