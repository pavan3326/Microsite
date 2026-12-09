"""Replay the pursuit, engagement and room-visit calls against a running service and save every answer.

Used to prove the move from JSON documents to tables changed no answer. Run it once against the old build
("before") and once against the new build ("after"), each started fresh on H2, then compare:

    python replay.py run  http://localhost:8431 before.json
    python replay.py run  http://localhost:8431 after.json
    python replay.py diff before.json after.json

The diff ignores only what the clock or a random secret decides: instants made during the run (now, or now plus
whole days), the day the run happened, live event ids and invite link secrets. Everything else must match.
"""
import json
import re
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone

API = "/api/ds/v1"
PEOPLE = {"SEL": "sam.okafor", "FAP": "jordan.lee", "BUH": "elena.duarte", "SOP": "ben.carter",
          "BID": "tom.hale", "COM": "sofia.costa", "MKT": "paolo.ricci"}


def call(base, method, path, token=None, body=None, headers=None):
    data = None if body is None else json.dumps(body).encode("utf-8")
    req = urllib.request.Request(base + API + path, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            raw = res.read().decode("utf-8")
            return res.status, res.headers.get("ETag"), json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8")
        try:
            parsed = json.loads(raw) if raw else None
        except ValueError:
            parsed = raw
        return e.code, e.headers.get("ETag"), parsed


def run(base, out):
    started = datetime.now(timezone.utc).isoformat()
    tokens = {}
    for persona, login in PEOPLE.items():
        status, _, body = call(base, "POST", "/session/actions/demo-sign-in", body={"login": login})
        assert status == 200, (login, status, body)
        tokens[persona] = body["token"]
    steps = []

    def step(name, persona, method, path, body=None, headers=None):
        status, etag, answer = call(base, method, path, tokens.get(persona), body, headers)
        steps.append({"name": name, "persona": persona, "method": method, "path": path,
                      "status": status, "etag": etag, "body": answer})
        return answer

    def reads(tag):
        for persona, path in [
            ("SEL", "/pursuit/rooms"), ("SEL", "/pursuit/opportunities"), ("SEL", "/pursuit/handovers"),
            ("SEL", "/pursuit/campaigns"), ("SEL", "/engagement/workspace"),
            ("SEL", "/engagement/prospects/OPP-2027-014"), ("SEL", "/engagement/prospects/OPP-2027-019"),
            ("SEL", "/engagement/prospects/OPP-2027-022"), ("SEL", "/engagement/prospects/OPP-2027-0104"),
            ("FAP", "/pursuit/rooms"),
            ("BUH", "/pursuit/opportunities"), ("BUH", "/engagement/workspace"),
            ("BUH", "/engagement/leadership/pipeline"), ("BUH", "/engagement/learning"),
            ("BUH", "/engagement/pilot-measures"), ("BUH", "/engagement/prospects/OPP-2027-014"),
            ("SOP", "/pursuit/opportunities"), ("SOP", "/engagement/leadership/pipeline"),
            ("SOP", "/engagement/learning"), ("SOP", "/engagement/pilot-measures"),
            ("BID", "/pursuit/opportunities"), ("COM", "/pursuit/handovers"), ("MKT", "/pursuit/campaigns"),
            ("MKT", "/pursuit/rooms"), ("SEL", "/engagement/prospects/OPP-NOPE"),
        ]:
            step(tag + " GET " + path, persona, "GET", path)

    reads("before")

    # ---- quick room and its approval loop (DS-STU-01..03)
    step("brand extract", "SEL", "POST", "/pursuit/brand-extract",
         {"accountName": "Northbank Private", "websiteUrl": "https://www.northbank.example"})
    room_body = {"accountName": "Northbank Private", "websiteUrl": "https://www.northbank.example",
                 "templateId": "tpl-uk-private-wealth", "engagementType": "new-logo", "expiryDays": 30,
                 "rfpFileName": "Northbank_RFP.xlsx"}
    room = step("create room", "SEL", "POST", "/pursuit/rooms", room_body, {"Idempotency-Key": "replay-room-0001"})
    step("create room again (same key)", "SEL", "POST", "/pursuit/rooms", room_body, {"Idempotency-Key": "replay-room-0001"})
    rid = room["id"]
    step("resolve guard", "SEL", "POST", f"/pursuit/rooms/{rid}/guards/G-COPY/actions/resolve", None, {"If-Match": '"1"'})
    step("submit", "SEL", "POST", f"/pursuit/rooms/{rid}/actions/submit-approval", None, {"If-Match": '"2"'})
    step("return", "FAP", "POST", f"/pursuit/rooms/{rid}/actions/return", {"note": "Tighten the welcome note."}, {"If-Match": '"3"'})
    step("submit again", "SEL", "POST", f"/pursuit/rooms/{rid}/actions/submit-approval", None, {"If-Match": '"4"'})
    step("approve", "FAP", "POST", f"/pursuit/rooms/{rid}/actions/approve", None, {"If-Match": '"5"'})
    step("create version", "SEL", "POST", f"/pursuit/rooms/{rid}/versions", {"summary": "Added the hosting page."}, {"If-Match": '"6"'})
    step("approve version", "FAP", "POST", f"/pursuit/rooms/{rid}/versions/2/actions/approve", None, {"If-Match": '"7"'})
    guest = step("invite guest", "SEL", "POST", f"/pursuit/rooms/{rid}/guests",
                 {"name": "Ada Brook", "email": "ada.brook@northbank.example", "role": "PIT", "expiryDays": 21},
                 {"Idempotency-Key": "replay-guest-0001"})
    gid = guest["guests"][0]["id"]
    step("extend guest", "SEL", "POST", f"/pursuit/rooms/{rid}/guests/{gid}/actions/extend", None, {"If-Match": '"9"'})
    step("reissue demo guest", "SEL", "POST", "/pursuit/rooms/RM-AH-2027/guests/G-01/actions/reissue", None, {"If-Match": '"3"'})
    step("revoke demo guest", "SEL", "POST", "/pursuit/rooms/RM-AH-2027/guests/G-04/actions/expire", None, {"If-Match": '"4"'})
    step("resolve demo guard", "SEL", "POST", "/pursuit/rooms/RM-MW-2027/guards/G-COPY/actions/resolve", None, {"If-Match": '"1"'})
    step("approve demo room", "FAP", "POST", "/pursuit/rooms/RM-MW-2027/actions/approve", None, {"If-Match": '"2"'})

    # ---- opportunities (DS-SEL-04..06)
    opp = step("create opportunity", "SEL", "POST", "/pursuit/opportunities",
               {"accountName": "Northbank Private", "contactName": "Ada Brook", "topic": "Discretionary platform",
                "dealType": "new-logo", "estRevenue": 410000, "estCloseDate": "2027-06-30"},
               {"Idempotency-Key": "replay-opp-0001"})
    oref = opp["ref"]
    step("update opportunity", "SEL", "PUT", "/pursuit/opportunities/OPP-2027-022",
         {"productPillar": "Intellect GTB", "demoType": "Discovery", "painPoints": "", "competitor": "Finastra"},
         {"If-Match": '"1"'})
    step("advance P0", "SEL", "POST", "/pursuit/opportunities/OPP-2027-022/actions/advance", None, {"If-Match": '"2"'})
    step("advance P1 missing", "SEL", "POST", "/pursuit/opportunities/OPP-2027-022/actions/advance", None, {"If-Match": '"3"'})
    step("update P1 fields", "SEL", "PUT", "/pursuit/opportunities/OPP-2027-022",
         {"demoDate": "2027-01-20", "painPoints": "Manual sweeps.", "ddrSubmitted": True, "estRevenue": 250000.5},
         {"If-Match": '"3"'})
    step("advance P1", "SEL", "POST", "/pursuit/opportunities/OPP-2027-022/actions/advance", None, {"If-Match": '"4"'})
    step("bid recommend", "SEL", "POST", "/pursuit/opportunities/OPP-2027-019/actions/bid-decision",
         {"mode": "recommend", "verdict": "bid", "winThemes": "Upgrade path.", "rfpDueDate": "2027-02-14"},
         {"If-Match": '"2"'})
    step("bid agree", "BUH", "POST", "/pursuit/opportunities/OPP-2027-019/actions/bid-decision",
         {"mode": "agree", "verdict": "bid"}, {"If-Match": '"3"'})
    step("dwp factors", "SEL", "PUT", "/pursuit/opportunities/OPP-2027-014",
         {"dwpFactors": {"sponsorAccess": 40, "solutionFit": 30, "commercialAlignment": 20, "competitiveEdge": 10}},
         {"If-Match": '"4"'})
    step("close won", "SEL", "POST", "/pursuit/opportunities/OPP-2027-022/actions/close",
         {"outcome": "won", "actualCloseDate": "2027-01-11", "actualRevenue": 260000,
          "summary": "Won on the sweep engine."}, {"If-Match": '"5"'})
    step("close lost", "SEL", "POST", f"/pursuit/opportunities/{oref}/actions/close",
         {"outcome": "lost", "actualCloseDate": "2027-01-11", "actualRevenue": 0, "lostReason": "Deal Lost",
          "competitor": "Avaloq", "summary": "Lost on price."}, {"If-Match": '"1"'})

    # ---- delivery handover (DS-SEL-08)
    step("handover update", "SEL", "PUT", "/pursuit/handovers/OPP-2027-014",
         {"deliveryLead": "Meera Krishnan", "kickoffDate": "2027-02-15", "notes": "Kick-off agreed.",
          "checklist": [{"id": "CHK-SCOPE", "label": "Scope locked", "done": True},
                        {"id": "CHK-COMM", "label": "Commercials signed", "done": True}]},
         {"If-Match": '"1"'})
    step("handover baseline", "SEL", "POST", "/pursuit/handovers/OPP-2027-014/actions/baseline", None, {"If-Match": '"2"'})
    step("handover notes only", "SEL", "PUT", "/pursuit/handovers/OPP-2026-088", {"notes": "  Ready.  "}, {"If-Match": '"1"'})

    # ---- campaign rooms (DS-STU-04)
    cmp = step("create campaign", "MKT", "POST", "/pursuit/campaigns",
               {"title": "Sibos 2027 Wealth Showcase", "eventName": "Sibos Frankfurt", "expiryDays": 30},
               {"Idempotency-Key": "replay-cmp-0001"})
    step("invite campaign", "MKT", "POST", f"/pursuit/campaigns/{cmp['id']}/invites",
         {"emails": ["a.patel@nordic.example", "l.chen@harbour.example", "A.PATEL@nordic.example"]}, {"If-Match": '"1"'})
    step("invite demo campaign", "MKT", "POST", "/pursuit/campaigns/CMP-2027-01/invites",
         {"emails": ["m.grant@albionprivate.example", "r.shah@kestrel.example"]}, {"If-Match": '"1"'})

    # ---- engagement writes (DS-LDR-02, DS-LDR-03)
    step("lesson action", "SOP", "POST", "/engagement/learning/LESSON-LOSS-01/actions/record",
         {"destination": "answer-library", "note": "Show total cost early."}, {"If-Match": '"1"'})
    step("derived lesson action", "SOP", "POST", "/engagement/learning/LESSON-OPP-2027-022/actions/record",
         {"destination": "playbook", "note": "Lead with the sweep demo."}, {"If-Match": '"1"'})
    step("pilot measure", "SOP", "PUT", "/engagement/pilot-measures/PM-2",
         {"baseline": 11, "target": 3.5, "actual": 4, "notes": " Better matching. "}, {"If-Match": '"1"'})

    # ---- a guest visit lands in the room visit log and the buying committee
    status, _, guest_session = call(base, "POST", "/guest-session/actions/demo-sign-in", body={"login": "harriet.cole"})
    assert status == 200, (status, guest_session)
    gstatus, _, _ = call(base, "GET", "/rooms/ROOM-1001", guest_session["token"])
    steps.append({"name": "guest opens room", "persona": "harriet.cole", "method": "GET", "path": "/rooms/ROOM-1001",
                  "status": gstatus, "etag": None, "body": None})
    step("prospect after visit", "SEL", "GET", "/engagement/prospects/OPP-2027-014")

    # ---- refusals: stale versions and bad input
    step("stale room", "SEL", "POST", "/pursuit/rooms/RM-AH-2027/actions/submit-approval", None, {"If-Match": '"1"'})
    step("stale opportunity", "SEL", "PUT", "/pursuit/opportunities/OPP-2027-019", {"competitor": "X"}, {"If-Match": '"1"'})
    step("stale handover", "SEL", "PUT", "/pursuit/handovers/OPP-2027-019", {"notes": "x"}, {"If-Match": '"5"'})
    step("stale campaign", "MKT", "POST", "/pursuit/campaigns/CMP-2027-01/invites", {"emails": ["z@z.example"]}, {"If-Match": '"1"'})
    step("stale lesson", "SOP", "POST", "/engagement/learning/LESSON-WIN-01/actions/record",
         {"destination": "playbook", "note": "Again please."}, {"If-Match": '"7"'})
    step("stale pilot", "SOP", "PUT", "/engagement/pilot-measures/PM-1", {"actual": 2}, {"If-Match": '"9"'})
    step("bad room url", "SEL", "POST", "/pursuit/rooms", dict(room_body, websiteUrl="not a url"),
         {"Idempotency-Key": "replay-room-0002"})
    step("bad guest email", "SEL", "POST", "/pursuit/rooms/RM-AH-2027/guests",
         {"name": "X", "email": "nope", "role": "PIT"}, {"Idempotency-Key": "replay-guest-0002"})
    step("read-only field", "SEL", "PUT", "/pursuit/opportunities/OPP-2027-019", {"stage": "P5"}, {"If-Match": '"4"'})
    step("unknown room", "SEL", "POST", "/pursuit/rooms/RM-NOPE/actions/submit-approval", None, {"If-Match": '"1"'})
    step("wrong role approve", "SEL", "POST", "/pursuit/rooms/RM-AH-2027/actions/approve", None, {"If-Match": '"4"'})
    step("bad pilot role", "BUH", "PUT", "/engagement/pilot-measures/PM-1", {"actual": 2}, {"If-Match": '"1"'})

    reads("after")
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"startedAt": started, "steps": steps}, f, indent=1, ensure_ascii=False)
    print(f"{len(steps)} calls saved to {out}")


