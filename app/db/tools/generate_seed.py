"""Generate the seed migrations from the scope's own data, so nothing is typed in twice.

Written once (kept if they exist with other content; see write()), then on every run the repeatable file:
  common/V104__seed_meetings.sql   meeting permissions, the four meeting lists (scope masters, LOVS) and the
                                   demo security officer
  common/R__screen_policy.sql      screen access and field policy, all screens (scope screen policy). A Flyway
                                   repeatable migration: it replaces both tables whenever the scope's policy changes
  demo/V105__demo_meetings.sql     a bid kick-off and a pricing review on the demo bid, with decisions and actions
  demo/V107__demo_people.sql       a demo person for every staff persona the service did not have yet, with the
                                   grant the persona implies, so every persona in the web app can sign in live
  demo/V163__demo_partner.sql      a demo partner, so the partner portal has someone who can sign in

Applied and frozen (written only with --rewrite-applied, for a database rebuilt from nothing):
  common/V3__seed_access.sql   roles, permissions, sign-off rules, the owner group, demo people and grants
  common/V5__seed_policy.sql   the first screen access and field policy (superseded by R__screen_policy.sql)
  demo/V100__demo_bid.sql      one formal bid with 40 loaded lines (the workbench prototype's data)
Flyway refuses a changed checksum on an applied migration, so these never change on their own.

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
    # Product decision D2: sizing and legal leads are line owners exactly like functional and technical leads.
    # They approve standard lines in their own sections; the sign-off rules send priced, partner, dated,
    # unsourced and downgraded lines to a reviewer whoever the owner is.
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
    # Product decision D3: the product reviewer also owns lines, so holds the functional role too. Under D1 their
    # own lines route to another product reviewer on the bid, else to the final approver.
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
COND = {"owner": "LINE_OWNER", "holder": "SIGNOFF_HOLDER", "own side": "OWN_SIDE", "own": "LINE_OWNER"}  # "own side": the room plan (V150)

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


# Meeting screens (DS-MTG-01..03): each field maps to the attribute names the meetings API serves.
# On DS-MTG-01 and -02 "E owner" means the person who recorded the meeting.
MTG_KEYS = {
    ("DS-MTG-01", "Deal"): ["bidRef"],
    ("DS-MTG-01", "Meeting type"): ["meetingType"],
    ("DS-MTG-01", "Date and attendees"): ["meetingAt", "attendees"],
    ("DS-MTG-01", "Visibility"): ["visibility"],
    ("DS-MTG-01", "Summary and notes"): ["summary"],
    ("DS-MTG-01", "Decisions"): ["decisions"],
    ("DS-MTG-01", "Actions"): ["actions"],
    ("DS-MTG-01", "Price and margin points"): ["pricePoints"],
    # The source lines are the document's own text, so they follow the document's field.
    ("DS-MTG-02", "Document"): ["document", "sourceLines"],
    # Drafted attendees are part of the draft the recorder checks.
    ("DS-MTG-02", "Drafted summary, decisions and actions"): ["summary", "decisions", "actions", "attendees"],
    ("DS-MTG-02", "Unmatched names and dates"): ["unmatched"],
    ("DS-MTG-03", "Action, owner and due date"): ["text", "owner", "dueDate"],
    ("DS-MTG-03", "Status and closing note"): ["status", "closingNote"],
    ("DS-MTG-03", "Source meeting"): ["sourceMeeting", "sourceLine"],
}


def gen_policy(screens, fields, roles: set[str], repeatable: bool = True) -> str:
    if repeatable:
        out = ["-- Deal Studio screen policy: who reaches which screen, and what each field is for them.",
               "-- GENERATED by app/db/tools/generate_seed.py from scope/data/screen_policy.py. Do not edit by hand.",
               "-- A Flyway repeatable migration: it runs after the versioned ones and again whenever this file changes,",
               "-- replacing both tables, so the database always holds exactly the scope's current policy.", "",
               "DELETE FROM DS_CFG_FIELD_POLICY;", "DELETE FROM DS_CFG_SCREEN_ACCESS;", ""]
    else:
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
        elif screen.startswith("DS-MTG-"):
            resource, keys = camel(section), MTG_KEYS[(screen, label)]
        else:
            resource, keys = camel(section), [camel(label)]
        for role, mode in per.items():
            assert role in roles, f"{screen}/{label}: persona {role} is not a role"
            assert (screen, role) in access, f"{screen}/{label}: {role} has a field but no access to the screen"
            parts = mode.split()
            level, cond = LEVEL[parts[0]], COND[" ".join(parts[1:])] if len(parts) > 1 else "NONE"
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


# ===================================================================== meetings
MEETING_PERMISSIONS = [
    ("MEETING_READ", "engagement", "Read a deal's internal meetings, minutes, decisions and actions"),
    ("MEETING_RECORD", "engagement", "Record a meeting, upload minutes and confirm them"),
    ("ACTION_WORK", "engagement", "Work and close actions from confirmed minutes"),
]


def meeting_role_permissions(screens) -> dict[str, list[str]]:
    """Derived from the screen policy, so a role holds a permission exactly when it has the screen."""
    per = {sid: p for _si, sid, p in screens}
    out: dict[str, list[str]] = {}
    readers = set(per["DS-MTG-01"]) | set(per["DS-MTG-03"]) | set(per["DS-MTG-04"])
    for r in sorted(readers):
        out.setdefault(r, []).append("MEETING_READ")
    for r in sorted(per["DS-MTG-02"]):
        out.setdefault(r, []).append("MEETING_RECORD")
    for r, (mode, _p) in sorted(per["DS-MTG-03"].items()):
        if mode == "Work":
            out.setdefault(r, []).append("ACTION_WORK")
    return out


MEETING_LISTS = {   # list name in the masters -> list code
    "Internal meeting types": "MEETING_TYPE",
    "Minutes source": "MINUTES_SOURCE",
    "Action status": "ACTION_STATUS",
    "Meeting visibility": "MEETING_VISIBILITY",
}
LIST_SCOPE = {"Business unit": ("BU", "N"), "Global (fixed)": ("GLOBAL", "Y"), "Global": ("GLOBAL", "N")}


def code_of(label: str) -> str:
    return re.sub(r"[^A-Z0-9]+", "_", label.upper()).strip("_")


def meeting_lists(masters) -> list[tuple[str, str, str, str, list[str]]]:
    """(code, name, owner role, usual scope, values) for the four meeting lists, read from the masters' LOVS."""
    personas = {p[1]: p[0] for p in masters.PERSONAS}
    out = []
    for row in masters.LOVS:
        name, values, owner, scope = row[0], row[1], row[2], row[3]
        if name not in MEETING_LISTS:
            continue
        role = personas.get(owner) or next((c for n, c in personas.items() if n.startswith(owner)), None)
        assert role, f"list {name}: owner {owner} is not a persona"
        out.append((MEETING_LISTS[name], name, role, scope, [v.strip() for v in values.split(",")]))
    assert len(out) == len(MEETING_LISTS), "a meeting list is missing from the masters"
    return out


