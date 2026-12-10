import {launch,ctx,go,S} from './lib.mjs';
const b=await launch(); const c=await ctx(b); const p=await c.newPage();
await go(p,S+'/presales/ds-bid-01?demoUser=bid',4000);
console.log(await p.locator('main').count());
await p.locator('mat-select').filter({hasText:'Choose an opportunity'}).first().click(); await p.waitForTimeout(500);
await p.locator('[role=option]').filter({hasText:/Harrowgate/}).first().click(); await p.waitForTimeout(800);
console.log(await p.evaluate(()=>[...document.querySelectorAll('input')].map(i=>i.type+'|'+i.readOnly+'|'+i.disabled+'|'+(i.offsetParent!==null)+'|'+i.id+'|'+(i.closest('main')?'inmain':'out'))));
await b.close();
