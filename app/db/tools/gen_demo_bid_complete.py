"""Generate demo migration V160 and its stand-in twin, so the two never drift.

Why (slice 1 review, 9 Dec 2026): the first demo bid said "40 loaded of 412", "RFP not imported yet" beside lines
that were plainly in, and the sizing engineer and legal had no section, so the workbench refused them. The story
we tell now is simpler and honest: the bank's RFP is fully imported. The bid holds every line it has, the section
totals equal the lines in each section, the import is recorded as committed, and two more sections (sizing, legal)
are owned by the sizing engineer and legal, who join the deal team.

Output:
  db/migration/demo/V160__demo_bid_complete.sql
  ui/projects/wc-api/src/lib/domains/bid/bid-complete.seed.generated.ts

Reads the stand-in's own rows (bid.seed.generated.ts, bid2.seed.ts) for the existing lines, so the import rows
match the lines exactly on both sides.
Run:  python app/db/tools/gen_demo_bid_complete.py
"""
from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path

APP = Path(__file__).resolve().parents[2]
SQL = APP / "db" / "migration" / "demo" / "V160__demo_bid_complete.sql"
BID_DIR = APP / "ui" / "projects" / "wc-api" / "src" / "lib" / "domains" / "bid"
TS = BID_DIR / "bid-complete.seed.generated.ts"


def q(v) -> str:
    if v is None:
        return "NULL"
    if isinstance(v, (int, float)):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


def ts_array(path: Path, name: str):
    text = path.read_text(encoding="utf-8")
    m = re.search(rf"export const {name}[^=]*=\s*(\[.*?\n\]);", text, re.S)
    return json.loads(m.group(1))


def ts_sections(path: Path, record: str):
    text = path.read_text(encoding="utf-8")
    m = re.search(rf"export const {record}[^=]*=\s*\{{(.*?)\n\}};", text, re.S)
    body = m.group(1)
    sm = re.search(r"\"?sections\"?:\s*(\[.*?\n  \])", body, re.S)
    raw = sm.group(1)
    raw = re.sub(r"(\{|,)\s*(\w+):", r'\1 "\2":', raw)
    raw = raw.replace("'", '"')
    raw = re.sub(r",\s*\]", "]", raw)
    return json.loads(raw)


def line(ref, sort, priority, req, answer, fit, band, origin, status, owner, since, src=None, cost=None, flags=()):
    return {
        "ref": ref, "sort": sort, "priority": priority, "requirement": req, "answer": answer, "fit": fit, "band": band,
        "origin": origin, "status": status, "owner": owner, "sinceDays": since,
        "source": {"where": src[0], "release": src[1], "passage": src[2]} if src else None,
        "costDays": cost[0] if cost else None, "costNote": cost[1] if cost else None, "flags": list(flags),
    }


