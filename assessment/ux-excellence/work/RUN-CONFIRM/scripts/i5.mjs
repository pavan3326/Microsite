import {launch,ctx,go,shot,S,save} from './lib.mjs';
const targets=[['sel','DS-BID-11','/presales/ds-bid-11','Submission'],['sel','DS-SBX-03','/sandbox/ds-sbx-03','Sandbox lifetime'],['sel','DS-DSK-03','/deal-desk/ds-dsk-03','Discounts'],['sel','DS-KNW-07','/knowledge/ds-knw-07','Proof'],
['buh','DS-LDR-01','/leadership/ds-ldr-01','Pipeline'],['buh','DS-SEL-06','/sales/ds-sel-06','Won or lost'],['tec','DS-BID-01','/presales/ds-bid-01','Set up a bid'],['fnl','DS-BID-02','/presales/ds-bid-02','Import the RFP'],['pla','DS-ADM-01','/admin/ds-adm-01','People and access'],['ops','DS-SEL-07','/sales/ds-sel-07','Sandbox request']];
const personas=[...new Set(targets.map(t=>t[0]))];
const b=await launch(); const result={};
for(const u of personas){
  const c=await ctx(b); const p=await c.newPage();
  await go(p,S+'/home?demoUser='+u,4000);
  const seen=new Map(); const queue=[{url:S+'/home',depth:0,from:'start'}]; const visited=new Set(); const buttonsByPage={};
  while(queue.length && visited.size<45){
    const {url,depth,from}=queue.shift(); const key=new URL(url).pathname; if(visited.has(url)) continue; visited.add(url);
    try{ await go(p,url,2500);}catch(e){continue;}
    const landed=new URL(p.url()).pathname; if(!seen.has(landed)) seen.set(landed,{from,depth,via:url});
    const links=await p.evaluate(()=>[...document.querySelectorAll('a[href]')].map(a=>a.getAttribute('href')).filter(h=>h&&h.startsWith('/')&&!h.startsWith('//')));
    buttonsByPage[landed]=await p.evaluate(()=>[...document.querySelectorAll('main button, main [role=link]')].map(b=>b.innerText.trim().slice(0,50)).filter(Boolean));
    for(const h of links){ const full=S+h; const pth=h.split('?')[0]; if(!seen.has(pth)) seen.set(pth,{from:landed,depth:depth+1,via:h}); if(depth<3 && !visited.has(full) && ![...visited].some(v=>new URL(v).pathname===pth && !h.includes('?'))) queue.push({url:full,depth:depth+1,from:landed}); }
  }
  result[u]={seen:Object.fromEntries(seen),pagesVisited:visited.size,buttonsByPage};
  await c.close();
}
const verdict=targets.map(([u,id,route,label])=>{ const s=result[u].seen[route]; const btnHits=Object.entries(result[u].buttonsByPage).filter(([pg,bs])=>bs.some(x=>x.toLowerCase().includes(label.toLowerCase()))).map(([pg])=>pg); return {persona:u.toUpperCase(),screen:id,route,reachableByLink:!!s,path:s||null,buttonsMentioningLabel:btnHits,pagesVisited:result[u].pagesVisited}; });
console.log(JSON.stringify(verdict,null,1)); save('i5_reachability',{verdict,crawl:Object.fromEntries(Object.entries(result).map(([k,v])=>[k,{seen:v.seen,pagesVisited:v.pagesVisited}]))});
await b.close();
