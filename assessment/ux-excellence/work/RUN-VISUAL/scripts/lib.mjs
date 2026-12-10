import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire('D:/WealthForce-Local/workbench/package.json');
export const { chromium } = require('playwright');
export const AXE = fs.readFileSync(require.resolve('axe-core').replace(/axe\.js$/,'axe.min.js'),'utf8');
export const AXE_VERSION = require('axe-core/package.json').version;
export const ROOT='D:/Microsite/Deal_Studio/assessment/ux-excellence';
export const BASE='http://127.0.0.1:4320';
export const FORBIDDEN=[4240,4241,4310,4311,8420];
export function guard(url){ for(const p of FORBIDDEN) if(url.includes(':'+p)) throw new Error('forbidden port '+p); }
export async function gotoRetry(page,url,tries=3){
  guard(url); let last;
  for(let i=0;i<tries;i++){
    try{ const t0=Date.now(); await page.goto(url,{waitUntil:'domcontentloaded',timeout:45000}); const dcl=Date.now()-t0;
      let idle=null; try{ await page.waitForLoadState('networkidle',{timeout:25000}); idle=Date.now()-t0;}catch{}
      return {dcl,idle,attempt:i+1}; }catch(e){ last=e; await page.waitForTimeout(1500);} }
  throw last;
}
export function shotPath(area,screen,persona,width,theme){
  const dir=`${ROOT}/evidence/screenshots/${area}`; fs.mkdirSync(dir,{recursive:true});
  return `${dir}/${screen}_${(persona||'anon').toLowerCase()}_${width}_${theme}.png`;
}
export const rel=p=>p.replace(ROOT+'/','');
export async function pageState(page){
  return page.evaluate(()=>{
    const vis=e=>{const r=e.getBoundingClientRect(); const s=getComputedStyle(e); return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';};
    const h1=[...document.querySelectorAll('h1')].filter(vis).map(h=>h.innerText.trim());
    const roleH=[...document.querySelectorAll('[role=heading][aria-level="1"]')].filter(vis).map(h=>h.innerText.trim());
    const main=document.querySelector('main')||document.body;
    const txt=(main.innerText||'');
    const errRe=/(something went wrong[^\n]*|we couldn.t[^\n]*|could not (load|reach)[^\n]*|failed to[^\n]*|not found[^\n]*|you do not have access[^\n]*|you don.t have access[^\n]*|no access[^\n]*|error[^\n]{0,60})/ig;
    const emptyRe=/(nothing (here|to show|yet)[^\n]*|no [a-z ]{2,30} yet[^\n]*|none yet[^\n]*|no results[^\n]*|is empty[^\n]*|no items[^\n]*)/ig;
    const skel=document.querySelectorAll('[class*=skeleton],[class*=Skeleton]').length;
    return {h1, roleH, title:document.title, theme:document.documentElement.getAttribute('data-theme'),
      errors:[...new Set((txt.match(errRe)||[]).map(s=>s.trim().slice(0,120)))].slice(0,5),
      empties:[...new Set((txt.match(emptyRe)||[]).map(s=>s.trim().slice(0,120)))].slice(0,5),
      skeletons:skel, mainTextLen:txt.length, alerts:[...document.querySelectorAll('[role=alert]')].filter(vis).map(a=>a.innerText.trim().slice(0,120)).slice(0,3)};
  });
}
export async function runAxe(page){
  await page.addScriptTag({content:AXE});
  return page.evaluate(async()=>{ const r=await axe.run(document,{resultTypes:['violations']});
    return r.violations.map(v=>({id:v.id,impact:v.impact,help:v.help,tags:v.tags.filter(t=>/wcag|best/.test(t)),nodes:v.nodes.length,targets:v.nodes.slice(0,4).map(n=>n.target.join(' ')),sample:(v.nodes[0]?.failureSummary||'').slice(0,300)}));});
}
export async function overflow(page){
  return page.evaluate(()=>{
    const W=window.innerWidth, sw=document.documentElement.scrollWidth, bsw=document.body.scrollWidth;
    const vis=e=>{const r=e.getBoundingClientRect(); const s=getComputedStyle(e); return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';};
    const ctrls=[...document.querySelectorAll('button,a[href],input,select,textarea,[role=button],[role=tab]')].filter(vis);
    const off=[], clipped=[];
    for(const e of ctrls){ const r=e.getBoundingClientRect();
      // inside a horizontally scrollable ancestor counts as reachable
      let a=e.parentElement, scroller=false; while(a&&a!==document.body){const s=getComputedStyle(a); if(/(auto|scroll)/.test(s.overflowX)&&a.scrollWidth>a.clientWidth){scroller=true;break;} a=a.parentElement;}
      const lab=(e.innerText||e.getAttribute('aria-label')||e.getAttribute('placeholder')||e.tagName).trim().slice(0,40);
      if((r.right>W+1||r.left<-1)&&!scroller) off.push(lab);
      if((e.tagName==='BUTTON'||e.getAttribute('role')==='button') && e.scrollWidth>e.clientWidth+2 && getComputedStyle(e).overflow!=='visible') clipped.push(lab);
    }
    const wide=[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect(); return r.right>W+1 && vis(e);}).slice(0,200);
    const widest=wide.sort((a,b)=>b.getBoundingClientRect().right-a.getBoundingClientRect().right).slice(0,3).map(e=>(e.tagName.toLowerCase()+(e.className&&typeof e.className==='string'?'.'+e.className.split(' ')[0]:'')+' r='+Math.round(e.getBoundingClientRect().right)));
    return {innerWidth:W, scrollWidth:sw, bodyScrollWidth:bsw, overflow:sw>W, offscreenControls:off.length, offscreenSample:off.slice(0,6), clippedButtons:clipped.length, clippedSample:clipped.slice(0,6), widest};
  });
}
