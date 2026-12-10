"""Replay the admin governance calls against a running service and save every status and body.

Usage: python replay.py <port> <out.json>
Run it against a service started fresh on H2 (local profile) with --dealstudio.business-date=2027-01-11.
The same script captured before.json (document store) and after.json (tables); compare.py diffs them.

No demo person holds SEC, so confirming an access review is captured as the refusal an administrator gets.
The service test covers the confirm path with a SEC caller.
"""
import json
import sys
import urllib.request
import urllib.error

PORT = sys.argv[1]
OUT = sys.argv[2]
BASE = f"http://localhost:{PORT}/api/ds/v1"
A = "/admin"
O = A + "/overview?screenId="
tokens = {}


def call(method, path, login=None, body=None, if_match=None):
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    if login:
        if login not in tokens:
            tokens[login] = call("POST", "/session/actions/demo-sign-in", body={"login": login})["body"]["token"]
        headers["Authorization"] = "Bearer " + tokens[login]
    if if_match is not None:
        headers["If-Match"] = '"' + str(if_match) + '"'
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req) as r:
            status, raw = r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        status, raw = e.code, e.read().decode()
    try:
        parsed = json.loads(raw) if raw else None
    except ValueError:
        parsed = raw
    return {"status": status, "body": parsed}


READS = [
    ("01-adm", "DS-ADM-01", "casey.morgan"), ("01-pla", "DS-ADM-01", "omar.haddad"),
    ("02-adm", "DS-ADM-02", "casey.morgan"), ("02-pla", "DS-ADM-02", "omar.haddad"),
    ("03-sop", "DS-ADM-03", "ben.carter"),
    ("04-adm", "DS-ADM-04", "casey.morgan"), ("04-com", "DS-ADM-04", "sofia.costa"),
    ("05-adm", "DS-ADM-05", "casey.morgan"), ("05-ced", "DS-ADM-05", "grace.lindqvist"),
    ("06-mkt", "DS-ADM-06", "paolo.ricci"), ("06-adm", "DS-ADM-06", "casey.morgan"),
    ("07-adm", "DS-ADM-07", "casey.morgan"), ("07-ops", "DS-ADM-07", "ivan.kowalski"),
    ("08-adm", "DS-ADM-08", "casey.morgan"), ("08-plp", "DS-ADM-08", "samuel.osei"),
    ("09-sop", "DS-ADM-09", "ben.carter"), ("09-com", "DS-ADM-09", "sofia.costa"), ("09-bid", "DS-ADM-09", "tom.hale"),
    ("11-adm", "DS-ADM-11", "casey.morgan"), ("11-pla", "DS-ADM-11", "omar.haddad"),
]

STEPS = [("get-" + n, "GET", O + s, who, None, None) for n, s, who in READS] + [
    ("get-default-screen", "GET", A + "/overview", "casey.morgan", None, None),
    ("get-bad-screen", "GET", O + "DS-SEL-01", "sam.okafor", None, None),
    ("get-wrong-person", "GET", O + "DS-ADM-04", "tom.hale", None, None),
    # Writes, each once with valid input.
    ("grant-role", "POST", A + "/users/grants", "casey.morgan",
     {"login": "noor.haddad", "displayName": "Noor Haddad", "roleCode": "FNL", "scope": "WEALTH / ME"}, None),
    ("confirm-review-adm-refused", "POST", A + "/users/grants/GRT-1/actions/confirm-review", "casey.morgan", None, 1),
    ("owner-group", "POST", A + "/owner-groups", "omar.haddad", {"productLine": "eMACH Lending", "pla": "Omar Haddad"}, None),
    ("metadata", "POST", A + "/metadata", "ben.carter", {"listCode": "LEAD_SOURCE", "value": "Event", "scope": "UK"}, None),
    ("approval-chain", "POST", A + "/approval-chains", "casey.morgan",
     {"name": "Partner margin", "triggerRule": "Partner share > 20%", "steps": "COM -> FAP"}, None),
    ("terminology", "POST", A + "/terminology", "casey.morgan", {"key": "profit_rate", "term": "Profit rate", "language": "en-AE"}, None),
    ("template", "POST", A + "/templates", "paolo.ricci",
     {"name": "Reminder", "subject": "Your room is waiting", "body": "Hello {{buyerName}}.", "channel": "Email"}, None),
    ("integration", "POST", A + "/integrations", "casey.morgan", {"system": "DocuSign", "direction": "Outbound"}, None),
    ("release-create", "POST", A + "/releases", "casey.morgan", {"tag": "CFG-2027.02", "summary": "Partner margin chain"}, None),
    ("release-approve", "POST", A + "/releases/REL-2/actions/approve", "samuel.osei", None, 1),
    ("release-promote", "POST", A + "/releases/REL-2/actions/promote", "casey.morgan", None, 2),
    ("release-rollback", "POST", A + "/releases/REL-2/actions/rollback", "casey.morgan", None, 3),
    ("release-rollback-seed", "POST", A + "/releases/REL-1/actions/rollback", "casey.morgan", None, 1),
    ("scale", "POST", A + "/scales", "ben.carter",
     {"bankName": "Northgate Private Bank", "codes": "Y=Yes, N=No", "commercialRule": "N needs a priced estimate"}, None),
    ("scale-confirm", "POST", A + "/scales/SCL-2/actions/confirm-money", "sofia.costa", None, 1),
    ("product-line", "POST", A + "/product-lines", "casey.morgan", {"code": "EMACH_CUSTODY", "name": "eMACH Custody"}, None),
    # Refusals: stale version, bad input, wrong role, wrong state, not found, unknown action.
    ("stale-scale-confirm", "POST", A + "/scales/SCL-2/actions/confirm-money", "sofia.costa", None, 1),
    ("no-if-match-release", "POST", A + "/releases/REL-1/actions/approve", "samuel.osei", None, None),
    ("wrong-state-release", "POST", A + "/releases/REL-1/actions/approve", "samuel.osei", None, 2),
    ("bad-action-release", "POST", A + "/releases/REL-1/actions/archive", "casey.morgan", None, 2),
    ("not-found-release", "POST", A + "/releases/REL-9/actions/promote", "casey.morgan", None, 1),
    ("not-found-scale", "POST", A + "/scales/SCL-99/actions/confirm-money", "sofia.costa", None, 1),
    ("bad-input-grant", "POST", A + "/users/grants", "casey.morgan", {"login": "x", "displayName": "X"}, None),
    ("bad-input-template", "POST", A + "/templates", "paolo.ricci", {"name": "x", "subject": "y"}, None),
    ("wrong-role-grant", "POST", A + "/users/grants", "tom.hale", {"login": "x", "displayName": "X", "roleCode": "ADM"}, None),
    ("wrong-role-scale", "POST", A + "/scales", "tom.hale", {"bankName": "B", "codes": "S/N", "commercialRule": "None"}, None),
    ("wrong-role-owner-group", "POST", A + "/owner-groups", "ben.carter", {"productLine": "x", "pla": "y"}, None),
]
STEPS += [("after-" + n, "GET", O + s, who, None, None) for n, s, who in READS]
STEPS += [
    ("audit-adm", "GET", O + "DS-ADM-10", "casey.morgan", None, None),
    ("audit-search", "GET", O + "DS-ADM-10&q=admin.release", "casey.morgan", None, None),
]

results = []
for name, method, path, login, body, if_match in STEPS:
    r = call(method, path, login, body, if_match)
    results.append({"step": name, "method": method, "path": path, "login": login, **r})
    print(f"{r['status']}  {name}")
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(results, f, indent=1, ensure_ascii=False)