# The security officer holds configuration approval: D1's setting changes only with their approval.
SECURITY_OFFICER = ("riya.shah", "Riya Shah", "Security officer", "RS", [("SEC", "GLOBAL", {})])


def gen_meeting_seed(masters, screens) -> str:
    out = ["-- Deal Studio V104: meeting permissions, the meeting lists and the demo security officer.",
           "-- GENERATED by app/db/tools/generate_seed.py from scope/data/masters.py and screen_policy.py. Do not edit by hand.", ""]
    for code, module, desc in MEETING_PERMISSIONS:
        out.append(f"INSERT INTO DS_IAM_PERMISSION (PERMISSION_CODE, MODULE, DESCRIPTION) VALUES ({q(code)}, {q(module)}, {q(desc)});")
    out.append("\n-- a role holds a meeting permission exactly when the screen policy gives it the screen")
    for role, perms in meeting_role_permissions(screens).items():
        for p in perms:
            out.append(f"INSERT INTO DS_IAM_ROLE_PERMISSION (ROLE_CODE, PERMISSION_CODE) VALUES ({q(role)}, {q(p)});")
    out.append("\n-- the meeting lists, from the masters (values are global defaults a business unit may override)")
    for code, name, role, scope, values in meeting_lists(masters):
        usual, fixed = LIST_SCOPE[scope]
        out.append("INSERT INTO DS_CFG_LIST (LIST_CODE, LIST_NAME, OWNER_ROLE, USUAL_SCOPE, FIXED, CREATED_BY) "
                   f"VALUES ({q(code)}, {q(name)}, {q(role)}, {q(usual)}, {q(fixed)}, {q(BY)});")
        for i, v in enumerate(values):
            out.append("INSERT INTO DS_CFG_LIST_VALUE (LIST_CODE, VALUE_CODE, LABEL, SORT_ORDER, CREATED_BY) "
                       f"VALUES ({q(code)}, {q(code_of(v))}, {q(v)}, {i}, {q(BY)});")
    login, name, title, _ini, grants = SECURITY_OFFICER
    out.append("\n-- the demo security officer (SOURCE = 'DEMO')")
    out.append("INSERT INTO DS_IAM_USER (LOGIN, DISPLAY_NAME, JOB_TITLE, SOURCE, CREATED_BY) "
               f"VALUES ({q(login)}, {q(name)}, {q(title)}, 'DEMO', {q(BY)});")
    for role, stype, _a in grants:
        out.append("INSERT INTO DS_IAM_ROLE_GRANT (USER_ID, ROLE_CODE, SCOPE_TYPE, GRANTED_BY, CREATED_BY) "
                   f"SELECT USER_ID, {q(role)}, {q(stype)}, {q(BY)}, {q(BY)} FROM DS_IAM_USER WHERE LOGIN = {q(login)};")
    return "\n".join(out) + "\n"


