import {launch,ctx,go,shot,text,S,R,save} from './lib.mjs';
const b=await launch(); const c=await ctx(b); const p=await c.newPage(); const out={};
await go(p,S+'/home?demoUser=buh',4000);
out.rail=await p.locator('[data-testid^="PP-GLB-01__rail-"]').allInnerTexts();
out.homeShot=await shot(p,'i3_home_buh_1440_light');
out.home=(await text(p)).split('Collapse menu')[1]?.slice(0,1500);
for (const u of ['/leadership','/leadership/ds-ldr-01','/leadership/ds-ldr-02','/leadership/ds-ldr-03']){
  await go(p,S+u,4000);
  out[u]={url:p.url(), text:(await text(p)).split('Collapse menu')[1]?.slice(0,700), shot:await shot(p,'i3'+u.replace(/\//g,'_')+'_buh_1440_light')};
}
console.log(JSON.stringify(out,null,1)); save('i3_buh_leadership',out); await b.close();
