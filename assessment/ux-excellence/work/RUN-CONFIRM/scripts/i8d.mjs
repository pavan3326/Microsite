import {launch,ctx,go,shot,text,R,save} from './lib.mjs';
const b=await launch(); const out={}; const net=[];
const hook=(p,w)=>p.on('response',async r=>{ if(r.url().includes('/api/')&&!r.url().includes('demo-sign')&&r.request().method()!=='GET') net.push({w,s:r.status(),u:r.request().method()+' '+r.url().replace(/^.*\/api\/ds\/v1/,''),body:(await r.text().catch(()=>'')).slice(0,300)}); });
const toastText=async p=>(await p.locator('wc-toast-host').innerText().catch(()=>'')).trim();
const c=await ctx(b); const p=await c.newPage(); hook(p,'PBE');
await go(p,R+'/fit/dr-room-06?demoUser=pbe',4000);
const ti=p.locator('main input[type=text]');
async function attempt(label,idx,val){
  await ti.nth(idx).fill(val); await ti.nth(idx).blur(); await p.waitForTimeout(300);
  const btn=p.getByRole('button',{name:'Save brand'}); const dis=await btn.getAttribute('aria-disabled');
  const t0=Date.now(); await btn.click({force:true}); await p.waitForTimeout(700);
  const r={label,saveAriaDisabled:dis,toast:await toastText(p),ariaInvalid:await ti.nth(idx).getAttribute('aria-invalid'),inlineErr:await p.locator('main [role=alert], main .wc-field__error, main [id*=error]').allInnerTexts()};
  r.shot=await shot(p,'i8_validation_room06_'+label+'_pbe_1440_light');
  r.timeline=[]; await p.mouse.move(900,150); for(let i=1;i<=8;i++){ await p.waitForTimeout(1000); r.timeline.push({s:+((Date.now()-t0)/1000).toFixed(1),toast:(await toastText(p)).slice(0,100)}); }
  return r;
}
out.emptyName=await attempt('empty_name',0,'');
out.badColour=await attempt('bad_colour',1,'#12');
// restore original values
await go(p,R+'/fit/dr-room-06',4000);
await ti.nth(0).fill('Ashcombe & Hale'); await ti.nth(1).fill('#1D4A33'); await ti.nth(2).fill('#BF9659');
await p.getByRole('button',{name:'Save brand'}).click(); await p.waitForTimeout(2000); out.restoreToast=await toastText(p);
out.net=net; console.log(JSON.stringify(out,null,1)); save('i8d_validation_brand',out); await b.close();
