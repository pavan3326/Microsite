import {launch,ctx,go,shot,text,S,R,save} from './lib.mjs';
const b=await launch(); const out={};
async function state(p){ return p.evaluate(()=>({url:location.href, ariaBusy:[...document.querySelectorAll('[aria-busy=true]')].length, appRoot:!!document.querySelector('app-root *:not(script)'), bodyText:document.body.innerText.slice(0,300)})); }
for (const [app,base,key,user,path] of [['studio',S,'ds.demo.auth.v1','sel','/sales/ds-sel-01'],['room',R,'dr.demo.auth.v1','pbe','/home']]){
  const c=await ctx(b); const p=await c.newPage(); const errs=[]; const net=[];
  p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,200))});
  p.on('response',r=>{ if(r.url().includes('/api/')) net.push(r.status()+' '+r.request().method()+' '+r.url().replace(/^.*\/api\/ds\/v1/,'')); });
  await go(p,base+path+'?demoUser='+user,4000);
  await go(p,base+path,4000); // reload without demoUser, uses stored session
  const before=await state(p);
  // A: corrupt stored token then reload
  const stored=await p.evaluate(k=>sessionStorage.getItem(k),key);
  await p.evaluate(k=>{const s=JSON.parse(sessionStorage.getItem(k)); s.token=s.token.slice(0,-6)+'AAAAAA'; sessionStorage.setItem(k,JSON.stringify(s));},key);
  const tReload=Date.now(); await p.reload({waitUntil:'domcontentloaded'}); await p.waitForTimeout(10000);
  const afterA=await state(p); afterA.waitedMs=Date.now()-tReload;
  const shotA=await shot(p,`i2_${app}_corrupt_reload_${user}_1440_light`);
  // B: restore good token, load, then make API answer 401 to simulate expiry mid-session; then click Sign in again (with stored token corrupted)
  await p.evaluate(([k,v])=>sessionStorage.setItem(k,v),[key,stored]);
  await go(p,base+path,4000);
  const okState=await state(p);
  await p.route('**/api/ds/v1/**', r=>r.fulfill({status:401,contentType:'application/problem+json',body:JSON.stringify({type:'urn:dealstudio:problem:auth-required',title:'Unauthorized',status:401,detail:'Sign in first.'})}));
  // trigger a call: click first rail link or reload data via navigation
  const links=p.locator('nav a[href]'); const n=await links.count();
  if(n>2){ await links.nth(2).click().catch(()=>{}); }
  await p.waitForTimeout(3000);
  const banner=await p.locator('[data-testid$="__session-expired"]').count();
  const bannerText= banner? await p.locator('[data-testid$="__session-expired"]').first().innerText():null;
  const shotB1=await shot(p,`i2_${app}_expired_banner_${user}_1440_light`);
  await p.unroute('**/api/ds/v1/**');
  // make stored token invalid (as an expired one would be) then press Sign in again
  await p.evaluate(k=>{const s=JSON.parse(sessionStorage.getItem(k)); if(s){s.token=s.token.slice(0,-6)+'AAAAAA'; sessionStorage.setItem(k,JSON.stringify(s));}},key);
  let clicked=false; const sib=p.getByRole('button',{name:/sign in again/i});
  if(await sib.count()){ await sib.first().click(); clicked=true; }
  await p.waitForTimeout(10000);
  const afterB=await state(p);
  const shotB2=await shot(p,`i2_${app}_after_signin_again_${user}_1440_light`);
  out[app]={before,afterA,shotA,okState,banner,bannerText,shotB1,clicked,afterB,shotB2,errs:errs.slice(0,8),net:net.slice(-12)};
  await c.close();
}
console.log(JSON.stringify(out,null,1)); save('i2_expired_session',out); await b.close();
