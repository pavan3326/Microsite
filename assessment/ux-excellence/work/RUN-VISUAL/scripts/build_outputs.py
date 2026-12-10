import json, csv, collections, statistics
ROOT='D:/Microsite/Deal_Studio/assessment/ux-excellence'
L=lambda f:[json.loads(l) for l in open(f,encoding='utf-8')]
sw=L('sweep.jsonl'); dark=L('dark.jsonl'); chk={r['screen']:r for r in L('checks.jsonl')}; stress=L('stress.jsonl'); kbd=L('kbd.jsonl')+L('kbd2.jsonl')
# the 74th record is the DS-SBX-04 fallback as OPS
by=collections.OrderedDict()
for r in sw:
    key=r['screen'] if not (r['screen']=='DS-SBX-04' and r['persona']=='OPS') else 'DS-SBX-04#OPS'
    by[key]=r
dk={r['screen']:r for r in dark if r.get('mode')=='dark'}
sysd={r['screen']:r for r in dark if r.get('mode')=='system'}
rows=[]
for k,r in by.items():
    ax=r.get('axe',[]); cnt=collections.Counter(v['impact'] for v in ax)
    top=';'.join(f"{v['id']}({v['nodes']})" for v in sorted(ax,key=lambda v:['critical','serious','moderate','minor'].index(v['impact'])))
    m=r.get('m390',{}); st=r.get('state',{}); c=chk.get(r['screen'],{})
    loads='yes' if r.get('ok') and r.get('finalUrl')==r['url'] else ('redirected to '+str(r.get('finalUrl')) if r.get('ok') else 'no')
    d=dk.get(r['screen'])
    if d and r['persona']==d['persona']:
        n=sum(x['nodes'] for x in d.get('contrast',[]))
        darkok='yes' if n==0 else f'no: {n} contrast failures'
        s=sysd.get(r['screen'])
        if s:
            ns=sum(x['nodes'] for x in s.get('contrast',[])); darkok+=f'; System theme: {ns} contrast failures'
    else: darkok='not tested'
    notes=[]
    if st.get('empties'): notes.append('empty state: '+' | '.join(st['empties'][:2]))
    if st.get('errors') and r['screen']!='DS-ADM-07': notes.append('error text: '+' | '.join(st['errors'][:2]))
    if m.get('offscreenControls'): notes.append(f"390: {m['offscreenControls']} controls off screen ({', '.join(m['offscreenSample'])})")
    if c.get('placeholderOnly'): notes.append(f"{c['placeholderOnly']} of {c['fields']} fields named by placeholder only")
    if c.get('smallTextNodes'): notes.append(f"{c['smallTextNodes']} text nodes under 12 px")
    if c.get('minBorderRatio') is not None and c['minBorderRatio']<3: notes.append(f"field border {c['minBorderRatio']}:1")
    if k=='DS-SBX-04': notes.append('PIT is a prospect code; the studio sends it to staff sign-in. Rerun as OPS (Read) in next row')
    if k=='DS-SBX-04#OPS': notes.append('fallback persona OPS (Read)')
    if r['screen']=='DS-GLB-12': notes.append('opened directly as SEL; shows the no-access page as designed')
    ev=[r.get('shot1440',''),r.get('shot390','')]
    if d and r['persona']==d['persona']: ev.append(d.get('shot',''))
    rows.append({'screen':r['screen'],'persona':r['persona'] or 'signed out','route':r['route'],'loads ok':loads,
        'console errors':len(r.get('console',[])),'failed calls':len(r.get('failed',[])),
        'axe critical':cnt.get('critical',0),'axe serious':cnt.get('serious',0),'axe moderate':cnt.get('moderate',0),
        'top rules':top,'load ms':r.get('loadMs'),'heading':(st.get('h1') or ['none'])[0],
        'overflow 390':('yes ('+str(m.get('scrollWidth'))+' px)') if m.get('overflow') else ('no' if 'overflow' in m else 'not measured'),
        'dark ok':darkok,'notes':'; '.join(notes),'evidence':' | '.join(e for e in ev if e)})
with open(f'{ROOT}/work/RUN-VISUAL/screen_runtime.csv','w',newline='',encoding='utf-8') as f:
    w=csv.DictWriter(f,fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
axe={'tool':'axe-core '+sw[0]['axeVersion'],'env':'H2 only','viewport':'1440x900 light (dark and System-dark runs separately)','run':sw[0]['ts'][:10],
     'screens':[{'screen':r['screen'],'persona':r['persona'],'url':r['url'],'violations':r.get('axe',[])} for r in by.values()],
     'dark':[{k:d.get(k) for k in ('mode','screen','persona','dataTheme','bodyBg','axeIds','contrast','maxLightIslandPct','shot')} for d in dark if d.get('mode')],
     'dark_control':[d for d in dark if d.get('control')],
     'extra_checks':list(chk.values())}
json.dump(axe,open(f'{ROOT}/evidence/accessibility/axe_studio.json','w',encoding='utf-8'),indent=1)
json.dump({'env':'H2 only; studio served by the Angular dev server (unminified, watch mode), API in-memory H2','measure':'loadMs = time from page.goto start to Playwright networkidle (no requests for 500 ms, so it includes that 500 ms window); dclMs = goto start to DOMContentLoaded; fresh browser context per screen (cold cache, demo sign-in on every load)',
  'screens':[{k:r.get(k) for k in ('screen','persona','url','dclMs','loadMs','attempts','nav','failed','console','apiRequests')} for r in by.values()]},open(f'{ROOT}/evidence/performance/load_studio.json','w',encoding='utf-8'),indent=1)
json.dump({'keyboard':kbd,'stress':stress},open(f'{ROOT}/evidence/runtime/keyboard_stress_studio.json','w',encoding='utf-8'),indent=1)
Ls=[r['loadMs'] for r in by.values() if r.get('loadMs')]
print(len(rows),'rows; load median',statistics.median(Ls),'p90',sorted(Ls)[int(.9*len(Ls))],'max',max(Ls),'min',min(Ls))
print('screens with critical',sum(1 for x in rows if x['axe critical']),'serious',sum(1 for x in rows if x['axe serious']))
print('placeholder-only screens',sum(1 for c in chk.values() if c.get('placeholderOnly')),'border<3 screens',sum(1 for c in chk.values() if c.get('bordersBelow3')))
print('transfer median KB',statistics.median([r['nav']['transferKB'] for r in by.values() if r.get('nav')]))
