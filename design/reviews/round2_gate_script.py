import pathlib
from playwright.sync_api import sync_playwright
OUT=pathlib.Path(__file__).parent
bad=['.md','D:'+chr(92),'localhost','TODO','lorem',chr(0x2014),chr(0xa7),'tenant','AIDLC','MSOCK','Muscat','Mulkia','Kigali','China Bank','Eastspring','SBM','WealthForce','undefined','NaN','[object','sample','prototype']
url=pathlib.Path(r'D:/Microsite/Deal_Studio/design/options_workbench/workbench.html').as_uri()
SMALL="""[...document.querySelectorAll('body *')].filter(e=>e.offsetParent&&[...e.childNodes].some(n=>n.nodeType==3&&n.textContent.trim())&&parseFloat(getComputedStyle(e).fontSize)<12).map(e=>e.tagName+'.'+e.className+':'+e.textContent.trim().slice(0,20)).slice(0,8)"""
LIGHT="""[...document.querySelectorAll('body *')].filter(e=>e.offsetParent&&getComputedStyle(e).fontWeight==='300').length"""
def lanes(pg): return pg.evaluate("[...document.querySelectorAll('.lane')].map(b=>b.dataset.lane+'='+b.querySelector('.lane-c').textContent)")
def reason(pg): return pg.evaluate("document.getElementById('vReason').innerText")
def apdis(pg): return pg.evaluate("document.getElementById('vApprove').disabled")
def aplbl(pg): return pg.evaluate("document.getElementById('vApprove').innerText.replace(/\\s+/g,' ')")
def go(pg,ref):
    pg.keyboard.press('Control+k'); pg.keyboard.type(ref); pg.keyboard.press('Enter'); pg.wait_for_timeout(200)
res=[]
def ok(name,cond,extra=''):
    res.append(('PASS' if cond else 'FAIL',name,extra))
