import {launch,ctx,go,shot,text,S,R,save} from './lib.mjs';
const b=await launch(); const c=await ctx(b); const p=await c.newPage(); const ev=[]; let T0=0;
const now=()=>Date.now()-T0;
p.on('request',r=>{ if(r.url().includes('/api/')&&r.method()!=='GET') ev.push({t:now(),req:r.method()+' '+r.url().replace(/^.*\/api\/ds\/v1/,'')}); });
p.on('response',r=>{ if(r.url().includes('/api/')&&r.request().method()!=='GET') ev.push({t:now(),res:r.status()+' '+r.url().replace(/^.*\/api\/ds\/v1/,'')}); });
await go(p,S+'/presales/ds-bid-04?bid=BID-2027-002&demoUser=fnl',4500);
await p.getByText('Confident',{exact:true}).first().click(); await p.waitForTimeout(1200);
const open=p.getByTestId('DS-BID-05__open'); console.log('bulk open count',await open.count(), await open.innerText().catch(()=>''));
await open.click(); await p.waitForTimeout(1200);
const dlg=p.locator('[role=dialog]').last(); const dtext=await dlg.innerText(); console.log('DIALOG\n',dtext.slice(0,1200));
await shot(p,'i4_bulk_dialog_fnl_1440_light');
const btns=await dlg.locator('button').allInnerTexts(); console.log(btns);
const confirm=dlg.getByRole('button',{name:/accept/i}).last();
T0=Date.now(); await confirm.click();
// find toast
await p.waitForTimeout(300);
const toast=p.locator('wc-toast, [role=status], .wc-toast').filter({hasText:/undo/i}).first();
const toastTxt=await toast.innerText().catch(()=>'(no toast found)'); ev.push({t:now(),toast:toastTxt});
await shot(p,'i4_undo_toast_fnl_1440_light');
// hover the toast to pause its own countdown, as a person reaching for Undo
await toast.hover().catch(e=>ev.push({t:now(),hoverErr:String(e).slice(0,100)}));
ev.push({t:now(),note:'hovering toast'});
for(let i=0;i<14;i++){ await p.waitForTimeout(1000); ev.push({t:now(),undoVisible:await p.getByRole('button',{name:/^undo/i}).count()}); }
const undoBtn=p.getByRole('button',{name:/^undo/i});
ev.push({t:now(),undoVisibleBeforeClick:await undoBtn.count()});
if(await undoBtn.count()){ await undoBtn.first().click(); ev.push({t:now(),note:'clicked Undo'}); }
await p.mouse.move(5,5); await p.waitForTimeout(800);
const msgs=await p.locator('wc-toast, [role=status], [role=alert]').allInnerTexts(); ev.push({t:now(),toastsAfter:msgs.filter(x=>x.trim())});
await shot(p,'i4_after_undo_fnl_1440_light');
console.log(JSON.stringify(ev,null,1)); save('i4_undo_timing',{scenario:'hover toast then press Undo at ~14s',events:ev,dialog:dtext});
await b.close();