# Demo meetings on the demo bid. Times are fixed so the overdue job has something to find (one action is past due).
DEMO_MEETINGS = [
    {"title": "Bid kick-off", "type": "BID_KICK_OFF", "at": "2026-11-20 10:00:00", "visibility": "DEAL_TEAM",
     "by": "tom.hale", "attendees": ["tom.hale", "sam.okafor", "asha.rao", "li.wei", "daniel.mensah", "sofia.costa"],
     "summary": "We agreed the bid plan, owners per section and the review dates. The bank wants the response in its own tracker.",
     "decisions": [("We answer in the bank's five-point scale and map our fit to it.", "tom.hale", "The bank scores only its own scale.", 4),
                   # V161 (9 Dec 2026): the plan and this decision name the same owners (was "Section C goes to Daniel").
                   ("Sections A to D go to Asha, E and F to Li Wei, sizing to Kenji and the legal terms to Clara.", "tom.hale",
                    "Each lead owns the sections in their own field.", 6)],
     "actions": [("Load the bank's tracker and assign every section.", "tom.hale", "2026-11-24", "DONE", "Loaded and assigned on 23 Nov.", 9),
                 ("Draft the integration answers in section E.", "li.wei", "2026-12-18", "IN_PROGRESS", None, 10),
                 ("Confirm which releases we can promise for roadmap lines.", "daniel.mensah", "2026-12-01", "OPEN", None, 11)]},
    {"title": "Pricing review", "type": "PRICING_REVIEW", "at": "2026-12-03 15:00:00", "visibility": "COMMERCIAL_IN_CONFIDENCE",
     "by": "sofia.costa", "attendees": ["sofia.costa", "sam.okafor", "tom.hale"],
     "summary": "We reviewed the day rate and the discount position against the bank's budget signal.",
     "price": "Day rate held at the list rate. Discount ceiling 12 percent without BU head approval.",
     "decisions": [("Hold the day rate at the list rate.", "sofia.costa", "The bank's budget covers it and a cut now sets the floor.", 3)],
     "actions": [("Ask the BU head for approval if the bank asks for more than 12 percent.", "sofia.costa", "2026-12-20", "OPEN", None, 5)]},
    # V161: a meeting held but with no minutes yet, so the minutes reader has something to read in the demo.
    {"title": "Solution review", "type": "SOLUTION_REVIEW", "at": "2027-01-08 14:00:00", "visibility": "DEAL_TEAM",
     "by": "asha.rao", "attendees": ["asha.rao", "li.wei", "kenji.sato", "daniel.mensah"], "status": "RECORDED",
     "summary": None, "decisions": [], "actions": []},
]