KENJI, CLARA = "kenji.sato", "clara.novak"
NEW_SECTIONS = [
    {"code": "G", "name": "Sizing and volumes", "owner": KENJI},
    {"code": "H", "name": "Contract and legal terms", "owner": CLARA},
]
NEW_LINES = {
    "G": [
        line("G.01", 0, "Must",
             "The platform shall handle 25,000 client accounts and 400,000 positions at go-live, growing by 15% a year for five years.",
             "We size for 25,000 accounts and 400,000 positions at go-live and 50,000 accounts by year five. The sizing workbook shows the servers and storage for each year.",
             "STANDARD", "STRONG", "LIBRARY", "DRAFTED", KENJI, 2,
             ("Sizing · Reference volumes", "R26.3", "The standard production profile is sized for up to 60,000 accounts and 1.2 million positions.")),
        line("G.02", 1, "Must",
             "End-of-day processing shall finish within two hours at a peak of 12,000 orders a day.",
             "At 12,000 orders a day the standard end-of-day run finishes in about 70 minutes on the reference profile. We will confirm the timing with a load test on the bank's own volumes.",
             "CONFIGURE", "CHECK", "AI", "DRAFTED", KENJI, 1,
             ("Sizing · Batch benchmarks", "R26.3", "End of day for 10,000 orders completes in 58 minutes on the reference production profile.")),
        line("G.03", 2, "Must",
             "The supplier shall provide a disaster recovery environment sized to match production.",
             "We provide a disaster recovery environment that matches production. Building it and running the first failover test is priced as an extension.",
             "EXTEND", "CHECK", "AI", "DRAFTED", KENJI, 3,
             ("Hosting · Resilience", "R26.3", "Standard hosting includes a warm standby at half of production capacity."),
             (22, "Disaster recovery build to full production size and the first failover test"), ("COSTED",)),
        line("G.04", 3, "Should",
             "The supplier shall size separate test and training environments.",
             "We include one test and one training environment, each sized at a quarter of production.",
             "STANDARD", "STRONG", "LIBRARY", "DRAFTED", KENJI, 4,
             ("Hosting · Environments", "R26.3", "Standard hosting includes test and training environments at 25% of production capacity.")),
    ],
    "H": [
        line("H.01", 0, "Must",
             "The supplier shall accept the bank's limitation of liability of twice the annual contract value.",
             None, None, "NONE", "NONE", "DRAFTED", CLARA, 2),
        line("H.02", 1, "Must",
             "The supplier shall sign the bank's data processing agreement under UK GDPR.",
             "We sign data processing agreements under UK GDPR as standard and will work from the bank's own form.",
             "STANDARD", "STRONG", "LIBRARY", "DRAFTED", CLARA, 3,
             ("Contracts · Data protection", "R26.3", "Our standard terms include a UK GDPR data processing agreement; we accept a client's own form after review.")),
        line("H.03", 2, "Must",
             "The contract shall be governed by the laws of England and Wales.",
             "We accept the laws of England and Wales and the courts of London.",
             "STANDARD", "STRONG", "LIBRARY", "DRAFTED", CLARA, 3,
             ("Contracts · Governing law", "R26.3", "For UK clients our standard terms use the laws of England and Wales.")),
        line("H.04", 3, "Should",
             "The supplier shall place the source code in escrow with an agent the bank approves.",
             "We offer source code escrow through our escrow agent, refreshed at each major release. We can use another agent the bank names.",
             "CONFIGURE", "CHECK", "AI", "DRAFTED", CLARA, 1,
             ("Contracts · Escrow", "R26.3", "Escrow is available through our standard agent with release-level deposits.")),
    ],
}
NULL_TAIL = {k: None for k in (
    "approvedText", "changedWhy", "nameFound", "partnerCost", "partnerCostPer", "partnerCostNote", "promiseRelease",
    "promiseDate", "claim", "returnNote", "returnNoteBy", "approvedBy", "approvedAt", "approvedOnLabel", "downgradeFrom",
    "downgradeReason")}
HEADER = ["Ref", "Section", "Requirement", "Priority"]
FILE_BYTES = (",".join(HEADER) + "\r\n").encode("utf-8")
FILES = {"BID-2027-001": "Ashcombe_Hale_RFP_requirements.csv", "BID-2027-002": "Northgate_Mutual_reporting_RFP.csv"}


def ts_line(l, section):
    out = {"ref": l["ref"], "sectionCode": section, "priority": l["priority"], "requirement": l["requirement"],
           "answer": l["answer"], "fit": l["fit"], "band": l["band"], "origin": l["origin"], "status": l["status"],
           "owner": l["owner"], "waitingFor": None, "sinceDays": l["sinceDays"], "source": l["source"]}
    out.update(NULL_TAIL)
    out.update({"costDays": l["costDays"], "costNote": l["costNote"], "flags": l["flags"], "signedKinds": [], "version": 1})
    # keep the LineRecord key order the other seeds use
    order = ["ref", "sectionCode", "priority", "requirement", "answer", "fit", "band", "origin", "status", "owner",
             "waitingFor", "sinceDays", "source", "approvedText", "changedWhy", "nameFound", "costDays", "costNote",
             "partnerCost", "partnerCostPer", "partnerCostNote", "promiseRelease", "promiseDate", "claim", "returnNote",
             "returnNoteBy", "approvedBy", "approvedAt", "approvedOnLabel", "downgradeFrom", "downgradeReason", "flags",
             "signedKinds", "version"]
    return {k: out[k] for k in order}


