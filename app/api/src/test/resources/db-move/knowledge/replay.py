"""Replay the Knowledge Studio calls against a running service and save every status and body.

Usage: python replay.py http://localhost:8433 out.json
Start the service fresh (H2, local profile) before each run, so the demo data is as seeded.
"""
import json
import sys
import urllib.request
import urllib.error

BASE = sys.argv[1].rstrip("/")
OUT = sys.argv[2]
API = BASE + "/api/ds/v1"
LINES = [None, "iGCB / Wealth", "iGTB / Corporate Liquidity", "eMACH.ai Core"]
SCREENS = ["DS-KNW-%02d" % n for n in range(1, 15)]
# Who reads each screen: the content editor sees every screen but 10 (regional team), which the line admin reads.
READER = {s: "grace.lindqvist" for s in SCREENS}
READER["DS-KNW-10"] = "omar.haddad"

tokens = {}
calls = []


def call(method, path, login=None, body=None, headers=None, label=None):
    h = {"Content-Type": "application/json", "Accept": "application/json"}
    if login:
        h["Authorization"] = "Bearer " + token(login)
    if headers:
        h.update(headers)
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(API + path, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req) as r:
            status, raw = r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        status, raw = e.code, e.read().decode()
    try:
        parsed = json.loads(raw) if raw else None
    except ValueError:
        parsed = raw
    calls.append({"label": label or (method + " " + path), "login": login, "method": method, "path": path,
                  "status": status, "body": parsed})
    return parsed


def token(login):
    if login not in tokens:
        req = urllib.request.Request(API + "/session/actions/demo-sign-in", method="POST",
                                     data=json.dumps({"login": login}).encode(),
                                     headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req) as r:
            tokens[login] = json.loads(r.read().decode())["token"]
    return tokens[login]


def q(line):
    return "" if line is None else "&productLine=" + urllib.parse.quote(line)


def all_gets(phase):
    for s in SCREENS:
        for line in LINES:
            call("GET", "/knowledge/overview?screenId=" + s + q(line), READER[s], label=phase + " GET " + s + " " + str(line))


import urllib.parse  # noqa: E402

all_gets("before")
# Refusals and bad input on reads
call("GET", "/knowledge/overview?screenId=DS-PTR-01", "grace.lindqvist", label="bad screen id")
call("GET", "/knowledge/overview", "grace.lindqvist", label="default screen")
call("GET", "/knowledge/overview?screenId=DS-KNW-10", "grace.lindqvist", label="screen refused")

W = "iGTB / Corporate Liquidity"
P = "?productLine=" + urllib.parse.quote(W)
call("POST", "/knowledge/annexures", "grace.lindqvist", {"title": "Business Continuity Plan 2027", "category": "Policy", "validUntil": "2027-10-31"}, label="add annexure")
call("POST", "/knowledge/annexures", "grace.lindqvist", {"title": "Second annexure"}, label="add annexure defaults")
call("POST", "/knowledge/uploads" + P, "omar.haddad", {"fileName": "liquidity-batch-01.xlsx", "rowsAccepted": 30, "rowsRejected": 1}, label="add upload")
call("POST", "/knowledge/uploads", "grace.lindqvist", {"fileName": "wealth-batch-02.xlsx"}, label="add upload defaults")
call("POST", "/knowledge/release-diffs/DIF-1/actions/approve" + P, "samuel.osei", headers={"If-Match": "\"1\""}, label="approve diff")
call("POST", "/knowledge/release-diffs/DIF-1/actions/approve" + P, "samuel.osei", headers={"If-Match": "\"1\""}, label="approve diff stale")
call("POST", "/knowledge/release-diffs/DIF-9/actions/approve" + P, "samuel.osei", headers={"If-Match": "\"1\""}, label="approve diff not found")
call("POST", "/knowledge/release-diffs/DIF-1/actions/approve", "grace.lindqvist", headers={"If-Match": "\"1\""}, label="approve diff refused role")
call("POST", "/knowledge/journeys" + P, "grace.lindqvist", {"name": "Cash Pooling Set-up", "opportunityType": "Existing Account", "outcome": "Pool 40 entities in a week."}, label="add journey")
call("POST", "/knowledge/journeys" + P, "grace.lindqvist", {"name": "", "outcome": "x"}, label="add journey bad input")
call("POST", "/knowledge/features" + P, "nadia.rahman", {"name": "Sweeping Engine", "kind": "platform", "weeks": 3, "releaseTag": "R27.2"}, label="add feature")
call("POST", "/knowledge/answers" + P, "li.wei", {"topic": "Zero-Trust mTLS", "category": "Security", "canonicalText": "All service-to-service traffic uses mTLS 1.3."}, label="add answer")
call("POST", "/knowledge/proofs" + P, "grace.lindqvist", {"client": "Regional Treasury Bank", "headline": "Cut idle balances by 18%."}, label="add proof")
call("POST", "/knowledge/proofs/PRF-2/actions/approve-consent" + P, "clara.novak", headers={"If-Match": "\"1\""}, label="approve proof consent")
call("POST", "/knowledge/proofs/PRF-3/actions/approve-consent" + P, "clara.novak", headers={"If-Match": "1"}, label="approve new proof consent")
call("POST", "/knowledge/collateral" + P, "grace.lindqvist", {"title": "Liquidity Two-Pager", "format": "One-pager"}, label="add collateral")
call("POST", "/knowledge/templates" + P, "grace.lindqvist", {"name": "Treasury Room", "blockType": "Hero + Journeys"}, label="add template")
call("POST", "/knowledge/regional-teams" + P, "aisha.bello", {"region": "ME", "person": "Aisha Bello", "roleTitle": "Regional Director"}, label="add regional member")
call("POST", "/knowledge/readiness/actions/publish" + P, "samuel.osei", {"note": "Published for the January release"}, headers={"If-Match": "\"1\""}, label="publish line version")
call("POST", "/knowledge/readiness/actions/publish" + P, "samuel.osei", headers={"If-Match": "\"1\""}, label="publish line version stale")
call("POST", "/knowledge/readiness/actions/publish", "samuel.osei", label="publish no if-match")
call("POST", "/knowledge/health/HLT-1/actions/resolve" + P, "grace.lindqvist", headers={"If-Match": "\"1\""}, label="resolve health")
call("POST", "/knowledge/promotions/PRM-1/actions/promote" + P, "grace.lindqvist", headers={"If-Match": "\"1\""}, label="promote bid answer")
call("POST", "/knowledge/promotions/PRM-1/actions/promote" + P, "grace.lindqvist", headers={"If-Match": "\"2\""}, label="promote bid answer again")
call("POST", "/knowledge/answers", "grace.lindqvist", {"topic": "Wealth answer", "canonicalText": "Text."}, label="add answer wealth")
all_gets("after")

with open(OUT, "w", encoding="utf-8") as f:
    json.dump(calls, f, indent=1, ensure_ascii=False)
print(len(calls), "calls written to", OUT)