def gen_demo_meetings() -> str:
    def uid(login):
        return f"(SELECT USER_ID FROM DS_IAM_USER WHERE LOGIN = {q(login)})"

    bid_id = f"(SELECT BID_ID FROM DS_BID_BID WHERE BID_REF = {q(BID_REF)})"
    out = ["-- Deal Studio V105 (demo data): two confirmed internal meetings on the demo bid.",
           "-- GENERATED by app/db/tools/generate_seed.py. Do not edit by hand. Loaded only with the demo location.", ""]
    for m in DEMO_MEETINGS:
        if m.get("status") == "RECORDED":
            continue  # added by V161, not V105
        mid = (f"(SELECT MEETING_ID FROM DS_MTG_MEETING WHERE BID_ID = {bid_id} AND TITLE = {q(m['title'])} "
               f"AND MEETING_AT = TIMESTAMP {q(m['at'])})")
        out.append(f"\n-- {m['title']}")
        out.append("INSERT INTO DS_MTG_MEETING (BID_ID, MEETING_TYPE, TITLE, MEETING_AT, VISIBILITY, SUMMARY_TEXT, PRICE_POINTS, "
                   "STATUS, CONFIRMED_VERSION, RECORDED_BY_ID, BU_CODE, SCOPE_VALUE, CREATED_BY) "
                   f"SELECT {bid_id}, {q(m['type'])}, {q(m['title'])}, TIMESTAMP {q(m['at'])}, {q(m['visibility'])}, "
                   f"{q(m['summary'])}, {q(m.get('price'))}, 'CONFIRMED', 1, {uid(m['by'])}, {q(BU)}, {q(LINE)}, {q(BY)} FROM DUAL;")
        for a in m["attendees"]:
            out.append(f"INSERT INTO DS_MTG_ATTENDEE (MEETING_ID, USER_ID, ADDED_BY) SELECT {mid}, {uid(a)}, {q(BY)} FROM DUAL;")
        draft = {"summary": m["summary"], "decisions": [], "actions": [], "unmatched": []}
        out.append("INSERT INTO DS_MTG_MINUTES (MEETING_ID, SOURCE_CODE, DRAFT_JSON, READER_CODE, STATUS, CONFIRMED_VERSION, "
                   "CONFIRMED_BY_ID, CONFIRMED_AT, CREATED_BY) "
                   f"SELECT {mid}, 'TYPED', {q(json.dumps(draft))}, 'TYPED', 'CONFIRMED', 1, {uid(m['by'])}, "
                   f"TIMESTAMP {q(m['at'])}, {q(BY)} FROM DUAL;")
        minutes = f"(SELECT MAX(MINUTES_ID) FROM DS_MTG_MINUTES WHERE MEETING_ID = {mid})"
        for text, by, why, line in m["decisions"]:
            out.append("INSERT INTO DS_MTG_DECISION (MEETING_ID, MINUTES_ID, BID_ID, DECISION_TEXT, DECIDED_BY_ID, REASON_TEXT, "
                       "SOURCE_LINE, BU_CODE, CREATED_BY) "
                       f"SELECT {mid}, {minutes}, {bid_id}, {q(text)}, {uid(by)}, {q(why)}, {line}, {q(BU)}, {q(BY)} FROM DUAL;")
        for text, owner, due, status, note, line in m["actions"]:
            closed = status in ("DONE", "DROPPED")
            out.append("INSERT INTO DS_MTG_ACTION (MEETING_ID, MINUTES_ID, BID_ID, ACTION_TEXT, OWNER_ID, DUE_DATE, STATUS, "
                       "CLOSING_NOTE, CLOSED_BY_ID, CLOSED_AT, SOURCE_LINE, BU_CODE, CREATED_BY) "
                       f"SELECT {mid}, {minutes}, {bid_id}, {q(text)}, {uid(owner)}, DATE {q(due)}, {q(status)}, {q(note)}, "
                       f"{uid(owner) if closed else 'NULL'}, {('TIMESTAMP ' + q(due + ' 12:00:00')) if closed else 'NULL'}, "
                       f"{line}, {q(BU)}, {q(BY)} FROM DUAL;")
    return "\n".join(out) + "\n"


# ===================================================================== demo people for every persona
# The web app's demo directory (app/ui, studio core/auth/demo-directory.ts, 8 Dec 2026) names one person per staff
# persona. Ten of them, and the security officer, already exist above. These are the other twelve, with the names the
# directory gives them, so one person is one person on both sides. Job titles come from the masters' persona names.
# The security officer stays Riya Shah (V104); the web app's directory changes its SEC name to match.
MORE_DEMO_NAMES = {
    "SIZ": "Kenji Sato", "LEG": "Clara Novak", "PLA": "Omar Haddad", "CED": "Grace Lindqvist", "PLP": "Samuel Osei",
    "CMO": "Nadia Rahman", "SBO": "Lucas Moreau", "RGO": "Aisha Bello", "SOP": "Ben Carter", "OPS": "Ivan Kowalski",
    "ENB": "Lena Varga", "MKT": "Paolo Ricci",
}
ME_REGION = ("ME", "Middle East")   # the masters' regions: UK and EU, Middle East, India, APAC

