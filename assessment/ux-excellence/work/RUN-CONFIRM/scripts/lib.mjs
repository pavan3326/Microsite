import { createRequire } from 'module';
const require = createRequire('D:/WealthForce-Local/workbench/package.json');
export const { chromium } = require('playwright');
import fs from 'fs';
export const ROOT='D:/Microsite/Deal_Studio/assessment/ux-excellence';
export const SHOT=ROOT+'/evidence/screenshots/run-confirm';
export const RT=ROOT+'/evidence/runtime';
export const S='http://127.0.0.1:4320', R='http://127.0.0.1:4321';
const BANNED=[4240,4241,4310,4311,8420];
export async function launch(){ return chromium.launch({headless:true}); }
export async function ctx(browser, opts={}){
  const c = await browser.newContext({viewport:{width:opts.width||1440,height:opts.height||900}, colorScheme:opts.theme||'light'});
  await c.route('**/*', r=>{ const u=new URL(r.request().url()); if(BANNED.includes(+u.port)) return r.abort(); return r.continue(); });
  return c;
}
export async function go(page,url,settle=3500){
  for(let i=0;i<3;i++){ try{ await page.goto(url,{waitUntil:'domcontentloaded',timeout:30000}); break;}catch(e){ if(i==2) throw e; } }
  await page.waitForTimeout(settle);
}
export async function shot(page,name){ const p=`${SHOT}/${name}.png`; await page.screenshot({path:p,fullPage:false}); return 'evidence/screenshots/run-confirm/'+name+'.png'; }
export async function text(page){ return (await page.locator('body').innerText()).replace(/\n{2,}/g,'\n').slice(0,6000); }
export function save(name,obj){ fs.writeFileSync(`${RT}/${name}.json`,JSON.stringify(obj,null,2)); return 'evidence/runtime/'+name+'.json'; }
export async function controls(page){
  return page.evaluate(()=>[...document.querySelectorAll('button,a[href],input,select,textarea,[role=tab],[data-testid]')].filter(e=>e.offsetParent!==null).map(e=>({tag:e.tagName,tid:e.getAttribute('data-testid'),name:(e.getAttribute('aria-label')||e.innerText||e.getAttribute('placeholder')||e.getAttribute('name')||'').trim().slice(0,60),href:e.getAttribute('href'),type:e.type})).slice(0,200));
}
