import {launch,ctx,go,shot,S,R,save} from './lib.mjs';
const b=await launch(); const out={};
for(const [base,path,u,name] of [[S,'/deal-studio/ds-stu-02?room=RM-NEW-101','sel','stu02'],[R,'/proposal/dr-room-11','psp','room11'],[S,'/presales/ds-bid-04?bid=BID-2027-004','fnl','bid04']]){
  const c=await ctx(b,{width:390,height:844,theme:'dark'}); const p=await c.newPage(); await go(p,base+path+(path.includes('?')?'&':'?')+'demoUser='+u,4500);
  const bg=await p.evaluate(()=>getComputedStyle(document.body).backgroundColor); const sw=await p.evaluate(()=>document.documentElement.scrollWidth);
  out[name]={bodyBg:bg,scrollWidth:sw,shot:await shot(p,`rc_${name}_${u}_390_dark`)};
  await p.getByTestId('PP-GLB-07__trigger').click().catch(()=>{}); await p.waitForTimeout(600);
  out[name].userMenu=(await p.locator('[role=menu]').allInnerTexts().catch(()=>[])).join(' | ').slice(0,300);
  await c.close();
}
console.log(JSON.stringify(out,null,1)); save('rc_dark_390',out); await b.close();
