import {launch,ctx,go,shot,S,save} from './lib.mjs';
const b=await launch(); const log=[]; let clicks=0, fields=0, screens=0; const T0=Date.now(); const mark=(s)=>log.push({t_ms:Date.now()-T0,step:s,clicks,fields,screens});
let c=await ctx(b); let p=await c.newPage(); p.setDefaultTimeout(15000);
const open=async(u)=>{ await p.goto(u,{waitUntil:'domcontentloaded'}); screens++; };
const click=async(l)=>{ await l.click(); clicks++; };
const fill=async(l,v)=>{ await l.fill(v); fields++; };
// Context: bid set up (not part of the journey clock but measured)
await open(S+'/presales/ds-bid-01?demoUser=bid'); await p.locator('main mat-select').first().waitFor(); mark('bid set up screen ready');
const ms=()=>p.locator('main mat-select'); const pickN=async(n,re)=>{ await click(ms().nth(n)); await click(p.locator('[role=option]').filter({hasText:re}).first()); fields++; };
await pickN(0,/Kestrel/); const t=p.locator('main input'); await fill(t.nth(0),'05/02/2027'); await t.nth(0).blur(); await fill(t.nth(1),'17:00'); await t.nth(1).blur();
await pickN(1,/London/); await pickN(3,/UK numeric/); await click(p.getByTestId('DS-BID-01__next'));
await p.getByTestId('DS-BID-01__section-code-0').waitFor();
for(let i=0;i<6;i++){ await click(p.locator('main mat-select').filter({hasText:'Choose a lead'}).first()); await click(p.locator('[role=option]').first()); fields++; }
await click(p.getByTestId('DS-BID-01__next'));
for(let i=0;i<3;i++){ await click(p.locator('main mat-select').filter({hasText:'Choose a person'}).first()); await click(p.locator('[role=option]').first()); fields++; }
await click(p.getByTestId('DS-BID-01__next')); await click(p.getByTestId('DS-BID-01__create'));
await p.waitForURL(/ds-bid-02\?bid=/); screens++; await p.locator('main input[type=file]').waitFor({state:'attached'});
const bid=new URL(p.url()).searchParams.get('bid'); mark('bid created ('+bid+'), import screen ready');
const setup={clicks,fields,screens,ms:Date.now()-T0}; clicks=0; fields=0; screens=1; const J0=Date.now();
const jm=(s)=>log.push({journey_ms:Date.now()-J0,step:s,clicks,fields,screens});
await p.locator('main input[type=file]').setInputFiles('D:/Microsite/Deal_Studio/assessment/ux-excellence/work/RUN-CONFIRM/scripts/rc_synthetic_rfp.csv'); clicks++; fields++;
await p.getByTestId('DS-BID-02__read').waitFor(); jm('file read, columns guessed');
await click(p.getByTestId('DS-BID-02__read')); await p.getByTestId('DS-BID-02__commit').waitFor(); jm('lines checked');
await p.getByTestId('DS-BID-02__accept-counts').check(); clicks++; await click(p.getByTestId('DS-BID-02__commit'));
await p.getByTestId('DS-BID-02__to-workbench').waitFor(); jm('3 lines created');
await shot(p,'j1_timed_lines_created_bid_1440_light'); await c.close();
c=await ctx(b); p=await c.newPage(); p.setDefaultTimeout(15000);
// FNL picks up: from Home, not by typed URL? (Home -> Workbench rail, then pick the bid)
await open(S+'/presales/ds-bid-04?bid='+bid+'&demoUser=fnl'); await p.getByTestId('DS-BID-04__approve').waitFor(); jm('FNL workbench ready on first line');
await click(p.getByTestId('DS-BID-04__approve')); await p.waitForFunction(()=>/1 of 3 approved/.test(document.body.innerText),null,{timeout:15000}); jm('first answer approved');
await shot(p,'j1_timed_first_approved_fnl_1440_light');
const r={setup,journey:log.filter(x=>x.journey_ms!==undefined),setupLog:log.filter(x=>x.t_ms!==undefined),bid}; console.log(JSON.stringify(r,null,1)); save('j1_timed',r); await b.close();