def main():
    gen = BID_DIR / "bid.seed.generated.ts"
    bid1_lines = ts_array(gen, "BID_LINE_RECORDS")
    bid1_sections = ts_sections(gen, "BID_RECORD")
    bid2_lines = ts_array(BID_DIR / "bid2.seed.ts", "BID2_LINE_RECORDS")
    bid2_sections = ts_sections(BID_DIR / "bid2.seed.ts", "BID2_RECORD")

    extra = [ts_line(l, s["code"]) for s in NEW_SECTIONS for l in NEW_LINES[s["code"]]]
    all1 = bid1_lines + extra
    sec1 = [{"code": s["code"], "name": s["name"], "owner": s["owner"]} for s in bid1_sections] + NEW_SECTIONS
    bids = {"BID-2027-001": (sec1, all1), "BID-2027-002": ([{"code": s["code"], "name": s["name"], "owner": s["owner"]} for s in bid2_sections], bid2_lines)}

    sql = [
        "-- Deal Studio V160 (demo data): the demo bids tell one honest story. The bank's RFP is fully imported.",
        "-- GENERATED by app/db/tools/gen_demo_bid_complete.py. Do not edit by hand. The stand-in carries the same rows",
        "-- (wc-api domains/bid/bid-complete.seed.generated.ts). The banks and people are fictional.",
        "-- 1. The sizing engineer and legal join the first bid's team and own a section each (sizing, legal), so the",
        "--    workbench opens for them on their own lines.",
        "-- 2. Every section's total is the lines it holds, and the bid's total is the sum: no 'loaded so far'.",
        "-- 3. Each demo bid carries its committed RFP import (the file's header row, its rows and the counts), so set-up",
        "--    and the import page say the RFP is in.",
        "",
        "INSERT INTO DS_BID_TEAM (BID_ID, USER_ID, TEAM_ROLE, ADDED_BY) SELECT (SELECT BID_ID FROM DS_BID_BID WHERE BID_REF = 'BID-2027-001'), (SELECT USER_ID FROM DS_IAM_USER WHERE LOGIN = 'kenji.sato'), 'Sizing engineer', 'SEED' FROM DUAL;",
        "INSERT INTO DS_BID_TEAM (BID_ID, USER_ID, TEAM_ROLE, ADDED_BY) SELECT (SELECT BID_ID FROM DS_BID_BID WHERE BID_REF = 'BID-2027-001'), (SELECT USER_ID FROM DS_IAM_USER WHERE LOGIN = 'clara.novak'), 'Legal', 'SEED' FROM DUAL;",
        "",
    ]
    bid = "(SELECT BID_ID FROM DS_BID_BID WHERE BID_REF = 'BID-2027-001')"
    for i, s in enumerate(NEW_SECTIONS):
        n = len(NEW_LINES[s["code"]])
        sql.append(
            "INSERT INTO DS_BID_SECTION (BID_ID, SECTION_CODE, SECTION_NAME, OWNER_ID, TOTAL_LINES, SORT_ORDER, BU_CODE, SCOPE_VALUE, CREATED_BY) "
            f"SELECT {bid}, {q(s['code'])}, {q(s['name'])}, (SELECT USER_ID FROM DS_IAM_USER WHERE LOGIN = {q(s['owner'])}), {n}, {len(bid1_sections) + i}, 'WEALTH', 'EMACH_WEALTH', 'SEED' FROM DUAL;")
    sql.append("")
    for s in NEW_SECTIONS:
        for l in NEW_LINES[s["code"]]:
            src = l["source"] or {"where": None, "release": None, "passage": None}
            sec = f"(SELECT SECTION_ID FROM DS_BID_SECTION WHERE BID_ID = {bid} AND SECTION_CODE = {q(s['code'])})"
            sql.append(
                "INSERT INTO DS_BID_REQUIREMENT_LINE (BID_ID, SECTION_ID, LINE_REF, SORT_ORDER, PRIORITY, REQUIREMENT_TEXT, ANSWER_TEXT, OUR_FIT, BAND, ORIGIN, STATUS, OWNER_ID, STATE_SINCE, SOURCE_WHERE, SOURCE_RELEASE, SOURCE_PASSAGE, COST_DAYS, COST_NOTE, BU_CODE, SCOPE_VALUE, CREATED_BY) "
                f"SELECT {bid}, {sec}, {q(l['ref'])}, {l['sort']}, {q(l['priority'])}, {q(l['requirement'])}, {q(l['answer'])}, {q(l['fit'])}, {q(l['band'])}, {q(l['origin'])}, {q(l['status'])}, "
                f"(SELECT USER_ID FROM DS_IAM_USER WHERE LOGIN = {q(l['owner'])}), CURRENT_TIMESTAMP - INTERVAL '{l['sinceDays']}' DAY, {q(src['where'])}, {q(src['release'])}, {q(src['passage'])}, "
                f"{q(l['costDays'])}, {q(l['costNote'])}, 'WEALTH', 'EMACH_WEALTH', 'SEED' FROM DUAL;")
            for f in l["flags"]:
                sql.append(f"INSERT INTO DS_BID_LINE_FLAG (LINE_ID, FLAG_CODE, RAISED_BY) SELECT LINE_ID, {q(f)}, 'SEED' FROM DS_BID_REQUIREMENT_LINE WHERE BID_ID = {bid} AND LINE_REF = {q(l['ref'])};")
    sql.append("")

    imports_ts = []
    sha = hashlib.sha256(FILE_BYTES).hexdigest()
    for n, (ref, (sections, lines)) in enumerate(bids.items(), start=1):
        b = f"(SELECT BID_ID FROM DS_BID_BID WHERE BID_REF = {q(ref)})"
        counts = {s["code"]: sum(1 for l in lines if l["sectionCode"] == s["code"]) for s in sections}
        sql.append(f"-- {ref}: {len(lines)} lines in " + ", ".join(f"{c} {k}" for c, k in counts.items()))
        sql.append(f"UPDATE DS_BID_BID SET TOTAL_LINES = {len(lines)} WHERE BID_REF = {q(ref)};")
        for c, k in counts.items():
            sql.append(f"UPDATE DS_BID_SECTION SET TOTAL_LINES = {k} WHERE BID_ID = {b} AND SECTION_CODE = {q(c)};")
        name = FILES[ref]
        sql.append(
            "INSERT INTO DS_BID_IMPORT (BID_ID, FILE_NAME, FILE_KIND, FILE_SIZE, FILE_SHA256, FILE_CONTENT, HEADER_ROW, COL_REF, COL_SECTION, COL_REQUIREMENT, COL_PRIORITY, STATUS, LINES_CREATED, COMMITTED_BY, COMMITTED_AT, CREATED_BY) "
            f"SELECT {b}, {q(name)}, 'CSV', {len(FILE_BYTES)}, {q(sha)}, HEXTORAW({q(FILE_BYTES.hex().upper())}), 1, 0, 1, 2, 3, 'COMMITTED', {len(lines)}, 'tom.hale', CURRENT_TIMESTAMP - INTERVAL '6' DAY, 'tom.hale' FROM DUAL;")
        imp = f"(SELECT MAX(IMPORT_ID) FROM DS_BID_IMPORT WHERE BID_ID = {b})"
        names = {s["code"]: s["name"] for s in sections}
        rows_ts = []
        for i, l in enumerate(lines, start=1):
            sql.append(
                "INSERT INTO DS_BID_IMPORT_ROW (IMPORT_ID, ROW_KEY, SORT_ORDER, SOURCE_ROWS, LINE_REF, SECTION_TEXT, SECTION_CODE, PRIORITY, REQUIREMENT_TEXT, ORIGIN) "
                f"SELECT {imp}, {i}, {i}, {q(str(i + 1))}, {q(l['ref'])}, {q(names[l['sectionCode']])}, {q(l['sectionCode'])}, {q(l['priority'])}, {q(l['requirement'])}, 'FILE' FROM DUAL;")
            rows_ts.append({"key": i, "sort": i, "sourceRows": str(i + 1), "ref": l["ref"], "sectionText": names[l["sectionCode"]],
                            "sectionCode": l["sectionCode"], "priority": l["priority"], "requirement": l["requirement"], "origin": "FILE"})
        for c, k in counts.items():
            sql.append(f"INSERT INTO DS_BID_IMPORT_COUNT (IMPORT_ID, SECTION_CODE, EXPECTED_LINES) SELECT {imp}, {q(c)}, {k} FROM DUAL;")
        sql.append("")
        imports_ts.append({"id": n, "bidRef": ref, "fileName": name, "fileKind": "CSV", "fileSize": len(FILE_BYTES),
                           "grid": {"sheetName": None, "rows": [{"rowNo": 1, "cells": HEADER}]}, "headerRow": 1,
                           "colRef": 0, "colSection": 1, "colRequirement": 2, "colPriority": 3, "status": "COMMITTED",
                           "linesCreated": len(lines), "version": 1, "rows": rows_ts, "counts": counts})

    SQL.write_text("\n".join(sql) + "\n", encoding="utf-8", newline="\n")
    j = lambda v: json.dumps(v, ensure_ascii=False, indent=2)
    TS.write_text(
        "// GENERATED by app/db/tools/gen_demo_bid_complete.py (with demo migration V160). Do not edit by hand.\n"
        "// The first demo bid's sizing and legal sections and lines, its people, and each demo bid's committed RFP import.\n"
        "import type { LineRecord, PersonRef } from './bid.records';\n\n"
        f"export const BID_EXTRA_SECTIONS: readonly {{ readonly code: string; readonly name: string; readonly owner: string }}[] = {j(NEW_SECTIONS)};\n\n"
        f"export const BID_EXTRA_LINES: readonly LineRecord[] = {j(extra)};\n\n"
        f"export const BID_EXTRA_PEOPLE: readonly PersonRef[] = {j([{'login': KENJI, 'name': 'Kenji Sato'}, {'login': CLARA, 'name': 'Clara Novak'}])};\n\n"
        "/** Each demo bid's committed import, as the bid set-up stand-in stores it (DS_BID_IMPORT, its rows and counts). */\n"
        f"export const BID_SEED_IMPORTS = {j(imports_ts)} as const;\n",
        encoding="utf-8", newline="\n")
    print(f"V160: bid 1 {len(all1)} lines, bid 2 {len(bid2_lines)} lines; wrote {SQL.name} and {TS.name}")


if __name__ == "__main__":
    main()
