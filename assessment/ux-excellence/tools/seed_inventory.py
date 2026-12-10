"""Seeds the shared assessment inventory from the repo's own scope masters and generated screen policy.
Read-only: imports scope/data and reads app.routes.ts files; writes only under assessment/ux-excellence/."""
import sys, json, csv, re, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[3]
OUT = ROOT / 'assessment' / 'ux-excellence'
sys.path.insert(0, str(ROOT / 'scope' / 'data'))
import masters, screen_policy, scope_items  # noqa

def w(name, header, rows):
    p = OUT / 'work' / name
    with open(p, 'w', newline='', encoding='utf-8') as f:
        c = csv.writer(f); c.writerow(header); c.writerows(rows)
    return len(rows)

personas = [list(p[:6]) for p in masters.PERSONAS]
consoles = [list(c) for c in masters.CONSOLES]
uj = [list(j[:9]) for j in masters.UJ]
ev = [list(e[:7]) for e in masters.EV]
menu = screen_policy.MENU
screens = []
for s in screen_policy.SCREENS:
    scope, sid, roles = s[0], s[1], s[2]
    screens.append([sid, scope, menu.get(sid, ''), ' '.join(f"{r}:{v[0]}" for r, v in roles.items()),
                    ' | '.join(f"{r}: {v[1]}" for r, v in roles.items())])
items = [[str(x) for x in i[:13]] for i in scope_items.ITEMS]

def routes(path):
    t = (ROOT / path).read_text(encoding='utf-8')
    return sorted(set(re.findall(r"path:\s*'([^']*)'", t))), sorted(set(re.findall(r"'((?:DS|DR)-[A-Z]+-\d+)'", t)))
studio_paths, studio_ids = routes('app/ui/projects/studio/src/app/app.routes.ts')
room_paths, room_ids = routes('app/ui/projects/deal-room/src/app/app.routes.ts')

counts = {
  'personas': w('seed_personas.csv', ['persona_id','name','application','group','responsibility','source_refs'], personas),
  'consoles': w('seed_consoles.csv', ['console_id','name','side'], consoles),
  'journeys': w('seed_journeys.csv', ['journey_id','group','name','personas','trigger','outcome','steps','source','maturity_label'], uj),
  'events': w('seed_events.csv', ['event_id','category','name','trigger','raised_by','consumed_by','source'], ev),
  'policy_screens': w('seed_policy_screens.csv', ['screen_id','scope_item','menu_label','persona_modes','persona_purposes'], screens),
  'scope_items': w('seed_scope_items.csv', ['scope_id','workstream','l0','console','title','personas','type','nb','wave','journeys','events','maturity','size'], items),
  'studio_route_ids': len(studio_ids), 'room_route_ids': len(room_ids),
  'studio_paths': len(studio_paths), 'room_paths': len(room_paths),
}
pol = {s[0] for s in screens}
routed = set(studio_ids) | set(room_ids)
json.dump({'counts': counts,
           'policy_screens_not_routed': sorted(pol - routed),
           'routed_not_in_policy': sorted(routed - pol),
           'studio_route_ids': studio_ids, 'room_route_ids': room_ids,
           'studio_paths': studio_paths, 'room_paths': room_paths},
          open(OUT / 'work' / 'seed_summary.json', 'w', encoding='utf-8'), indent=1)
print(json.dumps(counts))
print('policy not routed:', sorted(pol - routed))
print('routed not in policy:', sorted(routed - pol))
