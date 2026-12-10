# Builds room_runtime.csv from the sweep and edge JSON. Read-only over evidence.
import json, csv
R = 'D:/Microsite/Deal_Studio/assessment/ux-excellence/'
d = json.load(open(R + 'evidence/runtime/room_sweep_all.json', encoding='utf-8'))
a = {(x['screen'], x['persona'], x['width'], x['theme']): x for x in json.load(open(R + 'evidence/accessibility/axe_room.json', encoding='utf-8'))}
e = json.load(open(R + 'evidence/runtime/room_edges.json', encoding='utf-8'))
CAN = {
 ('DR-ROOM-01','PBE'): 'Reads note, what we heard, next step and team; 9 page cards (4 tagged For you to do); Ask us a question link.',
 ('DR-ROOM-01','PSP'): 'Reads note, next step and team; cards for plan, proposal, requirements, journeys, features, questions.',
 ('DR-ROOM-01','PIT'): 'Reads note and team; cards for requirements, questions, proposal, hosting, documents, sandbox. No next step shown.',
 ('DR-ROOM-01','PPR'): 'Reads note and team; cards for questions, proposal, documents. No next step shown.',
 ('DR-ROOM-02','PBE'): 'Reads journey cards. No controls.',
 ('DR-ROOM-02','PSP'): 'Reads journey cards. No controls. Page not in rail; reached from home card.',
 ('DR-ROOM-03','PBE'): 'Filters by layer (5 chips); reads coverage tiles; link to Choose features.',
 ('DR-ROOM-04','PBE'): 'Filters by area and code, searches, expands each answer.',
 ('DR-ROOM-04','PIT'): 'Technical requirements only (area filter hidden); search and expand answers.',
 ('DR-ROOM-04','PSP'): 'Same as PBE, read only. Not in rail; from home card or section tab.',
 ('DR-ROOM-05','PBE'): 'Toggles 10 feature checkboxes (not exercised: read-only run).',
 ('DR-ROOM-05','PSP'): 'Checkboxes disabled; banner explains: Harriet Cole picks the features.',
 ('DR-ROOM-06','PBE'): 'Palette buttons, name, colour and hex fields, logo upload, Save brand (not exercised).',
 ('DR-ROOM-07','PIT'): 'Six decision groups (cards, two sliders), live estimate, Save hosting choices (not exercised).',
 ('DR-ROOM-07','PSP'): 'All choices disabled; banner explains the IT lead sets them; sees live estimate.',
 ('DR-ROOM-08','PIT'): 'Name field and Accept NDA (disabled until name typed); 3 downloads open, 3 locked by NDA; category filter.',
 ('DR-ROOM-08','PPR'): 'Category filter and 3 open downloads; 3 locked downloads disabled; banner explains the IT lead signs the NDA.',
 ('DR-ROOM-09','PBE'): 'Topic chips, question box, Send question (not sent), answered and waiting filters.',
 ('DR-ROOM-09','PIT'): 'Same as PBE.',
 ('DR-ROOM-09','PSP'): 'Same as PBE.',
 ('DR-ROOM-09','PPR'): 'Same as PBE.',
 ('DR-ROOM-10','PSP'): 'Mark done on 5 of our-side steps (not exercised).',
 ('DR-ROOM-10','PBE'): 'Read only; line says Your sponsor ticks your side\'s steps. Steps show no buttons.',
 ('DR-ROOM-11','PSP'): 'Accept proposal enabled; note field; Request a change disabled until text typed (reason not stated). Not clicked.',
 ('DR-ROOM-11','PPR'): 'Read only; line says Your sponsor can request a change or accept. Not in rail.',
 ('DR-ROOM-11','PIT'): 'Read only; same line. Not in rail; home card says once we share it, yet it is shown.',
 ('DR-ROOM-12','PBE'): 'Reads Ready to use 100 percent, milestones, data counts; link to Try the sandbox.',
 ('DR-ROOM-12','PIT'): 'Same as PBE.',
 ('DR-ROOM-13','PBE'): 'Three Start guided session buttons (not clicked); address shown as plain text.',
 ('DR-ROOM-13','PIT'): 'Same as PBE.',
}
ISS = {
 'DR-ROOM-01': 'Help shows screen id; next step overdue (8 Jan) shown as Due with no cue',
 'DR-ROOM-03': 'axe serious: white on gold 3.57:1 action link; dark: 10 coverage chips fail',
 'DR-ROOM-04': '',
 'DR-ROOM-05': '',
 'DR-ROOM-06': 'Hex text fields unnamed; preview button 2.71:1; aside nested in main',
 'DR-ROOM-07': 'aside nested in main; UK-only regions and FCA wording; axe 1.12:1 hit on total label is a false positive (dark box)',
 'DR-ROOM-08': '"1 downloads" plural',
 'DR-ROOM-09': '',
 'DR-ROOM-10': 'Past-due step shown as Due',
 'DR-ROOM-11': 'Shown as Ready for your review while plan says Proposal shared by 22 Jan; decision box below whole document at 390; aside nested in main',
 'DR-ROOM-12': 'Ready to use 100% while plan says sandbox ready by 20 Jan; milestone state not exposed to screen readers; white on gold 3.57:1',
 'DR-ROOM-13': '',
}
rows = []
for r in d:
  k = (r['screen'], r['persona'], r['width'], r['theme'])
  v = a[k]['violations']
  cs = sum(1 for x in v if x['impact'] in ('critical', 'serious'))
  crit = sum(1 for x in v if x['impact'] == 'critical'); ser = sum(1 for x in v if x['impact'] == 'serious')
  rows.append({'screen': r['screen'], 'persona': r['persona'], 'width': r['width'], 'theme': r['theme'],
    'loads_ok': 'yes' if r['ok'] and r['h1'] and 'available' not in r['h1'] else 'no',
    'console_errors': len(r['console']), 'failed_calls': len(r['failed']) and '; '.join(f.split(' ')[1].split('/api/ds/v1')[-1] + ' aborted' for f in r['failed']) or 0,
    'axe_critical_serious': f'{crit}/{ser}', 'axe_other': ', '.join(f"{x['id']}:{x['impact']}" for x in v if x['impact'] not in ('critical', 'serious')),
    'load_ms_dcl': r['dclMs'], 'load_ms_idle': r['idleMs'], 'overflow_390': ('n/a' if r['width'] != 390 else ('yes' if r['overflow'] else 'no')),
    'what_they_can_do': CAN[(r['screen'], r['persona'])], 'issues': ISS.get(r['screen'], ''), 'evidence': r['screenshot']})
