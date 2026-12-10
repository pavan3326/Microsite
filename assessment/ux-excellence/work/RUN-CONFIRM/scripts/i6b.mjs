import {launch,ctx,go,shot,text,controls,S,save} from './lib.mjs';
const b=await launch(); const c=await ctx(b); const p=await c.newPage(); const out={}; const net=[];
p.on('response',async r=>{ if(r.url().includes('/api/')&&!r.url().includes('demo-sign')&&r.request().method()!=='GET') net.push(r.status()+' '+r.request().method()+' '+r.url().replace(/^.*\/api\/ds\/v1/,'')+' '+(await r.text().catch(()=>'')).slice(0,300)); });
await go(p,S+'/knowledge/ds-knw-11?demoUser=pla',4000);
await p.getByTestId('DS-KNW-11__fix-knowledge').click(); await p.waitForTimeout(3000);
out.fixUrl=p.url(); out.pickerValue=await p.locator('main select').first().evaluate(s=>s.options[s.selectedIndex].text);
const ins=p.locator('main input'); await ins.nth(0).fill('Wealth-corrected-batch-RC.xlsx'); await ins.nth(1).fill('50'); await ins.nth(2).fill('0');
await p.getByRole('button',{name:'Record upload batch'}).click(); await p.waitForTimeout(2500);
out.afterUpload=(await text(p)).split('Collapse menu')[1]; out.uploadShot=await shot(p,'i6_knw02_corrected_pla_1440_light');
// back to readiness by rail
await p.getByTestId('PP-GLB-01__rail-DS-KNW-11').click().catch(async()=>{await go(p,S+'/knowledge/ds-knw-11',4000)}); await p.waitForTimeout(3000);
out.backUrl=p.url(); out.selectedLine=await p.locator('main select').first().evaluate(s=>s.options[s.selectedIndex].text);
out.beforeRerun=await p.getByTestId('DS-KNW-11__readiness').innerText();
await p.getByTestId('DS-KNW-11__run').click(); await p.waitForTimeout(2500);
out.afterRerun=await p.getByTestId('DS-KNW-11__readiness').innerText(); out.rerunShot=await shot(p,'i6_knw11_after_fix_pla_1440_light');
// registration path: DS-ADM-11
await go(p,S+'/admin/ds-adm-11',4000);
out.adm11=(await text(p)).split('Collapse menu')[1]?.slice(0,1500); out.adm11controls=(await controls(p)).filter(x=>!String(x.tid).startsWith('PP-GLB')).slice(0,40); out.adm11shot=await shot(p,'i6_adm11_pla_1440_light');
out.net=net; console.log(JSON.stringify(out,null,1)); save('i6b_readiness_fix',out); await b.close();
