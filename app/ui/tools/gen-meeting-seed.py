"""Generate the meetings stand-in's demo rows from the service's own seed generator, so nothing is typed in twice.

Reads app/db/tools/generate_seed.py (the file that writes the service's V104 and V105 migrations):
  DEMO_PEOPLE, SECURITY_OFFICER   people and their user ids, in the order the migrations insert them
  MORE_DEMO_NAMES, implied_grant  the other twelve staff personas' demo people (V107), so all 22 demo people match
  DEMO_MEETINGS                   the kick-off and the pricing review on the demo bid (V105)
  meeting_lists(masters)          the four meeting lists (V104), with their names and whether they are fixed
And the demo bid's team with each person's role on it from the generated V100 (DS_BID_TEAM).
  meeting_role_permissions(...)   which roles hold MEETING_READ, MEETING_RECORD and ACTION_WORK (V104)

Writes projects/wc-api/src/lib/domains/meeting/meeting.seed.generated.ts. Run: npm run seed:meetings
"""
from __future__ import annotations

import importlib.util
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
UI = HERE.parent
STUDIO = UI.parents[1]
GEN = STUDIO / "app" / "db" / "tools" / "generate_seed.py"
OUT = UI / "projects" / "wc-api" / "src" / "lib" / "domains" / "meeting" / "meeting.seed.generated.ts"


def load(path: Path, name: str):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


def main() -> int:
    g = load(GEN, "generate_seed")
    masters = g.load("masters")
    policy = g.load("screen_policy")

    # User ids follow insertion order: V3 inserts DEMO_PEOPLE in order, V104 then adds the security officer.
    people = [{"userId": i + 1, "login": p[0], "name": p[1], "jobTitle": p[2],
               "roles": [r for r, _t, _a in p[4]]} for i, p in enumerate(g.DEMO_PEOPLE)]
    so = g.SECURITY_OFFICER
    people.append({"userId": len(people) + 1, "login": so[0], "name": so[1], "jobTitle": so[2], "roles": [r for r, _t, _a in so[4]]})
    # V107 inserts the other staff personas' people in the masters' persona order, with the persona's name as job title.
    personas = {p[0]: p for p in masters.PERSONAS}
    for code in [p[0] for p in masters.PERSONAS if p[2] == "Studio"]:
        if code not in g.MORE_DEMO_NAMES:
            continue
        name = g.MORE_DEMO_NAMES[code]
        role, _stype, _attrs = g.implied_grant(code, personas[code][3])
        people.append({"userId": len(people) + 1, "login": g.login_of(name), "name": name, "jobTitle": personas[code][1],
                       "roles": [role]})

    lists = {code: [{"code": g.code_of(v), "label": v} for v in values]
             for code, _name, _role, _scope, values in g.meeting_lists(masters)}
    list_info = {code: {"name": name, "fixed": g.LIST_SCOPE[scope][1] == "Y"}
                 for code, name, _role, scope, _values in g.meeting_lists(masters)}

    # The deal team as V100 writes it: one DS_BID_TEAM row per person, with the role they play on the bid.
    v100 = next((STUDIO / "app" / "db" / "migration" / "demo").glob("V100__*.sql")).read_text(encoding="utf-8")
    team = [{"login": m.group(1), "bidRole": m.group(2)} for m in
            re.finditer(r"INSERT INTO DS_BID_TEAM .*?LOGIN = '([^']+)'\), '([^']+)'", v100)]
    # V160 adds the sizing engineer and legal to the first bid's team.
    v160 = next((STUDIO / "app" / "db" / "migration" / "demo").glob("V160__*.sql")).read_text(encoding="utf-8")
    team += [{"login": m.group(1), "bidRole": m.group(2)} for m in
             re.finditer(r"INSERT INTO DS_BID_TEAM .*?BID-2027-001'\), \(SELECT USER_ID FROM DS_IAM_USER WHERE LOGIN = '([^']+)'\), '([^']+)'", v160)]
    assert team, "no deal team in V100"

    meetings, decisions, actions = [], [], []
    for mi, m in enumerate(g.DEMO_MEETINGS, start=1):
        at = m["at"].replace(" ", "T") + "Z"
        recorded = m.get("status") == "RECORDED"  # held, no minutes yet (V161)
        meetings.append({"id": mi, "minutesId": None if recorded else mi, "type": m["type"], "title": m["title"], "at": at,
                         "visibility": m["visibility"], "recordedBy": m["by"], "attendees": m["attendees"],
                         "summary": m["summary"], "pricePoints": m.get("price"), "status": m.get("status", "CONFIRMED")})
        for text, by, reason, line in m["decisions"]:
            decisions.append({"id": len(decisions) + 1, "meetingId": mi, "text": text, "decidedBy": by, "reason": reason,
                              "sourceLine": line, "recordedAt": at})
        for text, owner, due, status, note, line in m["actions"]:
            closed = status in ("DONE", "DROPPED")
            actions.append({"id": len(actions) + 1, "meetingId": mi, "text": text, "owner": owner, "dueDate": due,
                            "status": status, "closingNote": note, "closedBy": owner if closed else None,
                            "closedAt": (due + "T12:00:00Z") if closed else None, "sourceLine": line})

    data = {
        "people": people,
        "lists": lists,
        "listInfo": list_info,
        "team": team,
        "permissions": g.meeting_role_permissions(policy.SCREENS),
        "meetings": meetings,
        "decisions": decisions,
        "actions": actions,
    }
    body = json.dumps(data, indent=2, ensure_ascii=False)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        "/* GENERATED by tools/gen-meeting-seed.py from app/db/tools/generate_seed.py (the service's V100, V104, V105 and V107 seed).\n"
        " * Do not edit by hand: change the service's generator and run `npm run seed:meetings`. */\n"
        "import type { MeetingSeed } from './meeting.records';\n\n"
        f"export const MEETING_SEED: MeetingSeed = {body};\n",
        encoding="utf-8", newline="\n")
    print(f"wrote {OUT.relative_to(UI)}: {len(meetings)} meetings, {len(decisions)} decisions, {len(actions)} actions")
    return 0


if __name__ == "__main__":
    sys.exit(main())