# The grant a persona implies, from its group in the masters, on the scope ladder (configuration scopes: global,
# business unit, product line, region). A bid belongs to a product line within a business unit, so the people who own
# its lines (sizing, as functional and technical leads do, decision D2) hold their role at the product line; legal,
# like commercial, works across the business unit. The product line owner group holds its roles at the line, the
# regional owner at the line within a region, and platform owners globally.
def implied_grant(code: str, group: str) -> tuple[str, str, dict]:
    if group == "Pursuit":
        return (code, "BU", {}) if code in ("COM", "LEG", "FAP") else (code, "PRODUCT_LINE", {})
    if group == "Product line owner group":
        if code == "RGO":
            return (code, "REGION", {"PRODUCT_LINE": LINE, "REGION_CODE": ME_REGION[0]})
        return (code, "PRODUCT_LINE", {})
    if group == "Leadership":
        return (code, "BU", {})
    if group == "Platform owners":
        return (code, "GLOBAL", {})
    raise AssertionError(f"persona {code} in group {group} has no implied grant")


def login_of(name: str) -> str:
    """The demo directory's username rule: lower case, letters and spaces only, spaces as dots."""
    return re.sub(r" +", ".", re.sub(r"[^a-z ]", "", name.lower()))


def gen_more_people(masters) -> str:
    personas = {p[0]: p for p in masters.PERSONAS}
    known = {g[0] for *_x, grants in DEMO_PEOPLE for g in grants} | {SECURITY_OFFICER[4][0][0]}
    staff = [p[0] for p in masters.PERSONAS if p[2] == "Studio"]
    missing = [c for c in staff if c not in known]
    assert sorted(missing) == sorted(MORE_DEMO_NAMES), f"staff personas without a demo person: {missing}"
    out = ["-- Deal Studio V107 (demo data): a demo person for every staff persona the service did not have yet.",
           "-- GENERATED by app/db/tools/generate_seed.py from scope/data/masters.py (personas, groups and names of roles)",
           "-- and the web app's demo directory (people's names). Do not edit by hand. SOURCE = 'DEMO': they sign in only",
           "-- through the demo sign-in. None is on the demo bid's team; the bid manager adds people to a deal.", ""]
    out.append("-- the Middle East region, where the demo regional owner works")
    out.append(f"INSERT INTO DS_CFG_SCOPE (SCOPE_TYPE, SCOPE_CODE, SCOPE_NAME, PARENT_ID, BU_CODE, CREATED_BY) "
               f"SELECT 'REGION', {q(ME_REGION[0])}, {q(ME_REGION[1])}, SCOPE_ID, {q(BU)}, {q(BY)} FROM DS_CFG_SCOPE "
               f"WHERE SCOPE_TYPE = 'BU' AND SCOPE_CODE = {q(BU)};")
    for code in staff:
        if code not in MORE_DEMO_NAMES:
            continue
        name = MORE_DEMO_NAMES[code]
        login = login_of(name)
        title = personas[code][1]
        role, stype, attrs = implied_grant(code, personas[code][3])
        bu = None if stype == "GLOBAL" else BU
        pl = attrs.get("PRODUCT_LINE", LINE if stype == "PRODUCT_LINE" else None)
        rg = attrs.get("REGION_CODE")
        svalue = {"GLOBAL": None, "BU": BU, "PRODUCT_LINE": pl, "REGION": rg}[stype]
        out.append(f"\n-- {title}")
        out.append("INSERT INTO DS_IAM_USER (LOGIN, DISPLAY_NAME, JOB_TITLE, REGION_CODE, SOURCE, BU_CODE, CREATED_BY) "
                   f"VALUES ({q(login)}, {q(name)}, {q(title)}, {q(rg)}, 'DEMO', {q(BU)}, {q(BY)});")
        out.append(
            "INSERT INTO DS_IAM_ROLE_GRANT (USER_ID, ROLE_CODE, SCOPE_TYPE, SCOPE_VALUE, BU_CODE, PRODUCT_LINE, REGION_CODE, GRANTED_BY, CREATED_BY) "
            f"SELECT USER_ID, {q(role)}, {q(stype)}, {q(svalue)}, {q(bu)}, {q(pl)}, {q(rg)}, {q(BY)}, {q(BY)} "
            f"FROM DS_IAM_USER WHERE LOGIN = {q(login)};")
    return "\n".join(out) + "\n"


