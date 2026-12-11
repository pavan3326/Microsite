"""Writes admin.seed.generated.ts: the rows the admin stand-in starts from, read from the service's own migrations
(common, demo and h2, in Flyway order) so the stand-in and a fresh demo database hold the same people, grants, scopes,
lists, deals, product lines, the waiting request and last quarter's review. Run: python gen-admin-seed.py
Only the INSERT shapes these tables use are understood; an unknown shape stops the run rather than being skipped."""
import json, re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
MIG = HERE.parents[6] / 'db' / 'migration'
FILES = sorted((p for d in ('common', 'demo', 'h2') for p in (MIG / d).glob('V*__*.sql')),
               key=lambda p: int(re.match(r'V(\d+)__', p.name).group(1)))

def statements(text):
    text = chr(10).join(l for l in text.splitlines() if not l.lstrip().startswith('--'))
    out, buf, q = [], [], False
    for ch in text:
        buf.append(ch)
        if ch == "'":
            q = not q
        elif ch == ';' and not q:
            out.append(''.join(buf).strip()); buf = []
    return [re.sub(r'^\s*(--[^\n]*\n\s*)*', '', s) for s in out]

def values(s):
    """Literal tuple items: strings, NULL, numbers, TIMESTAMP/DATE literals, and (subqueries) kept as text."""
    out, i, n = [], 0, len(s)
    while i < n:
        c = s[i]
        if c in ' ,\n\t':
            i += 1; continue
        if c == "'":
            j, v = i + 1, []
            while True:
                if s[j] == "'" and j + 1 < n and s[j + 1] == "'":
                    v.append("'"); j += 2
                elif s[j] == "'":
                    break
                else:
                    v.append(s[j]); j += 1
            out.append(''.join(v)); i = j + 1
        elif c == '(':
            depth, j = 0, i
            while True:
                if s[j] == '(': depth += 1
                elif s[j] == ')':
                    depth -= 1
                    if depth == 0: break
                j += 1
            out.append(('SUB', s[i:j + 1])); i = j + 1
        else:
            m = re.match(r"(TIMESTAMP|DATE)\s+'([^']*)'|NULL|-?\d+(\.\d+)?|[A-Za-z_][A-Za-z_0-9.]*", s[i:])
            if not m: raise SystemExit(f'cannot read {s[i:i+40]!r}')
            t = m.group(0)
            out.append(m.group(2) if m.group(1) else None if t == 'NULL' else int(t) if re.fullmatch(r'-?\d+', t) else ('ID', t))
            i += len(t)
    return out

def top_from(s):
    """Where the outer SELECT's FROM starts: outside quotes and brackets."""
    depth, q = 0, False
    for i, ch in enumerate(s):
        if ch == "'":
            q = not q
        elif not q and ch == '(':
            depth += 1
        elif not q and ch == ')':
            depth -= 1
        elif not q and depth == 0 and re.match(r'\sFROM\s', s[i:i + 6]):
            return i
    raise SystemExit('no FROM in ' + s[:60])

seed = {k: [] for k in ('people', 'grants', 'roles', 'scopes', 'lists', 'values', 'deals', 'lines', 'lineRegions',
                        'lineTypes', 'groups', 'requests', 'reviews', 'reviewItems', 'team')}
def person_id(login):
    return next(p['userId'] for p in seed['people'] if p['login'] == login)

