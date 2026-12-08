"""Generate the seed migrations from the scope's own data, so nothing is typed in twice.

  V3__seed_access.sql   roles (scope personas), permissions, sign-off rules, the owner group,
                        demo staff people and their grants
  V5__seed_policy.sql   screen access and field policy (scope screen policy)
  demo/V100__demo_bid.sql  one formal bid with 40 loaded lines (the workbench prototype's data)

Sources, read at generation time:
  scope/data/masters.py        PERSONAS
  scope/data/screen_policy.py  SCREENS, FIELDS
  design/options_workbench/shared/bid.js   the demo bid (read through node)

Run from anywhere:  python app/db/tools/generate_seed.py
The output is deterministic. Re-run it when the scope files change, as a new migration version
once the earlier one has been applied anywhere that matters.
"""
from __future__ import annotations

import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
STUDIO = HERE.parents[2]            # D:\Microsite\Deal_Studio
SCOPE = STUDIO / "scope" / "data"
BIDJS = STUDIO / "design" / "options_workbench" / "shared" / "bid.js"
OUT = HERE.parent / "migration"
BY = "SEED"


def load(name: str):
    spec = importlib.util.spec_from_file_location(name, SCOPE / f"{name}.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def q(v) -> str:
    """SQL literal. None becomes NULL; text has its quotes doubled."""
    if v is None or v == "":
        return "NULL"
    if isinstance(v, (int, float)):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


def camel(label: str) -> str:
    words = re.findall(r"[A-Za-z0-9]+", label)
    return words[0].lower() + "".join(w.capitalize() for w in words[1:]) if words else "field"


# ===================================================================== access model
# Persona kind in the masters: Studio = staff, Prospect/Client/Partner = guests, System = automation.
KIND = {"Studio": "STAFF", "Prospect": "GUEST", "Client": "GUEST", "Partner": "GUEST", "System": "SYSTEM"}
WHOLE_SCOPE = {"BUH", "ADM", "SEC", "SOP"}   # read every pursuit in their scope without joining the deal team

PERMISSIONS = [
    ("BID_READ", "bid", "Open a bid and read its lines"),
    ("BID_CREATE", "bid", "Create a bid, import the RFP and set sections"),
    ("BID_ASSIGN", "bid", "Assign lines and sections to owners"),
    ("BID_LINE_EDIT", "bid", "Answer a line and set its fit"),
    ("BID_LINE_APPROVE", "bid", "Approve answers on lines"),
    ("BID_LINE_SIGNOFF", "bid", "Sign off priced, dated, partner, unsourced or downgraded lines"),
    ("BID_LINE_RETURN", "bid", "Return a line to its owner with a note"),
    ("BID_SUBMIT", "bid", "Run the submission check and export the response"),
    ("BID_FINAL_SIGNOFF", "bid", "Give the final sign-off on a submission"),
    ("PURSUIT_WORK", "pursuit", "Create and work pursuits and rooms"),
    ("PURSUIT_READ", "pursuit", "Read pursuits and rooms"),
    ("COMMERCIAL_PRICE", "commercial", "Price a deal from the price book"),
    ("COMMERCIAL_APPROVE", "commercial", "Approve discounts over the limit"),
    ("KNOWLEDGE_EDIT", "knowledge", "Curate a product line's content"),
    ("KNOWLEDGE_PUBLISH", "knowledge", "Approve and publish a product line version"),
    ("SANDBOX_RUN", "sandbox", "Provision, extend and reclaim sandboxes"),
    ("ENGAGEMENT_GUEST", "engagement", "Use a deal room as a guest"),
    ("CFG_MANAGE", "config", "Change configuration through a versioned release"),
    ("CFG_APPROVE", "config", "Approve a configuration release"),
    ("IAM_MANAGE", "iam", "Add people and grant roles"),
    ("IAM_REVIEW", "iam", "Review grants"),
    ("AUDIT_READ", "audit", "Search the audit trail"),
]

ROLE_PERMISSIONS = {
    "SEL": ["BID_READ", "PURSUIT_WORK", "PURSUIT_READ"],
    "FNL": ["BID_READ", "BID_LINE_EDIT", "BID_LINE_APPROVE"],
    "TEC": ["BID_READ", "BID_LINE_EDIT", "BID_LINE_APPROVE"],
    "SIZ": ["BID_READ", "BID_LINE_EDIT", "BID_LINE_APPROVE"],
    "LEG": ["BID_READ", "BID_LINE_EDIT", "BID_LINE_APPROVE"],
    "PRV": ["BID_READ", "BID_LINE_APPROVE", "BID_LINE_SIGNOFF", "BID_LINE_RETURN"],
    "COM": ["BID_READ", "BID_LINE_SIGNOFF", "BID_LINE_RETURN", "COMMERCIAL_PRICE"],
    "BID": ["BID_READ", "BID_CREATE", "BID_ASSIGN", "BID_SUBMIT"],
    "FAP": ["BID_READ", "BID_FINAL_SIGNOFF", "PURSUIT_READ"],
    "BUH": ["BID_READ", "PURSUIT_READ", "COMMERCIAL_APPROVE"],
    "PLA": ["KNOWLEDGE_EDIT"],
    "CED": ["KNOWLEDGE_EDIT"],
    "PLP": ["KNOWLEDGE_PUBLISH", "CFG_APPROVE"],
    "CMO": ["COMMERCIAL_PRICE", "KNOWLEDGE_EDIT"],
    "SBO": ["KNOWLEDGE_EDIT"],
    "RGO": ["KNOWLEDGE_EDIT"],
    "SOP": ["PURSUIT_READ", "CFG_MANAGE"],
    "OPS": ["SANDBOX_RUN"],
    "ADM": ["CFG_MANAGE", "IAM_MANAGE", "AUDIT_READ"],
    "SEC": ["IAM_REVIEW", "CFG_APPROVE", "AUDIT_READ"],
    "ENB": ["KNOWLEDGE_EDIT"],
    "MKT": ["PURSUIT_WORK"],
    "PBE": ["ENGAGEMENT_GUEST"], "PSP": ["ENGAGEMENT_GUEST"], "PIT": ["ENGAGEMENT_GUEST"],
    "PPR": ["ENGAGEMENT_GUEST"], "EXC": ["ENGAGEMENT_GUEST"], "PAR": ["ENGAGEMENT_GUEST"],
}

# Sign-off rules, from the workbench: the first flag in this order decides who signs.
SIGNOFF_RULES = [
    ("DOWNGRADE", "PRODUCT", 1, "The fit moved away from a priced or dated code"),
    ("COSTED", "COMMERCIAL", 2, "A priced build goes into the commercial"),
    ("DATED", "PRODUCT", 3, "A release date becomes part of the contract"),
    ("PARTNER", "COMMERCIAL", 4, "A partner cost goes into the commercial"),
    ("PERSONAL", "PRODUCT", 5, "The answer was written by a person with no source behind it"),
]

BU = "WEALTH"
LINE = "EMACH_WEALTH"
REGION = "UK"

# Demo staff. Illustrative names only. The five bid people match the workbench prototype's cast.
# (login, display name, job title, initials used by the prototype, [(role, scope type, scope attributes)])
DEMO_PEOPLE = [
    ("asha.rao", "Asha Rao", "Functional lead", "AR", [("FNL", "PRODUCT_LINE", {})]),
    ("li.wei", "Li Wei", "Technical lead", "LW", [("TEC", "PRODUCT_LINE", {})]),
    # The prototype's product reviewer also owns lines, so he holds the functional role too.
    ("daniel.mensah", "Daniel Mensah", "Product reviewer", "DM", [("PRV", "PRODUCT_LINE", {}), ("FNL", "PRODUCT_LINE", {})]),
    ("sofia.costa", "Sofia Costa", "Commercial", "SC", [("COM", "BU", {})]),
    ("tom.hale", "Tom Hale", "Bid manager", "TH", [("BID", "PRODUCT_LINE", {})]),
    ("sam.okafor", "Sam Okafor", "Account lead", "SO", [("SEL", "REGION", {"REGION_CODE": REGION})]),
    ("jordan.lee", "Jordan Lee", "Final approver", "JL", [("FAP", "BU", {})]),
    ("elena.duarte", "Elena Duarte", "Business unit head", "ED", [("BUH", "BU", {})]),
    ("casey.morgan", "Casey Morgan", "Platform administrator", "CM", [("ADM", "GLOBAL", {})]),
    # Holds the same role as Asha but on another product line: the scope check must refuse them.
    ("noor.haddad", "Noor Haddad", "Functional lead, lending", "NH", [("FNL", "PRODUCT_LINE", {"PRODUCT_LINE": "EMACH_LENDING"})]),
]


def gen_access(personas) -> str:
    out = ["-- Deal Studio V3: roles, permissions, sign-off rules and demo people.",
           "-- GENERATED by app/db/tools/generate_seed.py from scope/data/masters.py. Do not edit by hand.",
           "-- Demo people carry SOURCE = 'DEMO'. They can sign in only through the demo sign-in, which is off",
           "-- unless dealstudio.auth.mode = demo.", ""]
    out.append("-- permissions")
    for code, module, desc in PERMISSIONS:
        out.append(f"INSERT INTO DS_IAM_PERMISSION (PERMISSION_CODE, MODULE, DESCRIPTION) VALUES ({q(code)}, {q(module)}, {q(desc)});")
    out.append("\n-- roles: one per persona in the scope masters")
    for code, name, kind, group, desc, _src in personas:
        out.append(
            "INSERT INTO DS_IAM_ROLE (ROLE_CODE, ROLE_NAME, ROLE_KIND, ROLE_GROUP, DESCRIPTION, READS_WHOLE_SCOPE, CREATED_BY) "
            f"VALUES ({q(code)}, {q(name)}, {q(KIND[kind])}, {q(group)}, {q(desc)}, {q('Y' if code in WHOLE_SCOPE else 'N')}, {q(BY)});")
    out.append("\n-- what each role may do")
    known = {p[0] for p in personas}
    for role, perms in ROLE_PERMISSIONS.items():
        assert role in known, f"role {role} is not a persona in masters.py"
        for p in perms:
            out.append(f"INSERT INTO DS_IAM_ROLE_PERMISSION (ROLE_CODE, PERMISSION_CODE) VALUES ({q(role)}, {q(p)});")
    out.append("\n-- sign-off rules: which flag needs which reviewer; the lowest priority present wins")
    for flag, kind, pri, why in SIGNOFF_RULES:
        out.append("INSERT INTO DS_BID_SIGNOFF_RULE (FLAG_CODE, SIGNER_KIND, PRIORITY, REASON, CREATED_BY) "
                   f"VALUES ({q(flag)}, {q(kind)}, {pri}, {q(why)}, {q(BY)});")
    out.append("\n-- scopes and the product line's owner group")
    out.append(f"INSERT INTO DS_CFG_SCOPE (SCOPE_TYPE, SCOPE_CODE, SCOPE_NAME, CREATED_BY) VALUES ('GLOBAL', 'ALL', 'Everything', {q(BY)});")
    out.append(f"INSERT INTO DS_CFG_SCOPE (SCOPE_TYPE, SCOPE_CODE, SCOPE_NAME, PARENT_ID, CREATED_BY) "
               f"SELECT 'BU', {q(BU)}, 'Wealth business unit', SCOPE_ID, {q(BY)} FROM DS_CFG_SCOPE WHERE SCOPE_TYPE = 'GLOBAL' AND SCOPE_CODE = 'ALL';")
    for pl, name in ((LINE, "eMACH.ai Wealth"), ("EMACH_LENDING", "eMACH.ai Lending")):
        out.append(f"INSERT INTO DS_CFG_SCOPE (SCOPE_TYPE, SCOPE_CODE, SCOPE_NAME, PARENT_ID, BU_CODE, CREATED_BY) "
                   f"SELECT 'PRODUCT_LINE', {q(pl)}, {q(name)}, SCOPE_ID, {q(BU)}, {q(BY)} FROM DS_CFG_SCOPE WHERE SCOPE_TYPE = 'BU' AND SCOPE_CODE = {q(BU)};")
    out.append(f"INSERT INTO DS_CFG_SCOPE (SCOPE_TYPE, SCOPE_CODE, SCOPE_NAME, PARENT_ID, BU_CODE, CREATED_BY) "
               f"SELECT 'REGION', {q(REGION)}, 'United Kingdom', SCOPE_ID, {q(BU)}, {q(BY)} FROM DS_CFG_SCOPE WHERE SCOPE_TYPE = 'BU' AND SCOPE_CODE = {q(BU)};")
    out.append(f"INSERT INTO DS_IAM_OWNER_GROUP (PRODUCT_LINE, GROUP_NAME, BU_CODE, SCOPE_VALUE, CREATED_BY) "
               f"VALUES ({q(LINE)}, 'eMACH.ai Wealth owner group', {q(BU)}, {q(LINE)}, {q(BY)});")
    out.append("\n-- demo people and their grants")
    for login, name, title, _ini, grants in DEMO_PEOPLE:
        region = REGION if any(g[1] == "REGION" for g in grants) else None
        out.append("INSERT INTO DS_IAM_USER (LOGIN, DISPLAY_NAME, JOB_TITLE, REGION_CODE, SOURCE, BU_CODE, CREATED_BY) "
                   f"VALUES ({q(login)}, {q(name)}, {q(title)}, {q(region)}, 'DEMO', {q(BU)}, {q(BY)});")
        for role, stype, attrs in grants:
            bu = None if stype == "GLOBAL" else BU
            pl = attrs.get("PRODUCT_LINE", LINE if stype == "PRODUCT_LINE" else None)
            rg = attrs.get("REGION_CODE")
            svalue = {"GLOBAL": None, "BU": BU, "PRODUCT_LINE": pl, "REGION": rg}[stype]
            out.append(
                "INSERT INTO DS_IAM_ROLE_GRANT (USER_ID, ROLE_CODE, SCOPE_TYPE, SCOPE_VALUE, BU_CODE, PRODUCT_LINE, REGION_CODE, GRANTED_BY, CREATED_BY) "
                f"SELECT USER_ID, {q(role)}, {q(stype)}, {q(svalue)}, {q(bu)}, {q(pl)}, {q(rg)}, {q(BY)}, {q(BY)} "
                f"FROM DS_IAM_USER WHERE LOGIN = {q(login)};")
    return "\n".join(out) + "\n"


# ===================================================================== screen and field policy
MODE = {"Work": "WORK", "Review": "REVIEW", "Read": "READ"}
LEVEL = {"E": "EDIT", "R": "READ", "H": "HIDDEN"}
COND = {"owner": "LINE_OWNER", "holder": "SIGNOFF_HOLDER"}

# The workbench line is the one resource the API serves today, so its fields map to the exact
# attribute names of the line resource. Other screens get a key derived from the label until built.
LINE_KEYS = {
    "Bank reference and section": ["section", "priority"],
    "Requirement text": ["requirement"],
    "Answer": ["answer"],
    "Fit": ["fit"],
    "Bank code and score": ["bankCode", "score"],
    "Downgrade reason": ["downgradeReason"],
    "Source passage": ["source", "band", "origin"],
    "Days": ["costDays", "costNote"],
    "Cost": ["cost"],
    "Promise date": ["promise"],
    "Partner and partner cost": ["partnerCost"],
    "Name and claim flags": ["flags", "claim"],
    "Return note": ["returnNote"],
    "Holder and waiting since": ["holder", "since"],
    "Assigned owner": ["owner"],
}


# DS-BID-01's bid header maps to the bid resource's attribute names.
BID_KEYS = {
    "Bank and opportunity": ["account", "title", "stage"],
    "Due date and time": ["dueAt"],
    "Tracker template": ["trackerTemplate"],
    "Response scale": ["scale"],
}


def gen_policy(screens, fields, roles: set[str]) -> str:
    out = ["-- Deal Studio V5: who reaches which screen, and what each field is for them.",
           "-- GENERATED by app/db/tools/generate_seed.py from scope/data/screen_policy.py. Do not edit by hand.", ""]
    out.append("-- screen access: a persona without a row does not see the screen")
    for scope_item, screen, per in screens:
        for role, (mode, purpose) in per.items():
            assert role in roles, f"{screen}: persona {role} is not a role"
            out.append("INSERT INTO DS_CFG_SCREEN_ACCESS (SCOPE_ITEM, SCREEN_ID, ROLE_CODE, ACCESS_MODE, PURPOSE, CREATED_BY) "
                       f"VALUES ({q(scope_item)}, {q(screen)}, {q(role)}, {q(MODE[mode])}, {q(purpose)}, {q(BY)});")
    access = {(screen, role) for _si, screen, per in screens for role in per}
    out.append("\n-- field policy: personas not listed for a field do not see it")
    n = 0
    for screen, section, label, _what, input_type, data_type, values, mandatory, per in fields:
        if screen == "DS-BID-04":
            resource, keys = "line", LINE_KEYS[label]
        elif screen == "DS-BID-01" and section == "Bid":
            resource, keys = "bid", BID_KEYS[label]
        else:
            resource, keys = camel(section), [camel(label)]
        for role, mode in per.items():
            assert role in roles, f"{screen}/{label}: persona {role} is not a role"
            assert (screen, role) in access, f"{screen}/{label}: {role} has a field but no access to the screen"
            parts = mode.split()
            level, cond = LEVEL[parts[0]], COND[parts[1]] if len(parts) > 1 else "NONE"
            for key in keys:
                n += 1
                out.append(
                    "INSERT INTO DS_CFG_FIELD_POLICY (SCREEN_ID, RESOURCE_NAME, SECTION_NAME, FIELD_LABEL, FIELD_KEY, ROLE_CODE, "
                    "ACCESS_LEVEL, EDIT_CONDITION, INPUT_TYPE, DATA_TYPE, VALUE_LIST, MANDATORY, CREATED_BY) VALUES ("
                    f"{q(screen)}, {q(resource)}, {q(section)}, {q(label)}, {q(key)}, {q(role)}, {q(level)}, {q(cond)}, "
                    f"{q(input_type)}, {q(data_type)}, {q(values)}, {q(mandatory)}, {q(BY)});")
    out.append(f"\n-- {n} field policy rows")
    return "\n".join(out) + "\n"


# ===================================================================== demo bid
FIT = {"Standard": "STANDARD", "Configure": "CONFIGURE", "Extend": "EXTEND", "Roadmap": "ROADMAP",
       "Partner": "PARTNER", "Not supported": "NOT_SUPPORTED"}
MONEY = {"C": "PRICED", "E": "DATED"}
OTHER_CLIENTS = ["Northgate Bank"]   # names the guardrail looks for in the prototype's data
BID_REF = "BID-2027-001"
# The workbench prototype's release list (workbench.html, RELEASES)
RELEASES = [("R27.1", "Jun 2027"), ("R27.2", "Sep 2027"), ("R27.3", "Dec 2027")]


def read_bid() -> dict:
    node = os.environ.get("NODE") or shutil.which("node") or r"C:\Users\pavan1.kallur\nodejs\node.exe"
    js = "global.window={};require(process.argv[1]);process.stdout.write(JSON.stringify(window.BID));"
    res = subprocess.run([node, "-e", js, str(BIDJS)], capture_output=True, text=True, encoding="utf-8", check=True)
    return json.loads(res.stdout)


def gen_demo(b: dict) -> str:
    login = {ini: lg for lg, _n, _t, ini, _g in DEMO_PEOPLE}

    def uid(ini):
        return "NULL" if not ini else f"(SELECT USER_ID FROM DS_IAM_USER WHERE LOGIN = {q(login[ini])})"

    bid_id = f"(SELECT BID_ID FROM DS_BID_BID WHERE BID_REF = {q(BID_REF)})"
    out = ["-- Deal Studio V100 (demo data): one formal bid with the workbench prototype's 40 loaded lines.",
           "-- GENERATED by app/db/tools/generate_seed.py from design/options_workbench/shared/bid.js. Do not edit by hand.",
           "-- The bank is fictional. Loaded only where flyway locations include db/migration/demo.", ""]
    scale = "DEMO_BANK_FIVE"
    out.append("INSERT INTO DS_BID_RESPONSE_SCALE (SCALE_CODE, SCALE_NAME, REGION_CODE, BU_CODE, CREATED_BY) "
               f"VALUES ({q(scale)}, {q(b['bankScale']['name'])}, {q(REGION)}, {q(BU)}, {q(BY)});")
    sid = f"(SELECT SCALE_ID FROM DS_BID_RESPONSE_SCALE WHERE SCALE_CODE = {q(scale)})"
    for i, c in enumerate(b["bankScale"]["codes"]):
        out.append("INSERT INTO DS_BID_SCALE_CODE (SCALE_ID, BANK_CODE, LABEL, SCORE, MONEY_RULE, NOTE, SORT_ORDER) "
                   f"VALUES ({sid}, {q(c['code'])}, {q(c['label'])}, {c['score']}, {q(MONEY.get(c['code'], 'NONE'))}, {q(c['note'])}, {i});")
    for fit, code in b["ourFit"].items():
        out.append(f"INSERT INTO DS_BID_SCALE_FIT (SCALE_ID, OUR_FIT, BANK_CODE) VALUES ({sid}, {q(FIT[fit])}, {q(code)});")

    out.append("\n-- the product releases a dated line can promise (the workbench's release list)")
    out.append("INSERT INTO DS_CFG_LIST (LIST_CODE, LIST_NAME, OWNER_ROLE, USUAL_SCOPE, SCOPE_TYPE, SCOPE_VALUE, CREATED_BY) "
               f"VALUES ('PRODUCT_RELEASE', 'Product releases a dated answer can promise', 'PLA', 'PRODUCT_LINE', 'PRODUCT_LINE', {q(LINE)}, {q(BY)});")
    for i, (rel, date) in enumerate(RELEASES):
        out.append("INSERT INTO DS_CFG_LIST_VALUE (LIST_CODE, VALUE_CODE, LABEL, SORT_ORDER, SCOPE_TYPE, SCOPE_VALUE, CREATED_BY) "
                   f"VALUES ('PRODUCT_RELEASE', {q(rel)}, {q(date)}, {i}, 'PRODUCT_LINE', {q(LINE)}, {q(BY)});")

    out.append("\n-- the bid")
    out.append(
        "INSERT INTO DS_BID_BID (BID_REF, TITLE, ACCOUNT_NAME, PRODUCT_LINE, REGION_CODE, OPP_TYPE, STAGE_CODE, PRODUCT_RELEASE, "
        "DUE_AT, SCALE_ID, DAY_RATE, DAY_RATE_CCY, TOTAL_LINES, BID_MANAGER_ID, COMMERCIAL_SIGNER_ID, PRODUCT_SIGNER_ID, "
        "FINAL_APPROVER_ID, BU_CODE, SCOPE_VALUE, CREATED_BY) VALUES ("
        f"{q(BID_REF)}, {q(b['rfp'])}, {q(b['bank'])}, {q(LINE)}, {q(REGION)}, 'NEW_LOGO', 'P3', {q(b['release'])}, "
        f"TIMESTAMP '2027-01-15 17:00:00', {sid}, {b['dayRate']}, 'GBP', {b['totalLines']}, {uid('TH')}, "
        f"{uid(b['signoff']['costed']['by'])}, {uid(b['signoff']['dated']['by'])}, {uid('JL')}, {q(BU)}, {q(LINE)}, {q(BY)});")

    out.append("\n-- the deal team")
    team = [("AR", "Functional lead"), ("LW", "Technical lead"), ("DM", "Product reviewer"), ("SC", "Commercial"),
            ("TH", "Bid manager"), ("SO", "Account lead"), ("JL", "Final approver")]
    for ini, tr in team:
        out.append(f"INSERT INTO DS_BID_TEAM (BID_ID, USER_ID, TEAM_ROLE, ADDED_BY) SELECT {bid_id}, {uid(ini)}, {q(tr)}, {q(BY)} FROM DUAL;")

    out.append("\n-- sections; the owner is whoever owns most of the section's loaded lines")
    for i, s in enumerate(b["sections"]):
        owners = [l["owner"] for l in b["lines"] if l["sec"] == s["id"]]
        owner = max(set(owners), key=owners.count) if owners else None
        out.append("INSERT INTO DS_BID_SECTION (BID_ID, SECTION_CODE, SECTION_NAME, OWNER_ID, TOTAL_LINES, SORT_ORDER, BU_CODE, SCOPE_VALUE, CREATED_BY) "
                   f"SELECT {bid_id}, {q(s['id'])}, {q(s['name'])}, {uid(owner)}, {s['lines']}, {i}, {q(BU)}, {q(LINE)}, {q(BY)} FROM DUAL;")

    out.append("\n-- the loaded lines and their open flags")
    status_map = {"drafted": "DRAFTED", "in_edit": "IN_EDIT", "signoff": "SIGNOFF", "returned": "RETURNED",
                  "approved": "APPROVED", "changed": "CHANGED"}
    for i, l in enumerate(b["lines"]):
        st = status_map[l["status"]]
        waiting = l.get("waitingFor") or (l["owner"] if st == "RETURNED" else None)
        approved_text = l.get("prev") if st == "CHANGED" else (l.get("draft") if st == "APPROVED" else None)
        name_found = next((n for n in OTHER_CLIENTS if n in (l.get("draft") or "")), None) if "name" in l["flags"] else None
        cost = l.get("cost") or {}
        pc = l.get("partnerCost") or {}
        pr = l.get("promise") or {}
        cl = l.get("claim") or {}
        src = l.get("src") or {}
        cols = {
            "BID_ID": bid_id,
            "SECTION_ID": f"(SELECT SECTION_ID FROM DS_BID_SECTION WHERE BID_ID = {bid_id} AND SECTION_CODE = {q(l['sec'])})",
            "LINE_REF": q(l["ref"]), "SORT_ORDER": str(i), "PRIORITY": q(l.get("pri")),
            "REQUIREMENT_TEXT": q(l["req"]), "ANSWER_TEXT": q(l.get("draft")),
            "OUR_FIT": q(FIT.get(l.get("fit"))), "BAND": q(l["band"].upper()),
            "ORIGIN": q({"library": "LIBRARY", "ai": "AI", "edited": "PERSON"}.get(l.get("origin"), "NONE")),
            "STATUS": q(st), "OWNER_ID": uid(l["owner"]), "WAITING_FOR_ID": uid(waiting),
            "STATE_SINCE": f"CURRENT_TIMESTAMP - INTERVAL '{int(l.get('since', 0))}' DAY",
            "SOURCE_WHERE": q(src.get("where")), "SOURCE_RELEASE": q(src.get("rel")), "SOURCE_PASSAGE": q(src.get("passage")),
            "APPROVED_TEXT": q(approved_text), "CHANGED_WHY": q(l.get("changedWhy")),
            "NAME_FOUND": q(name_found),
            "COST_DAYS": q(cost.get("days")), "COST_NOTE": q(cost.get("note")),
            "PARTNER_COST": q(pc.get("amount")), "PARTNER_COST_PER": q(pc.get("per")), "PARTNER_COST_NOTE": q(pc.get("note")),
            "PROMISE_RELEASE": q(pr.get("release")), "PROMISE_DATE": q(pr.get("date")),
            "CLAIM_SAYS": q(cl.get("says")), "CLAIM_SOURCE": q(cl.get("source")), "CLAIM_FIX": q(cl.get("fix")),
            "RETURN_NOTE": q(l.get("note")), "RETURN_NOTE_BY": uid(l.get("noteBy")),
            "APPROVED_BY": uid(l.get("approvedBy")), "APPROVED_ON_LABEL": q(l.get("approvedOn")),
            "BU_CODE": q(BU), "SCOPE_VALUE": q(LINE), "CREATED_BY": q(BY),
        }
        out.append(f"INSERT INTO DS_BID_REQUIREMENT_LINE ({', '.join(cols)}) SELECT {', '.join(cols.values())} FROM DUAL;")
        for f in l["flags"]:
            out.append("INSERT INTO DS_BID_LINE_FLAG (LINE_ID, FLAG_CODE, RAISED_BY) "
                       f"SELECT LINE_ID, {q(f.upper())}, {q(BY)} FROM DS_BID_REQUIREMENT_LINE WHERE BID_ID = {bid_id} AND LINE_REF = {q(l['ref'])};")
    return "\n".join(out) + "\n"


def write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")
    print(f"wrote {path.relative_to(STUDIO)} ({text.count(chr(10))} lines)")


def main() -> int:
    masters = load("masters")
    policy = load("screen_policy")
    roles = {p[0] for p in masters.PERSONAS}
    write(OUT / "common" / "V3__seed_access.sql", gen_access(masters.PERSONAS))
    write(OUT / "common" / "V5__seed_policy.sql", gen_policy(policy.SCREENS, policy.FIELDS, roles))
    write(OUT / "demo" / "V100__demo_bid.sql", gen_demo(read_bid()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