# ===================================================================== the demo partner (9 Dec 2026)
# The partner portal (DS-PTR-01, console C10) is worked by a partner or systems integrator, and nobody could sign in to
# it. One demo partner, granted the partner role across the business unit. The web app's demo directory names the same
# person (studio core/auth/demo-directory.ts, PAR). A new versioned file: V107 is applied and never changes.
PARTNER_PEOPLE = {"PAR": "Maya Fischer"}


def gen_partner_people(masters) -> str:
    personas = {p[0]: p for p in masters.PERSONAS}
    out = ["-- Deal Studio V163 (demo data): a demo partner, so the partner portal has someone who can sign in.",
           "-- GENERATED by app/db/tools/generate_seed.py (PARTNER_PEOPLE) from scope/data/masters.py. Do not edit by hand.",
           "-- SOURCE = 'DEMO': signs in only through the demo sign-in."]
    for code, name in PARTNER_PEOPLE.items():
        assert personas[code][2] == "Partner", f"{code} is not a partner persona"
        login = login_of(name)
        title = personas[code][1]
        out.append(f"\n-- {title}")
        out.append("INSERT INTO DS_IAM_USER (LOGIN, DISPLAY_NAME, JOB_TITLE, REGION_CODE, SOURCE, BU_CODE, CREATED_BY) "
                   f"VALUES ({q(login)}, {q(name)}, {q(title)}, NULL, 'DEMO', {q(BU)}, {q(BY)});")
        out.append(
            "INSERT INTO DS_IAM_ROLE_GRANT (USER_ID, ROLE_CODE, SCOPE_TYPE, SCOPE_VALUE, BU_CODE, PRODUCT_LINE, REGION_CODE, GRANTED_BY, CREATED_BY) "
            f"SELECT USER_ID, {q(code)}, 'BU', {q(BU)}, {q(BU)}, NULL, NULL, {q(BY)}, {q(BY)} "
            f"FROM DS_IAM_USER WHERE LOGIN = {q(login)};")
    return "\n".join(out) + "\n"


HELD: list[str] = []


def write(path: Path, text: str, force: bool = False) -> None:
    """Writes a migration. A versioned file (V...) is written once: if it exists with other content it is kept and
    reported, because Flyway refuses a changed checksum on an applied migration. Put the change in a new version.
    Repeatable files (R__...) are rewritten on every run; that is what they are for."""
    path.parent.mkdir(parents=True, exist_ok=True)
    versioned = path.name.startswith("V")
    if versioned and path.exists() and not force:
        old = path.read_text(encoding="utf-8")
        if old == text:
            print(f"unchanged {path.relative_to(STUDIO)}")
            return
        HELD.append(str(path.relative_to(STUDIO)))
        print(f"KEPT {path.relative_to(STUDIO)}: the scope changed what it would hold, but a versioned migration "
              "never changes. Add the change as a new version.")
        return
    path.write_text(text, encoding="utf-8", newline="\n")
    print(f"wrote {path.relative_to(STUDIO)} ({text.count(chr(10))} lines)")


def main() -> int:
    masters = load("masters")
    policy = load("screen_policy")
    roles = {p[0] for p in masters.PERSONAS}
    write(OUT / "common" / "V104__seed_meetings.sql", gen_meeting_seed(masters, policy.SCREENS))
    write(OUT / "common" / "R__screen_policy.sql", gen_policy(policy.SCREENS, policy.FIELDS, roles))
    write(OUT / "demo" / "V105__demo_meetings.sql", gen_demo_meetings())
    write(OUT / "demo" / "V107__demo_people.sql", gen_more_people(masters))
    write(OUT / "demo" / "V163__demo_partner.sql", gen_partner_people(masters))
    if "--rewrite-applied" in sys.argv:
        # Only for a database rebuilt from nothing: Flyway refuses an applied migration whose checksum changed.
        write(OUT / "common" / "V3__seed_access.sql", gen_access(masters.PERSONAS), force=True)
        write(OUT / "common" / "V5__seed_policy.sql", gen_policy(policy.SCREENS, policy.FIELDS, roles, repeatable=False), force=True)
        write(OUT / "demo" / "V100__demo_bid.sql", gen_demo(read_bid()), force=True)
    return 1 if HELD else 0


if __name__ == "__main__":
    sys.exit(main())