with sync_playwright() as p:
    b=p.chromium.launch()
    for w,h,theme in [(1440,900,'light'),(1440,900,'dark'),(390,844,'light'),(390,844,'dark')]:
        pg=b.new_page(viewport={'width':w,'height':h},color_scheme=theme); errs=[]
        pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
        pg.goto(url); pg.wait_for_timeout(1200)
        tag=f'{w}_{theme}'
        ov=pg.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth")
        t=pg.evaluate("document.body.innerText")
        ok(f'{tag} no overflow',ov<=0,ov); ok(f'{tag} no banned terms',not [x for x in bad if x in t],[x for x in bad if x in t])
        ok(f'{tag} no text under 12px',not pg.evaluate(SMALL),pg.evaluate(SMALL)); ok(f'{tag} no Lato Light',pg.evaluate(LIGHT)==0)
        pg.screenshot(path=str(OUT/f'01_start_{tag}.png'),full_page=(w==390))
        if w==1440 and theme=='light':
            L=lanes(pg); tot=sum(int(x.split('=')[1]) for x in L if not x.startswith('all'))
            ok('lanes sum to 412',tot==412,L)
            ok('header approved 268','268 of 412' in t)
            # name leak: blocked until fixed
            ok('C.18 first and blocked',pg.evaluate("document.querySelector('.meta .ref').textContent")=='C.18' and apdis(pg),reason(pg))
            pg.keyboard.press('a'); pg.wait_for_timeout(150)
            ok('A does not approve name leak',pg.evaluate("document.querySelector('.meta .ref').textContent")=='C.18')
            pg.click('[data-act=fixname]'); pg.wait_for_timeout(200)
            ok('approve enabled after fix',not apdis(pg),aplbl(pg))
            pg.keyboard.press('a'); pg.wait_for_timeout(250)
            ok('approved and moved on',pg.evaluate("document.querySelector('.meta .ref').textContent")!='C.18')
            pg.keyboard.press('z'); pg.wait_for_timeout(200)
            ok('Z undoes',pg.evaluate("document.querySelector('.meta .ref').textContent")=='C.18')
            # claim check
            go(pg,'B.41'); ok('B.41 blocked by claim',apdis(pg) and 'more than its source' in reason(pg),reason(pg))
            pg.screenshot(path=str(OUT/'02_claim.png'))
            pg.click('[data-act=fixclaim]'); pg.wait_for_timeout(200)
            ok('B.41 after fix goes to sign-off','sign-off' in aplbl(pg).lower(),aplbl(pg)+' | '+reason(pg))
            # fit downgrade guard
            go(pg,'E.07'); pg.keyboard.press('2'); pg.wait_for_timeout(200)
            ok('downgrade opens dialog',pg.evaluate("document.getElementById('gen').classList.contains('open')"))
            pg.screenshot(path=str(OUT/'03_downgrade.png'))
            pg.click('#genF .btn--primary'); pg.wait_for_timeout(150)
            ok('reason required',pg.evaluate("document.getElementById('gen').classList.contains('open')"))
            pg.fill('#dgWhy','Product confirmed this is configuration in R26.3.'); pg.click('#genF .btn--primary'); pg.wait_for_timeout(200)
            ok('fit changed with flag',pg.evaluate("document.querySelector('.flag--plain b').textContent").startswith('Fit lowered'))
            ok('downgrade needs sign-off','sign-off' in aplbl(pg).lower(),aplbl(pg))
            # return rules
            go(pg,'D.27'); ok('own line cannot be returned',pg.evaluate("document.getElementById('vReturn').disabled"))
            go(pg,'C.24'); pg.keyboard.press('r'); pg.wait_for_timeout(200)
            vis=pg.evaluate("(()=>{const r=document.getElementById('retNote').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})()")
            ok('return note visible',vis)
            ok('return goes to owner, not self','Daniel Mensah' in pg.evaluate("document.querySelector('.retform label').textContent"))
            pg.screenshot(path=str(OUT/'04_return.png'))
            pg.keyboard.type('Check the R27.1 date with the roadmap owner.')
            pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
            ok('Esc warns before discarding',pg.evaluate("!!document.getElementById('retNote')"))
            ok('approve disabled while note open',apdis(pg))
            pg.keyboard.press('Enter'); pg.wait_for_timeout(200)
            ok('returned','Returned' in pg.evaluate("document.body.innerText"))
            # signoff by Sofia
            pg.click('#userBtn'); pg.click('[data-me=SC]'); pg.wait_for_timeout(200)
            go(pg,'B.52'); ok('Sofia signs off costed',aplbl(pg).startswith('Sign off'),aplbl(pg))
            go(pg,'A.07'); ok('Sofia cannot approve answers',apdis(pg),reason(pg))
            pg.click('#userBtn'); pg.click('[data-me=AR]'); pg.wait_for_timeout(200)
            # search by word
            pg.keyboard.press('Control+k'); pg.keyboard.type('roadmap'); pg.wait_for_timeout(150)
            n=pg.evaluate("document.querySelectorAll('#cmdList [data-i]').length"); ok('search finds roadmap lines',n>=5,n); pg.keyboard.press('Escape')
            # grid + costs totals
            pg.click('[data-lane=costs]'); pg.keyboard.press('g'); pg.wait_for_timeout(300)
            rows=pg.evaluate("document.querySelectorAll('#grid tbody tr[data-ref]').length"); foot=pg.evaluate("(document.querySelector('#grid tfoot')||{}).innerText||''")
            ok('grid lists 14 cost lines (E.07 lowered earlier)',rows==14,rows); ok('grid totals money',chr(163) in foot,foot)
            pg.screenshot(path=str(OUT/'05_grid_costs.png'))
            pg.click('#grid tbody tr[data-ref]:nth-child(3)'); pg.wait_for_timeout(150)
            sel=pg.evaluate("document.querySelector('#grid tr[aria-selected=true]').dataset.ref"); ok('grid row selects the line',sel!='A.31',sel)
            pg.click('[data-lane=all]'); pg.wait_for_timeout(200); pg.screenshot(path=str(OUT/'06_grid_all.png'))
            pg.keyboard.press('g')
            # held by + check + reader
            pg.click('#readyStat'); pg.wait_for_timeout(200); pg.screenshot(path=str(OUT/'07_check.png')); pg.keyboard.press('Escape')
            pg.click('#scoreStat'); pg.wait_for_timeout(200); pg.screenshot(path=str(OUT/'08_score.png')); pg.keyboard.press('Escape')
            pg.keyboard.press('b'); pg.wait_for_timeout(300); pg.screenshot(path=str(OUT/'09_reader.png'))
            ok('reader hides internals',not any(x in pg.evaluate("document.getElementById('readerIn').innerText") for x in ['Strong match','days left','Asha']))
            pg.keyboard.press('Escape')
            pg.click('[data-lane=confident]'); pg.click('#bulkOpen'); pg.wait_for_timeout(200); pg.screenshot(path=str(OUT/'10_bulk.png'))
            pg.click('#genF .btn--primary'); pg.wait_for_timeout(200)
            L=lanes(pg); ok('bulk leaves needs and costs alone','needs=' in L[0] and 'confident=0' in ' '.join(L),L)
        if w==390 and theme=='light':
            pg.click('.row >> nth=1'); pg.wait_for_timeout(500)
            top=pg.evaluate("document.getElementById('focusTop').getBoundingClientRect().top")
            ok('390 row tap shows the line',top<300,top)
            pg.screenshot(path=str(OUT/'11_mobile_detail.png'))
            pg.keyboard.press('g'); pg.wait_for_timeout(300)
            ov=pg.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth"); ok('390 grid no page overflow',ov<=0,ov)
            pg.screenshot(path=str(OUT/'12_mobile_grid.png'))
        ok(f'{tag} console clean',not errs,errs[:3])
        pg.close()
    b.close()
for r in res: print(*r)
print(sum(1 for r in res if r[0]=='FAIL'),'fails of',len(res))