for x in e:
  if 'width' not in x: continue
  rows.append({'screen': x['id'], 'persona': (x['persona'] or 'none').upper(), 'width': x['width'], 'theme': 'light',
    'loads_ok': 'yes', 'console_errors': len(x['console']), 'failed_calls': '; '.join(f.split(' ')[0] + ' ' + f.split('/api/ds/v1')[-1] for f in x['failed'] if '/api/' in f) or 0,
    'axe_critical_serious': f"{sum(1 for v in x['axe'] if v['impact']=='critical')}/{sum(1 for v in x['axe'] if v['impact']=='serious')}",
    'axe_other': ', '.join(f"{v['id']}:{v['impact']}" for v in x['axe'] if v['impact'] not in ('critical','serious')),
    'load_ms_dcl': x['dclMs'], 'load_ms_idle': '', 'overflow_390': ('n/a' if x['width'] != 390 else ('yes' if x['overflow'] else 'no')),
    'what_they_can_do': f"Case {x['name']}: lands on {x['url']} with heading '{x['h1']}'",
    'issues': {'invite-missing': 'No action offered', 'invite-invalid': 'No action; console logs expected 404', 'invite-expired': 'Names inviter, no contact action; console logs expected 403', 'invite-revoked': 'Names inviter, no contact action', 'invite-expiredjwt': 'Treated as unknown link', 'login': 'Demo picker lists guests, usernames and demo password hint', 'unsigned-home': 'Sent to demo sign-in, not told to use the invite', 'signed-out': 'Sign in goes to demo picker; no main landmark', 'no-access': 'Random REF; echoes address with demoUser'}.get(x['name'], 'Same not-available page; random REF' if 'notgranted' in x['name'] or x['name'] in ('unknown-route','unbuilt') else ''),
    'evidence': x['screenshot']})
f = open(R + 'work/RUN-ROOM/room_runtime.csv', 'w', newline='', encoding='utf-8')
w = csv.DictWriter(f, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows); f.close()
print(len(rows))