INS = re.compile(r'INSERT INTO (\w+) \(([^)]*)\)\s*(VALUES|SELECT)\s*(.*)', re.S)
for f in FILES:
    for st in statements(f.read_text(encoding='utf-8')):
        if st.startswith('UPDATE DS_CFG_LIST_VALUE SET PROTECTED'):
            fixed = {l['code'] for l in seed['lists'] if l['fixed']}
            for v in seed['values']:
                if v['list'] in fixed or (v['list'] == 'MEETING_VISIBILITY' and v['code'] in ('DEAL_TEAM', 'COMMERCIAL_IN_CONFIDENCE')):
                    v['protected'] = True
            continue
        # A role renamed in a later migration (V212: SEL is the Sales lead) is renamed here too.
        rn = re.search(r"UPDATE DS_IAM_ROLE SET ROLE_NAME = '([^']*)' WHERE ROLE_CODE = '(\w+)'", st)
        if rn:
            for r in seed['roles']:
                if r['code'] == rn.group(2):
                    r['name'] = rn.group(1)
            continue
        rg = re.search(r"UPDATE DS_IAM_ROLE SET ROLE_GROUP = '([^']*)' WHERE ROLE_GROUP = '([^']*)'", st)
        if rg:
            for r in seed['roles']:
                if r.get('group') == rg.group(2):
                    r['group'] = rg.group(1)
            continue
        m = INS.match(st)
        if not m: continue
        table, cols, kind, rest = m.group(1), [c.strip() for c in m.group(2).split(',')], m.group(3), m.group(4)
        wanted = {'DS_IAM_USER', 'DS_IAM_ROLE_GRANT', 'DS_IAM_ROLE', 'DS_CFG_SCOPE', 'DS_CFG_LIST', 'DS_CFG_LIST_VALUE',
                  'DS_BID_BID', 'DS_CFG_PRODUCT_LINE', 'DS_CFG_PRODUCT_LINE_REGION', 'DS_CFG_PRODUCT_LINE_OPP_TYPE',
                  'DS_IAM_OWNER_GROUP', 'DS_IAM_GRANT_REQUEST', 'DS_IAM_ACCESS_REVIEW', 'DS_BID_TEAM'}
        if table not in wanted: continue
        if kind == 'VALUES':
            vals = values(rest.rstrip(';').strip()[1:-1])
            row = dict(zip(cols, vals)); where = None
        else:
            body = rest.rstrip(';')
            if table == 'DS_BID_TEAM':
                refs = re.findall(r"BID_REF = '([^']+)'", body); logins = re.findall(r"LOGIN = '([^']+)'", body)
                seed['team'].append({'bidRef': refs[0], 'login': logins[0], 'role': re.findall(r"'([^']*)'", body)[2]}); continue
            at = top_from(body)
            vals = values(body[:at]); row = dict(zip(cols, vals)); where = body[at:]
        if table == 'DS_IAM_USER':
            seed['people'].append({'userId': len(seed['people']) + 1, 'login': row['LOGIN'], 'name': row['DISPLAY_NAME'],
                'email': row.get('EMAIL'), 'jobTitle': row.get('JOB_TITLE'), 'region': row.get('REGION_CODE'),
                'source': row.get('SOURCE', 'DIRECTORY'), 'status': 'ACTIVE', 'version': 1})
        elif table == 'DS_IAM_ROLE_GRANT':
            login = re.search(r"LOGIN = '([^']+)'", where).group(1)
            # SELECT USER_ID, <the rest>: the first select item is USER_ID itself
            r = dict(zip(cols, [('ID', 'USER_ID')] + vals[1:])) if vals and vals[0] == ('ID', 'USER_ID') else row
            seed['grants'].append({'grantId': len(seed['grants']) + 1, 'userId': person_id(login), 'role': r['ROLE_CODE'],
                'scopeType': r['SCOPE_TYPE'], 'scopeValue': r.get('SCOPE_VALUE'), 'bu': r.get('BU_CODE'),
                'productLine': r.get('PRODUCT_LINE'), 'region': r.get('REGION_CODE'), 'oppType': None, 'bidId': None,
                'validTo': None, 'grantedBy': r['GRANTED_BY'], 'approvedBy': None, 'revokedBy': None, 'revokeReason': None,
                'version': 1})
        elif table == 'DS_IAM_ROLE':
            seed['roles'].append({'code': row['ROLE_CODE'], 'name': row['ROLE_NAME'], 'kind': row['ROLE_KIND'],
                'group': row['ROLE_GROUP'], 'description': row['DESCRIPTION'], 'wholeScope': row['READS_WHOLE_SCOPE'] == 'Y'})
        elif table == 'DS_CFG_SCOPE':
            bu = row.get('BU_CODE')
            if kind == 'SELECT' and bu is None:
                pm = re.search(r"SCOPE_TYPE = 'BU' AND SCOPE_CODE = '([^']+)'", where or '')
                bu = pm.group(1) if pm else None
            seed['scopes'].append({'type': row['SCOPE_TYPE'], 'code': row['SCOPE_CODE'], 'name': row['SCOPE_NAME'], 'bu': bu, 'active': True})
        elif table == 'DS_CFG_LIST':
            seed['lists'].append({'code': row['LIST_CODE'], 'name': row['LIST_NAME'], 'ownerRole': row['OWNER_ROLE'],
                'usualScope': row.get('USUAL_SCOPE', 'GLOBAL'), 'fixed': row.get('FIXED', 'N') == 'Y'})
        elif table == 'DS_CFG_LIST_VALUE':
            seed['values'].append({'id': len(seed['values']) + 1, 'list': row['LIST_CODE'], 'code': row['VALUE_CODE'],
                'label': row['LABEL'], 'order': row.get('SORT_ORDER', 0), 'active': True, 'protected': False,
                'scopeType': row.get('SCOPE_TYPE', 'GLOBAL'), 'scopeValue': row.get('SCOPE_VALUE'), 'version': 1})
        elif table == 'DS_BID_BID':
            seed['deals'].append({'bidId': len(seed['deals']) + 1, 'ref': row['BID_REF'], 'account': row['ACCOUNT_NAME'],
                'title': row['TITLE'], 'bu': row['BU_CODE'], 'productLine': row['PRODUCT_LINE'], 'region': row['REGION_CODE'],
                'oppType': row['OPP_TYPE'], 'release': row.get('PRODUCT_RELEASE'), 'status': 'OPEN'})
        elif table == 'DS_CFG_PRODUCT_LINE':
            seed['lines'].append({'code': row['PRODUCT_LINE'], 'summary': row.get('SUMMARY'), 'currentRelease': row.get('CURRENT_RELEASE'),
                'knowledgeSource': row.get('KNOWLEDGE_SOURCE'), 'status': row.get('STATUS', 'REGISTERED'),
                'registeredBy': row['REGISTERED_BY'], 'bu': row['BU_CODE'], 'version': 1})
        elif table == 'DS_CFG_PRODUCT_LINE_REGION':
            seed['lineRegions'].append([row['PRODUCT_LINE'], row['REGION_CODE']])
        elif table == 'DS_CFG_PRODUCT_LINE_OPP_TYPE':
            seed['lineTypes'].append([row['PRODUCT_LINE'], row['OPP_TYPE']])
        elif table == 'DS_IAM_OWNER_GROUP':
            seed['groups'].append({'id': len(seed['groups']) + 1, 'productLine': row['PRODUCT_LINE'], 'name': row['GROUP_NAME'],
                                   'bu': row['BU_CODE'], 'version': 1})
        elif table == 'DS_IAM_GRANT_REQUEST':
            login = re.search(r"LOGIN = '([^']+)'", where).group(1)
            r = dict(zip(cols, [None] + vals[1:]))
            seed['requests'].append({'id': len(seed['requests']) + 1, 'userId': person_id(login), 'role': r['ROLE_CODE'],
                'scopeType': r['SCOPE_TYPE'], 'scopeValue': r.get('SCOPE_VALUE'), 'bu': r.get('BU_CODE'),
                'productLine': r.get('PRODUCT_LINE'), 'region': r.get('REGION_CODE'), 'oppType': None, 'bidId': None,
                'validTo': None, 'reason': r['REASON'], 'status': 'PENDING', 'requestedBy': r['REQUESTED_BY'],
                'requestedAt': r['REQUESTED_AT'].replace(' ', 'T'), 'decidedBy': None, 'decisionNote': None,
                'grantId': None, 'teamAdded': False, 'version': 1})
        elif table == 'DS_IAM_ACCESS_REVIEW':
            rid = len(seed['reviews']) + 1
            seed['reviews'].append({'id': rid, 'period': row['PERIOD_CODE'], 'dueDate': row['DUE_DATE'], 'status': row['STATUS'],
                'preparedBy': row['PREPARED_BY'], 'confirmedBy': row.get('CONFIRMED_BY'),
                'confirmedAt': (row.get('CONFIRMED_AT') or '').replace(' ', 'T') or None,
                'confirmNote': row.get('CONFIRM_NOTE'), 'returnNote': None, 'version': 1})
            # V131 then keeps every grant that exists, decided by the administrator (by security for her own)
            for g in seed['grants']:
                login = next(p['login'] for p in seed['people'] if p['userId'] == g['userId'])
                seed['reviewItems'].append({'id': len(seed['reviewItems']) + 1, 'reviewId': rid, 'grantId': g['grantId'],
                    'decision': 'KEEP', 'decidedBy': 'riya.shah' if login == row['PREPARED_BY'] else row['PREPARED_BY'], 'note': None})

for k in ('people', 'grants', 'roles', 'scopes', 'lists', 'values', 'deals', 'lines', 'groups', 'requests', 'reviews'):
    if not seed[k]: raise SystemExit(f'nothing read for {k}')
out = HERE / 'admin.seed.generated.ts'
out.write_text('/* GENERATED by gen-admin-seed.py from the service\'s migrations (common, demo, h2). Do not edit by hand:\n'
               ' * change the migrations and run `python gen-admin-seed.py` in this folder. */\n'
               "import type { AdminSeed } from './admin.records';\n\n"
               'export const ADMIN_SEED: AdminSeed = ' + json.dumps(seed, indent=2, ensure_ascii=False) + ';\n', encoding='utf-8')
print({k: len(v) for k, v in seed.items()})
