"""Replay the bid workbench extras calls against a running service and save every status and body.

Usage: python replay.py <port> <out.json>
Run it against a service started fresh on H2 (local profile) with --dealstudio.business-date=2027-01-11.
The same script captured before.json (document store) and after.json (tables); compare.py diffs them.
"""
import json
import sys
import urllib.request
import urllib.error

PORT = sys.argv[1]
OUT = sys.argv[2]
BASE = f"http://localhost:{PORT}/api/ds/v1"
B = "/bids/BID-2027-001"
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
    # Every GET, as a person allowed to, before any write.
    ("get-expert-queries-fnl", "GET", B + "/expert-queries", "asha.rao", None, None),
    ("get-expert-queries-ced", "GET", B + "/expert-queries", "grace.lindqvist", None, None),
    ("get-cockpit-bid", "GET", B + "/cockpit", "tom.hale", None, None),
    ("get-deliverables-bid", "GET", B + "/deliverables", "tom.hale", None, None),
    ("get-deliverables-tec", "GET", B + "/deliverables", "li.wei", None, None),
    ("get-prebid-bid", "GET", B + "/prebid-questions", "tom.hale", None, None),
    ("get-kit-bid", "GET", B + "/kit", "tom.hale", None, None),
    ("get-clarifications-bid", "GET", B + "/clarifications", "tom.hale", None, None),
    ("get-clarifications-prv", "GET", B + "/clarifications", "daniel.mensah", None, None),
    # Writes, each once with valid input.
    ("create-expert-query", "POST", B + "/expert-queries", "asha.rao",
     {"lineRef": "A.12", "expertName": "Elena Novak", "question": "Confirm UK ISA transfer SLA"}, None),
    ("answer-expert-query", "POST", B + "/expert-queries/EXP-101/actions/answer", "grace.lindqvist",
     {"answer": "Yes, across joint accounts from R27.1.", "promoteToLibrary": True}, 1),
    ("chase-section", "POST", B + "/cockpit/actions/chase", "tom.hale",
     {"sectionCode": "B", "note": "Need final review by 4pm"}, None),
    ("update-technical", "PUT", B + "/deliverables/technical", "li.wei",
     {"architectureSummary": "Microservices on UK cloud.", "securityPosture": "ISO 27001 and SOC 2.", "status": "ready"}, 1),
    ("update-sizing", "PUT", B + "/deliverables/sizing", "kenji.sato",
     {"concurrentUsers": 1200, "peakTps": 300, "storageTb": 10, "status": "ready"}, 1),
    ("add-deviation", "POST", B + "/deliverables/deviations", "clara.novak",
     {"clause": "MSA 9.1", "position": "Cap service credits at 10 percent of monthly fees.", "risk": "low"}, None),
    ("create-prebid", "POST", B + "/prebid-questions", "tom.hale",
     {"section": "Security", "question": "Are penetration test reports required annually?"}, None),
    ("log-prebid-answer", "POST", B + "/prebid-questions/PBQ-2/actions/log-answer", "tom.hale",
     {"bankAnswer": "Yes, an annual CREST pen test."}, 1),
    ("update-kit-part", "PUT", B + "/kit/KIT-8", "tom.hale",
     {"status": "ready", "fileName": "08-Compliance-Signed.pdf"}, 1),
    ("create-clarification", "POST", B + "/clarifications", "tom.hale",
     {"lineRef": "B.04", "question": "Confirm model portfolio limits.", "changesPromise": False}, None),
    ("answer-clarification", "POST", B + "/clarifications/CLR-2/actions/answer", "asha.rao",
     {"answer": "Up to 500 models per desk.", "changesPromise": True}, 1),
    ("signoff-clarification", "POST", B + "/clarifications/CLR-1/actions/signoff", "daniel.mensah", None, 1),
    # Refusals: stale version, bad input, wrong role, not found, out of range, wrong state.
    ("stale-answer-expert-query", "POST", B + "/expert-queries/EXP-101/actions/answer", "grace.lindqvist",
     {"answer": "Again"}, 1),
    ("bad-input-expert-query", "POST", B + "/expert-queries", "asha.rao", {"lineRef": "A.12", "expertName": "X"}, None),
    ("bad-range-sizing", "PUT", B + "/deliverables/sizing", "kenji.sato",
     {"concurrentUsers": 5, "peakTps": 300, "storageTb": 10}, 2),
    ("wrong-role-chase", "POST", B + "/cockpit/actions/chase", "asha.rao", {"sectionCode": "B", "note": "x"}, None),
    ("not-found-kit", "PUT", B + "/kit/KIT-99", "tom.hale", {"status": "ready"}, 1),
    ("bad-status-kit", "PUT", B + "/kit/KIT-1", "tom.hale", {"status": "done"}, 1),
    ("wrong-state-signoff", "POST", B + "/clarifications/CLR-1/actions/signoff", "daniel.mensah", None, 2),
    # Every GET again, after the writes.
    ("after-expert-queries", "GET", B + "/expert-queries", "asha.rao", None, None),
    ("after-cockpit", "GET", B + "/cockpit", "tom.hale", None, None),
    ("after-deliverables", "GET", B + "/deliverables", "tom.hale", None, None),
    ("after-prebid", "GET", B + "/prebid-questions", "tom.hale", None, None),
    ("after-kit", "GET", B + "/kit", "tom.hale", None, None),
    ("after-clarifications", "GET", B + "/clarifications", "tom.hale", None, None),
    # Other bids: the second demo bid and a bid that does not exist.
    ("other-bid-kit", "GET", "/bids/BID-2027-002/kit", "tom.hale", None, None),
    ("unknown-bid-kit", "GET", "/bids/BID-1999-999/kit", "tom.hale", None, None),
]

results = []
for name, method, path, login, body, if_match in STEPS:
    r = call(method, path, login, body, if_match)
    results.append({"step": name, "method": method, "path": path, "login": login, **r})
    print(f"{r['status']}  {name}")
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(results, f, indent=1, ensure_ascii=False)
