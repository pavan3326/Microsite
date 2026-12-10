import csv, json, re
rows=[]
for r in csv.DictReader(open('../../DISC/screen_inventory.csv',encoding='utf-8')):
    if r['app']!='Studio' or not r['route'].startswith('/'): continue
    pm=r['personas_modes']; route=r['route'].split(' ')[0]
    pairs=re.findall(r'([A-Z]{3}):(Work|Read|Review)',pm)
    persona=next((p for p,m in pairs if m=='Work'),None) or next((p for p,m in pairs if m=='Read'),None)
    mode='Work' if any(m=='Work' for p,m in pairs) else ('Read' if persona else '')
    sid=r['screen_id']
    if sid in ('DS-HOM-01','DS-GLB-12'): persona,mode='SEL','signed-in'
    if sid in ('DS-GLB-00','DS-GLB-13'): persona,mode=None,'signed-out'
    area=route.strip('/').split('/')[0] or 'root'
    if sid.startswith('DS-GLB') or sid=='DS-HOM-01': area='global'
    q=[]
    if persona: q.append('demoUser='+persona.lower())
    if route.startswith('/presales/'): q.append('bid=BID-2027-002')
    url=route+('?'+'&'.join(q) if q else '')
    rows.append(dict(screen=sid,console=r['console'],route=route,url=url,persona=persona or '',mode=mode,area=area,maturity=r['maturity']))
json.dump(rows,open('screens.json','w'),indent=1)
print(len(rows))
for x in rows: print(x['screen'],x['persona'],x['url'])
