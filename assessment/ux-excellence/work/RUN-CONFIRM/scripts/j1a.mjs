import {launch,ctx,go,shot,text,S,save} from './lib.mjs';
const b=await launch(); const c=await ctx(b); const p=await c.newPage();
await go(p,S+'/presales/ds-bid-01?demoUser=bid',4000);
const sec=p.locator('main');
const inputs=await sec.locator('input,select,button,[role=combobox]').evaluateAll(es=>es.map(e=>e.tagName+'|'+(e.type||'')+'|'+(e.getAttribute('data-testid')||'')+'|'+(e.getAttribute('aria-label')||e.innerText||'').slice(0,40).replace(/\n/g,' ')));
console.log(inputs.join('\n'));
await sec.getByText('Choose an opportunity').first().click(); await p.waitForTimeout(700);
console.log('OPTS',await p.locator('[role=option]').allInnerTexts());
await b.close();
