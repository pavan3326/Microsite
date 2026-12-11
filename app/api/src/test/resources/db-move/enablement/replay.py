"""Replay the enablement and partner calls against a running service and save every status and body.

Usage: python replay.py <port> <out.json>
Run it against a service started fresh on H2 (local profile) with --dealstudio.business-date=2027-01-11.
The same script captured before.json (document store) and after.json (tables); compare.py diffs them.

No demo person holds PIT (a buying-team guest role), so issuing a developer key is captured as the refusal
platform operations gets. The service test covers the issue path with a PIT caller.
"""
import json
import sys
import urllib.request
import urllib.error

PORT = sys.argv[1]
OUT = sys.argv[2]
BASE = f"http://localhost:{PORT}/api/ds/v1"
X = "/studio-ext"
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


STEPS = [
    # Every GET, as each person allowed to, before any write.
    ("get-mapping-sbo", "GET", X + "/sandbox-mapping", "lucas.moreau", None, None),
    ("get-mapping-ops", "GET", X + "/sandbox-mapping", "ivan.kowalski", None, None),
    ("get-devkit-ops", "GET", X + "/developer-kit", "ivan.kowalski", None, None),
    ("get-hub-enb", "GET", X + "/enablement/hub", "lena.varga", None, None),
    ("get-hub-sel", "GET", X + "/enablement/hub", "sam.okafor", None, None),
    ("get-practice-enb", "GET", X + "/enablement/practice-rooms", "lena.varga", None, None),
    ("get-practice-sel", "GET", X + "/enablement/practice-rooms", "sam.okafor", None, None),
    ("get-partner-par", "GET", X + "/partner/deals", "maya.fischer", None, None),
    ("get-partner-sel", "GET", X + "/partner/deals", "sam.okafor", None, None),
    # Writes, each once with valid input.
    ("update-mapping", "PUT", X + "/sandbox-mapping/MAP-1", "lucas.moreau",
     {"featureFlag": "wealth.onboarding.v3", "demoPersona": "UK Adviser", "dataPack": "uk-hnw-synthetic-900",
      "maxDays": 120, "dailyCostCapGbp": 2}, 1),
    ("issue-key-ops-refused", "POST", X + "/developer-kit/keys", "ivan.kowalski", {"label": "Ops key"}, None),
    ("add-playbook", "POST", X + "/enablement/hub", "lena.varga",
     {"title": "Islamic Wealth Objections", "kind": "Playbook", "summary": "Lead with the Shariah board workflow."}, None),
    ("add-playbook-defaults", "POST", X + "/enablement/hub", "lena.varga",
     {"title": "Second card", "summary": "Defaults for kind and line."}, None),
    ("create-practice-sel", "POST", X + "/enablement/practice-rooms", "sam.okafor",
     {"scenario": "UK Wealth Discovery Dry Run", "focus": "Pricing objections"}, None),
    ("create-practice-enb", "POST", X + "/enablement/practice-rooms", "lena.varga", {"scenario": "CIO walk-through"}, None),
    ("register-deal", "POST", X + "/partner/deals", "maya.fischer",
     {"bankName": "Northgate Private Bank", "estimatedValueGbp": 10000}, None),
    ("register-deal-full", "POST", X + "/partner/deals", "maya.fischer",
     {"bankName": "Harbour Trust", "partnerName": "Fischer Advisory", "productLine": "eMACH Lending",
      "estimatedValueGbp": 900000}, None),
    ("approve-deal-new", "POST", X + "/partner/deals/PTR-2/actions/approve", "sam.okafor", None, 1),
    ("approve-deal-seed", "POST", X + "/partner/deals/PTR-1/actions/approve", "sam.okafor", None, 1),
    # Refusals: stale version, bad input, wrong role, not found.
    ("stale-mapping", "PUT", X + "/sandbox-mapping/MAP-1", "lucas.moreau",
     {"featureFlag": "x", "demoPersona": "y", "dataPack": "z"}, 1),
    ("no-if-match-mapping", "PUT", X + "/sandbox-mapping/MAP-2", "lucas.moreau",
     {"featureFlag": "x", "demoPersona": "y", "dataPack": "z"}, None),
    ("bad-input-mapping", "PUT", X + "/sandbox-mapping/MAP-2", "lucas.moreau", {"featureFlag": "x", "demoPersona": " "}, 1),
    ("bad-input-playbook", "POST", X + "/enablement/hub", "lena.varga", {"title": "No summary"}, None),
    ("bad-input-practice", "POST", X + "/enablement/practice-rooms", "sam.okafor", {"focus": "x"}, None),
    ("bad-input-deal", "POST", X + "/partner/deals", "maya.fischer", {"partnerName": "x"}, None),
    ("wrong-role-mapping", "PUT", X + "/sandbox-mapping/MAP-2", "ivan.kowalski",
     {"featureFlag": "x", "demoPersona": "y", "dataPack": "z"}, 1),
    ("wrong-role-playbook", "POST", X + "/enablement/hub", "sam.okafor", {"title": "Blocked", "summary": "Not ENB"}, None),
    ("wrong-role-register", "POST", X + "/partner/deals", "sam.okafor", {"bankName": "Seller bank"}, None),
    ("wrong-role-approve", "POST", X + "/partner/deals/PTR-3/actions/approve", "maya.fischer", None, 1),
    ("wrong-screen-hub", "GET", X + "/enablement/hub", "maya.fischer", None, None),
    ("not-found-mapping", "PUT", X + "/sandbox-mapping/MAP-9", "lucas.moreau",
     {"featureFlag": "x", "demoPersona": "y", "dataPack": "z"}, 1),
    ("not-found-approve", "POST", X + "/partner/deals/PTR-99/actions/approve", "sam.okafor", None, 1),
    ("stale-approve", "POST", X + "/partner/deals/PTR-2/actions/approve", "sam.okafor", None, 1),
    ("reapprove", "POST", X + "/partner/deals/PTR-2/actions/approve", "sam.okafor", None, 2),
    # Every GET again, after the writes.
    ("after-mapping", "GET", X + "/sandbox-mapping", "lucas.moreau", None, None),
    ("after-devkit", "GET", X + "/developer-kit", "ivan.kowalski", None, None),
    ("after-hub", "GET", X + "/enablement/hub", "sam.okafor", None, None),
    ("after-practice", "GET", X + "/enablement/practice-rooms", "lena.varga", None, None),
    ("after-partner-par", "GET", X + "/partner/deals", "maya.fischer", None, None),
    ("after-partner-sel", "GET", X + "/partner/deals", "sam.okafor", None, None),
]

results = []
for name, method, path, login, body, if_match in STEPS:
    r = call(method, path, login, body, if_match)
    results.append({"step": name, "method": method, "path": path, "login": login, **r})
    print(f"{r['status']}  {name}")
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(results, f, indent=1, ensure_ascii=False)