INSTANT = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$")


def normalise(value, started):
    if isinstance(value, dict):
        return {k: normalise(v, started) for k, v in value.items() if k not in ("traceId", "correlationId", "instance")}
    if isinstance(value, list):
        return [normalise(v, started) for v in value]
    if isinstance(value, str):
        if INSTANT.match(value) and "." in value:
            t = datetime.fromisoformat(value.replace("Z", "+00:00"))
            days = round((t - started).total_seconds() / 86400)
            if abs((t - started).total_seconds() - days * 86400) < 600:
                return f"<clock+{days}d>"
        if value == started.date().isoformat():
            return "<today>"
        value = re.sub(r"EV-LIVE-(\d+)-\d+", r"EV-LIVE-\1-<ms>", value)
        value = re.sub(r"invite=[A-Za-z0-9_-]{20,}", "invite=<secret>", value)
        return value
    return value


def keyorder(value, path, out):
    if isinstance(value, dict):
        out.append((path, list(value.keys())))
        for k, v in value.items():
            keyorder(v, path + "." + k, out)
    elif isinstance(value, list):
        for i, v in enumerate(value):
            keyorder(v, f"{path}[{i}]", out)


def diff(before_file, after_file):
    a = json.load(open(before_file, encoding="utf-8"))
    b = json.load(open(after_file, encoding="utf-8"))
    sa = datetime.fromisoformat(a["startedAt"])
    sb = datetime.fromisoformat(b["startedAt"])
    assert len(a["steps"]) == len(b["steps"]), (len(a["steps"]), len(b["steps"]))
    value_diffs, order_diffs, numeric_only = 0, 0, 0
    for x, y in zip(a["steps"], b["steps"]):
        assert x["name"] == y["name"], (x["name"], y["name"])
        nx = {"status": x["status"], "etag": x["etag"], "body": normalise(x["body"], sa)}
        ny = {"status": y["status"], "etag": y["etag"], "body": normalise(y["body"], sb)}
        if json.dumps(nx, sort_keys=True) != json.dumps(ny, sort_keys=True):
            # Python compares 645000.0 and 645000 as equal: that is the same JSON number written two ways
            if nx == ny:
                numeric_only += 1
                print(f"NUMBER FORM ONLY  {x['name']}")
            else:
                value_diffs += 1
                print(f"DIFF  {x['name']}\n  before: {json.dumps(nx, ensure_ascii=False)[:3000]}\n  after:  {json.dumps(ny, ensure_ascii=False)[:3000]}")
        oa, ob = [], []
        keyorder(nx["body"], "", oa)
        keyorder(ny["body"], "", ob)
        if oa != ob:
            order_diffs += 1
            print(f"KEY ORDER  {x['name']}")
            for (pa, ka), (pb, kb) in zip(oa, ob):
                if ka != kb:
                    print(f"   {pa}: {ka}\n   {pb}: {kb}")
                    break
    print(f"{len(a['steps'])} calls compared: {value_diffs} value differences, {numeric_only} number-form-only, {order_diffs} key-order differences")


if __name__ == "__main__":
    if sys.argv[1] == "run":
        run(sys.argv[2], sys.argv[3])
    else:
        diff(sys.argv[2], sys.argv[3])
