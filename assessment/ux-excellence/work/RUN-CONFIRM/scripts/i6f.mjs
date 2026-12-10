import {launch,ctx,go,shot,S,save} from './lib.mjs';
const b=await launch(); const c=await ctx(b); const p=await c.newPage();
await go(p,S+'/knowledge/ds-knw-11?demoUser=plp',4000);
await p.locator('main select').first().selectOption({label:'eMACH.ai Core'}); await p.waitForTimeout(2500);
const out={core:(await p.locator('main').innerText()).slice(-700), shot:await shot(p,'i6_knw11_core_plp_1440_light')};
console.log(JSON.stringify(out,null,1)); save('i6f_core_plp',out); await b.close();
