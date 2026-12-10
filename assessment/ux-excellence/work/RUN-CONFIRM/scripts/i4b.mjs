import {launch,ctx,go,shot,text,S,R,save} from './lib.mjs';
const b=await launch(); const c=await ctx(b); const p=await c.newPage(); const ev=[]; let T0=Date.now(); const now=()=>Date.now()-T0;
c.on('request',r=>{ if(r.url().includes('/api/')&&r.method()!=='GET') ev.push({t:now(),req:r.method()+' '+r.url().replace(/^.*\/api\/ds\/v1/,'')}); });
await go(p,S+'/presales/ds-bid-04?bid=BID-2027-002&demoUser=tec',4500);
await p.getByText('Confident',{exact:true}).first().click(); await p.waitForTimeout(1200);
const open=p.getByTestId('DS-BID-05__open'); const oc=await open.count(); ev.push({t:now(),bulkOffered:oc, label: oc?await open.innerText():null});
let beforeUnloadDialog=false; p.on('dialog',async d=>{beforeUnloadDialog=true; ev.push({t:now(),dialog:d.type()+' '+d.message()}); await d.accept();});
if(oc){ await open.click(); await p.waitForTimeout(1000); const dlg=p.locator('[role=dialog]').last();
  T0=Date.now(); await dlg.getByRole('button',{name:/accept/i}).last().click(); await p.waitForTimeout(3000);
  ev.push({t:now(),note:'closing tab at ~3 s, runBeforeUnload true'}); await p.close({runBeforeUnload:true}); await new Promise(r=>setTimeout(r,12000)); }
// check state with a fresh page as TEC
const p2=await c.newPage(); await go(p2,S+'/presales/ds-bid-04?bid=BID-2027-002&demoUser=tec',4500);
const lanes=(await text(p2)).match(/Confident\n\d+\nDone\n\d+/); ev.push({t:now(),afterReopen:lanes?lanes[0]:null, beforeUnloadDialog});
await shot(p2,'i4b_after_tab_close_tec_1440_light');
console.log(JSON.stringify(ev,null,1)); save('i4b_tabclose_undo_window',ev); await b.close();
