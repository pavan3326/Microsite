"""Builds docs/Deal_Studio_Functional.html, the one functional page for Deal Studio.

Audience: sales leadership, BU heads, sellers and the bid team. Rules: docs/PAGE_STANDARD.md.
Everything on the page comes from the project's own sources, read here:
  scope/data/masters.py        personas, journeys, layers, capabilities
  scope/data/scope_items.py    156 items, workstreams, waves, journey mapping
  scope/data/screen_policy.py  screens, who works / reviews / reads them, short menu labels
  Intellect_Deal_Studio_Architecture.html  the concept page: pursuit evidence, stages, room steps, waves
  design/01_strategy.md        the line split of one real response
  app/BUILD_PLAN.md            what we need from others
STATUS below is the coordinator's verified "where we are" (9 Dec 2026). It is the only hand-kept fact list.
Run:  python docs/build_functional.py
"""
import base64
import html
import io
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

from PIL import Image

DOCS = Path(__file__).resolve().parent
ROOT = DOCS.parent
sys.path.insert(0, str(ROOT / "scope" / "data"))
import masters as M  # noqa: E402
import scope_items as S  # noqa: E402
import screen_policy as P  # noqa: E402

OUT = DOCS / "Deal_Studio_Functional.html"
IMG = DOCS / "img" / "functional"
IMG.mkdir(parents=True, exist_ok=True)
VERIFY = ROOT / "app" / "_verify"

# ------------------------------------------------------------------ plain words
SCRUB = [
    (r"\ban MSOCK\b", "a knowledge source"), (r"\bMSOCK\b", "product knowledge"),
    (r"\bfrom MSOCK\b", "from product knowledge"),
    (r"&ndash;|–|—", " to "), (r"\s+\(Track 1\)", ""), (r"\s+\(Track 2\)", ""),
]


def plain(t):
    t = str(t)
    for a, b in SCRUB:
        t = re.sub(a, b, t)
    return re.sub(r"\s{2,}", " ", t).strip()


def sentence(t):
    t = plain(t)
    return t[:1].upper() + t[1:]


# ------------------------------------------------------------------ the concept page (carried forward)
CP = (ROOT / "Intellect_Deal_Studio_Architecture.html").read_text(encoding="utf-8")
JS = CP[CP.find("<script>", 190000):]


def js_array(name):
    m = re.search(r"const " + name + r"=(\[.*?\n\]);", JS, re.S)
    if not m:
        sys.exit(f"Concept page: {name} not found")
    return json.loads(m.group(1))


STAGES = js_array("STAGES")
MOMENTS = js_array("MOMENTS")
PIPE = js_array("PIPE")
WAVES_CP = js_array("WAVES")
FITMAP = js_array("FITMAP")
L0_SUBS = dict(re.findall(r'band:"([^"]+)",sub:"([^"]+)"', JS))

ev_block = re.search(r'<div class="ev card">(.*?)</div>\s*<div class="probs">(.*?)</div>\s*<p class="hint">', CP, re.S)
EVIDENCE = [(plain(b), plain(t)) for b, t in re.findall(r"<div><b>(.*?)</b>(.*?)</div>", ev_block.group(1))]
PROBLEMS = [(plain(b), plain(p)) for b, p in re.findall(r'<div class="card"><b>(.*?)</b><p>(.*?)</p></div>', ev_block.group(2))]
CHANGES = [(plain(a), plain(b), plain(c)) for a, b, c in
           re.findall(r"<tr><th>(.*?)</th><td>(.*?)</td><td>(.*?)</td></tr>",
                      CP[CP.find('<table class="ba">'):CP.find("</table>", CP.find('<table class="ba">'))])]
MEASURES = [(plain(b), plain(p)) for b, p in
            re.findall(r'<div class="card"><b>(.*?)</b><p>(.*?)</p></div>',
                       CP[CP.find('<div class="measures">'):CP.find("</div>\n  <p", CP.find('<div class="measures">'))])]

# one real response, split by fit (design/01_strategy.md)
st = (ROOT / "design" / "01_strategy.md").read_text(encoding="utf-8")
m = re.search(r"One response had ([\d,]+) business lines: ([\d.]+)% standard, ([\d.]+)% modification, ([\d.]+)% customisation, ([\d.]+)% roadmap", st)
SPLIT = {"lines": m.group(1), "parts": [("Standard", float(m.group(2))), ("Modification", float(m.group(3))),
                                        ("Customisation", float(m.group(4))), ("Roadmap", float(m.group(5)))]}
m = re.search(r"In (\d) of (\d) submitted bids, the deal strategy call was (\d) to (\d) days before submission", st)
DEADLINE = {"of": f"{m.group(1)} of {m.group(2)}", "days": f"{m.group(3)} to {m.group(4)}"}

# ------------------------------------------------------------------ masters
PERS = {p[0]: {"id": p[0], "name": plain(p[1]), "side": p[2], "group": p[3], "what": sentence(p[4])} for p in M.PERSONAS}
LAYERS = [{"id": a, "name": plain(b), "desc": plain(c)} for a, b, c in M.LAYERS]


def codes(v):
    return [x.strip() for x in v.split(",") if x.strip()]


# screens and who uses them
SCR = []
for sid, code, who in P.SCREENS:
    SCR.append({"sid": sid, "code": code, "label": P.MENU[code],
                "who": {p: [mode, sentence(why)] for p, (mode, why) in who.items()}})
scr_by_sid = defaultdict(list)
for s in SCR:
    scr_by_sid[s["sid"]].append(s["label"])

# journeys -> screens, via the scope items that carry them
uj_screens = defaultdict(list)
for it in S.ITEMS:
    for u in it[9].split():
        for lab in scr_by_sid.get(it[0], []):
            if lab not in uj_screens[u]:
                uj_screens[u].append(lab)

JOURNEYS = []
for u in M.UJ:
    uid, layer, name, who, trig, outcome, steps = u[:7]
    JOURNEYS.append({"l": layer, "n": plain(name), "who": codes(who), "t": sentence(trig), "o": sentence(outcome),
                     "s": [sentence(x) for x in plain(steps).split(";") if x.strip()],
                     "sc": uj_screens.get(uid, [])})
LAYER_COUNT = Counter(j["l"] for j in JOURNEYS)

# scope items by wave and workstream
WAVE_ORDER = [S.W1, S.W2, S.W3, S.W4, S.W5]
WAVE_COUNT = Counter(i[8] for i in S.ITEMS)
WAVE_WS = {w: Counter(i[1] for i in S.ITEMS if i[8] == w).most_common(4) for w in WAVE_ORDER}
WAVES = []
for w, cp in zip(WAVE_ORDER, WAVES_CP):
    WAVES.append({"name": w.split(" ", 1)[1], "n": WAVE_COUNT[w], "ws": WAVE_WS[w], "gives": [plain(x) for x in cp[3][:3]]})

# what we need from others (app/BUILD_PLAN.md), in plain words
bp = (ROOT / "app" / "BUILD_PLAN.md").read_text(encoding="utf-8")
need_tbl = bp[bp.find("## What we need from others"):]
NEEDS = []
REWRITE = {  # only where the plan's text is for engineers
    "A runtime database login limited to our tables": "We work only on our own data",
    "Purple Fabric endpoint and budget": None,
    "A real past RFP response to import (names scrubbed)": "We use a sample 412-line bid",
    "Company identity provider and app registration": "Demo sign-in, swapped later without changing a screen",
    "Hosting account for the pilot": "We run it on our own machines",
}
for row in re.findall(r"^\| (?!Need|---)(.+?) \| (.+?) \| (.+?) \|$", need_tbl, re.M):
    need, frm, until = (plain(x) for x in row)
    if need == "A runtime database login limited to our tables":
        need, until = "Database access limited to our own data", REWRITE[need]
    if need.startswith("Purple Fabric"):
        need, until = "Access to our AI platform, with a budget", "Answers come from the library, with simple rules in place of AI"
    elif need in REWRITE and REWRITE[need]:
        until = REWRITE[need]
    NEEDS.append({"need": need, "from": frm, "until": until})
if not re.search(r"none of it blocks us", bp, re.I):
    sys.exit("BUILD_PLAN.md no longer says the needs do not block us; check before publishing")

# ------------------------------------------------------------------ where we are (coordinator's verified facts, 9 Dec 2026)
STATUS = {
    "built_studio": ["Home", "Set up a bid", "Import the RFP", "Scale", "Workbench", "Bulk accept", "Money check",
                     "Submission", "Meetings", "Upload minutes", "Actions", "Decisions"],
    "built_room": ["Home", "How it works", "Your requirements", "Choose features", "Questions", "Our plan"],
    "now_studio": ["People and access", "Lists", "Product lines", "Owner groups", "Answer library", "Proof",
                   "Promote answers", "Room access"],
    "next_studio": ["New room", "Check and send", "Templates", "Pricing", "Discounts", "Sandbox request",
                    "Sandbox setup", "Sandbox queue", "Sandbox lifetime"],
}
WHERE = [
    ("Working end to end", "ok", [
        "Studio home", "Bid set-up", "RFP import with line split", "Response-scale mapping",
        "Bid workbench, with bulk accept and the money check", "Submission check with final sign-off",
        "Lock and export in the bank's own layout", "Meeting notes", "Minutes upload with drafted actions",
        "My actions", "The decision log",
        "Deal room: home, how it works, requirements and fit, choose features, questions, the shared plan"]),
    ("Being built now", "info", [
        "People and access", "Lists", "Product lines", "Owner groups", "The answer and proof library",
        "Promoting bid answers to the library", "The deal room's live service, with invite links",
        "Fixes from an independent review"]),
    ("Next", "neutral", ["Quick rooms generated from templates", "Pricing and discounts", "The sandbox"]),
]
for lab in STATUS["built_studio"] + STATUS["now_studio"] + STATUS["next_studio"] + STATUS["built_room"]:
    if lab != "Home" and lab not in P.MENU.values():
        sys.exit(f"Status label not a menu label: {lab}")

# ------------------------------------------------------------------ studio areas
AREAS = [
    ("seller", "Seller", "Leads, rooms and the deal, in one place.", ["DS-SEL-", "DS-STU-", "DS-PTR-"]),
    ("bid", "Bid", "Formal RFPs, line by line, to a signed-off submission.", ["DS-BID-"]),
    ("knowledge", "Knowledge", "Each product line's journeys, features, answers and proof.", ["DS-KNW-", "DS-ADM-11"]),
    ("desk", "Deal desk", "Price book, pricing, discounts and contract papers.", ["DS-DSK-"]),
    ("sandbox", "Sandbox", "A working sandbox with the bank's chosen features.", ["DS-SBX-"]),
    ("meetings", "Meetings", "Minutes, decisions and actions kept on the deal.", ["DS-MTG-"]),
    ("lead", "Leadership", "Pipeline, wins and losses, and seller readiness.", ["DS-LDR-", "DS-ENB-"]),
    ("admin", "Admin", "People, lists, approval chains, scales and audit.", ["DS-ADM-"]),
]
area_screens = []
for key, name, what, prefixes in AREAS:
    labs = []
    for s in SCR:
        c = s["code"]
        if any(c == p or (p.endswith("-") and c.startswith(p)) for p in prefixes):
            if key == "admin" and c == "DS-ADM-11":
                continue
            st_ = ("ok" if s["label"] in STATUS["built_studio"] else
                   "info" if s["label"] in STATUS["now_studio"] else
                   "next" if s["label"] in STATUS["next_studio"] else "")
            labs.append([s["label"], st_])
    area_screens.append({"key": key, "name": name, "what": what, "screens": labs})

# ------------------------------------------------------------------ deal room by buyer role
BUYERS = ["PBE", "PSP", "PIT", "PPR"]
room = []
for p in BUYERS:
    scr = [(s["label"], s["who"][p][1]) for s in SCR if s["code"].startswith("DR-") and p in s["who"]]
    room.append({"id": p, "name": sentence(PERS[p]["name"].replace("Prospect ", "")), "what": PERS[p]["what"],
                 "screens": [[lab, "ok" if lab in STATUS["built_room"] else ""] for lab, _ in scr],
                 "jobs": [why for _, why in scr][:2]})

# ------------------------------------------------------------------ persona jobs and who sees what
WHO = []
for pid, p in PERS.items():
    if pid == "SYS":
        continue
    rows = [[s["label"], s["who"][pid][0], s["who"][pid][1], "room" if s["code"].startswith("DR-") else "studio", s["code"]]
            for s in SCR if pid in s["who"]]
    if not rows:
        continue
    order = {"Work": 0, "Review": 1, "Read": 2}
    jobs = [r[2] for r in sorted(rows, key=lambda r: (r[4].startswith("DS-MTG"), order[r[1]]))][:2]
    rows = [r[:4] for r in rows]
    WHO.append({"id": pid, "name": p["name"], "side": p["side"], "group": p["group"], "what": p["what"],
                "jobs": jobs, "screens": rows})

# ------------------------------------------------------------------ key journeys as swimlanes
def lane(pid, label=None):
    return {"id": pid, "name": label or PERS[pid]["name"]}


KEY = [
    {"key": "line", "name": "Set up a product line", "why": "Nothing generates for a line until its owner group has loaded it.",
     "lanes": [lane("ADM", "Platform administrator"), lane("PLA", "Product line admin"), lane("CED", "Content editor"),
               lane("SBO", "Sandbox owner"), lane("PLP", "Product line approver")],
     "steps": [("ADM", "Register the line, its regions and deal types"), ("PLA", "Name the owner group"),
               ("PLA", "Connect the line's product knowledge"), ("CED", "Pick journeys and features for each deal type"),
               ("CED", "Load answers and proof, with client names scrubbed"), ("SBO", "Map features to the sandbox"),
               ("PLA", "Run the readiness check and preview a room"), ("PLP", "Approve and open the line to sellers")]},
    {"key": "quick", "name": "A quick room, from intake to the bank's choice", "why": "Small and mid deals: a branded room the same day, then the bank does the work.",
     "lanes": [lane("SEL", "Seller"), lane("SYS", "Deal Studio"), lane("FAP", "Final approver"), lane("PBE", "Bank's business evaluator")],
     "steps": [("SEL", "Enter the prospect, website, deal type and any RFP"), ("SYS", "Read the website and draft the room, every claim sourced"),
               ("SYS", "Check claims, brand and other clients' names"), ("FAP", "Preview as each buyer and approve"),
               ("SEL", "Publish and send an expiring sign-in"), ("PBE", "Sign in and read what we heard"),
               ("PBE", "Share the RFP and see our fit in their own codes"), ("PBE", "Pick features and watch the scope change"),
               ("SEL", "Request a sandbox with those features")]},
    {"key": "bid", "name": "A formal bid, from RFP import to submission", "why": "Large RFPs: hundreds of lines, a short deadline, nothing leaves unsigned.",
     "lanes": [lane("BID", "Bid manager"), lane("SYS", "Deal Studio"), lane("FNL", "Functional and technical leads"),
               lane("PRV", "Product reviewer and commercial"), lane("FAP", "Final approver")],
     "steps": [("BID", "Set up the bid: sections, owners, sign-off people"), ("BID", "Import the RFP and check the line split"),
               ("FNL", "Map the bank's response scale"), ("SYS", "Match lines to approved answers, leave the rest blank"),
               ("FNL", "Work the lines: fix flags, set fit, accept the confident ones"),
               ("PRV", "Sign off priced, dated and downgraded lines"), ("BID", "Run the submission check and read as the bank"),
               ("FAP", "Final sign-off, and every line locks"), ("BID", "Export in the bank's own layout")]},
    {"key": "minutes", "name": "Minutes to actions", "why": "Decisions sit next to the work they change, and nobody retypes notes.",
     "lanes": [lane("SEL", "Whoever ran the meeting"), lane("SYS", "Deal Studio"), lane("FNL", "Action owners"), lane("BUH", "Deal lead or BU head")],
     "steps": [("SEL", "Upload the minutes or a call transcript"), ("SYS", "Draft the summary, decisions and actions, each tied to its line"),
               ("SYS", "Leave an owner or date blank rather than guess"), ("SEL", "Check against the source and confirm"),
               ("FNL", "See my actions across deals, and close them"), ("BUH", "Overdue actions reach the deal's lead")]},
    {"key": "day0", "name": "Sandbox to Day 0", "why": "The scope the bank accepts is the scope delivery starts from.",
     "lanes": [lane("SEL", "Seller"), lane("OPS", "Platform operations"), lane("SYS", "Deal Studio"), lane("PSP", "Bank's sponsor")],
     "steps": [("SEL", "Raise the sandbox request from the bank's choices"), ("OPS", "Pick up the request"),
               ("SYS", "Create the workspace: features, data and brand"), ("OPS", "Test it and mark it ready"),
               ("PSP", "Accept and sign the proposal"), ("SEL", "Baseline the accepted scope and hand over"),
               ("OPS", "Ship the won sandbox to the bank's cloud as Day 0")]},
]
for k in KEY:
    ids = {l["id"] for l in k["lanes"]}
    for pid, _ in k["steps"]:
        if pid not in ids:
            sys.exit(f"Key journey {k['key']}: step lane {pid} missing")

# ------------------------------------------------------------------ stages P0 to P5 and where each part comes in
STAGE_COLS = [{"p": s[0], "name": s[1], "who": plain(s[3]), "gate": plain(s[4]), "note": plain(s[6])} for s in STAGES]
# (part, first column, last column, what it does there). Columns: 0..5 = P0..P5, 6 = after the win.
TRACKS = [
    ("Deal room", 0, 6, "room", "One private, branded link from first lead to renewal"),
    ("Studio: quick room", 0, 1, "studio", "A discovery or demo room drafted from the website"),
    ("Bid or no bid", 2, 2, "studio", "Strategy call and decision"),
    ("Bid workbench", 3, 3, "studio", "Lines answered in the bank's codes, signed off"),
    ("Pricing and discounts", 3, 4, "studio", "Priced from the bank's choices"),
    ("Sandbox", 3, 4, "studio", "Only the chosen features, in their brand"),
    ("Meetings and actions", 2, 5, "studio", "Minutes, decisions and actions on the deal"),
    ("Day 0", 6, 6, "delivery", "Accepted scope is the baseline"),
]

# ------------------------------------------------------------------ capability map (concept page, 12 in four bands)
CAPS = defaultdict(list)
for cid, band, name in M.L0:
    if cid != "PLT":
        CAPS[band].append(name)
CAPMAP = [{"band": b, "sub": L0_SUBS.get(b, ""), "items": CAPS[b]} for b in ["Know", "Compose", "Decide", "Learn and run"]]

# ------------------------------------------------------------------ screenshots (real built screens)
SHOTS = {
    "s_home": ("review/bid_home.png", None, "Home", "Each person sees the consoles and screens they work in."),
    "s_setup": ("bidsetup/live_new-sections_1440_light.png", 1000, "Set up a bid", "Sections and owners come from the tracker template."),
    "s_wb": ("submission/live_fnl_workbench_1440_light.png", None, "Workbench", "Lines sorted by what they need. The source sits beside the answer."),
    "s_sub": ("submission/live_fap_check_1440_light.png", 1000, "Submission check", "Checks before submission, and final sign-off that locks every line."),
    "s_min": ("meetings2/live_check_1440_light.png", 870, "Minutes check", "What the minutes said beside what we drafted. A person confirms."),
    "r_home": ("room/pbe_home_1440_light.png", None, "Room home", "What we heard, the next step and the bank's Intellect team."),
    "r_fit": ("room/pbe_fit_1440_light.png", 960, "Requirements and fit", "Our answers, scored on the bank's own scale."),
    "r_feat": ("room/pbe_features-picked_1440_light.png", None, "Choose features", "The bank picks features and sees the scope change."),
    "r_plan": ("room/pbe_plan_1440_light.png", None, "Our plan", "The steps both sides agreed, who does each and by when."),
}
IMGS = {}
for key, (rel, crop_h, title, cap) in SHOTS.items():
    src = VERIFY / rel
    if not src.exists():
        sys.exit(f"Screenshot missing: {rel}")
    im = Image.open(src).convert("RGB")
    if crop_h:
        im = im.crop((0, 0, im.width, min(crop_h, im.height)))
    w = 1280
    im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    out = IMG / f"{key}.jpg"
    im.save(out, "JPEG", quality=80, optimize=True)
    IMGS[key] = {"src": "data:image/jpeg;base64," + base64.b64encode(out.read_bytes()).decode(),
                 "title": title, "cap": cap, "w": im.width, "h": im.height}

# ------------------------------------------------------------------ data for the page
DATA = {
    "layers": LAYERS, "layerCount": LAYER_COUNT, "journeys": JOURNEYS,
    "pers": {k: {"name": v["name"], "side": v["side"]} for k, v in PERS.items()},
    "who": WHO, "key": KEY, "areas": area_screens, "room": room,
}

# ------------------------------------------------------------------ HTML helpers
e = html.escape
ICON = {
    "user": '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    "users": '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    "room": '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 4v5"/>',
    "list": '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    "book": '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/>',
    "coins": '<circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18M7 6h1v4"/>',
    "box": '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.3 7 12 12l8.7-5M12 22V12"/>',
    "chat": '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    "chart": '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
    "cog": '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    "shield": '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    "eye": '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    "lock": '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    "check": '<path d="M20 6 9 17l-5-5"/>',
    "file": '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
    "eyeoff": '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19M1 1l22 22"/>',
    "history": '<path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/><path d="M12 7v5l4 2"/>',
    "sun": '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    "moon": '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>',
    "arrow": '<path d="M5 12h14M13 6l6 6-6 6"/>',
    "spark": '<path d="M12 3l1.9 5.8L20 10l-6.1 1.2L12 17l-1.9-5.8L4 10l6.1-1.2z"/>',
    "flag": '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
}


def ic(name, cls="icon"):
    return f'<svg class="{cls}" viewBox="0 0 24 24" aria-hidden="true">{ICON[name]}</svg>'


def shot(key, cls=""):
    s = IMGS[key]
    return (f'<figure class="shot {cls}"><button type="button" class="shot-btn" data-shot="{key}" '
            f'aria-label="Open the {e(s["title"])} screen larger"><span class="chrome"><i></i><i></i><i></i></span>'
            f'<img src="{s["src"]}" width="{s["w"]}" height="{s["h"]}" alt="{e(s["title"])} screen: {e(s["cap"])}" loading="lazy"></button>'
            f'<figcaption><b>{e(s["title"])}</b> {e(s["cap"])}</figcaption></figure>')


def viewer(group, keys):
    thumbs = "".join(
        f'<button type="button" role="tab" class="vt" id="vt-{k}" aria-controls="vp-{group}" aria-selected="{str(i == 0).lower()}" '
        f'tabindex="{0 if i == 0 else -1}" data-view="{group}" data-key="{k}">{e(IMGS[k]["title"])}</button>'
        for i, k in enumerate(keys))
    panes = "".join(f'<div class="vpane" data-pane="{k}"{"" if i == 0 else " hidden"}>{shot(k)}</div>' for i, k in enumerate(keys))
    return (f'<div class="viewer"><div class="vtabs" role="tablist" aria-label="Screens">{thumbs}</div>'
            f'<div id="vp-{group}" role="tabpanel">{panes}</div></div>')


def pill(text, kind):
    return f'<span class="pill pill--{kind}">{e(text)}</span>'


STATUS_PILL = {"ok": ("Working", "ok"), "info": ("Being built", "info"), "next": ("Next", "neutral")}

# ------------------------------------------------------------------ tab 1: Why
ev_tiles = "".join(f'<div class="stat"><b class="num">{e(b)}</b><span>{e(t)}</span></div>' for b, t in EVIDENCE)
prob_cards = "".join(f'<div class="card pcard"><b>{e(b)}</b><p>{e(p)}</p></div>' for b, p in PROBLEMS)
split_total = sum(v for _, v in SPLIT["parts"])
split_bar = "".join(
    f'<i class="sg sg{n}" style="flex:{v} 1 0" title="{e(k)}: {v:g}% of {SPLIT["lines"]} lines"></i>'
    for n, (k, v) in enumerate(SPLIT["parts"]))
split_leg = "".join(f'<span><i class="sw sg{n}"></i>{e(k)} <b class="num">{v:g}%</b></span>' for n, (k, v) in enumerate(SPLIT["parts"]))
changes = "".join(f'<div class="chg"><b>{e(a)}</b><span class="was">{e(b)}</span>{ic("arrow", "icon chg-a")}<span class="now">{e(c)}</span></div>'
                  for a, b, c in CHANGES)
measures = "".join(f'<li><b>{e(a)}</b> {e(b)}</li>' for a, b in MEASURES)


def glance():
    ours = [("Sellers", "user"), ("Bid team", "users"), ("Deal desk", "coins"), ("Product line owners", "book"), ("Leadership", "chart")]
    studio = [("Make a room", "Drafted from the website and our product knowledge"),
              ("Bid workbench", "Every RFP line, in the bank's codes, signed off"),
              ("Pricing", "Priced from what the bank chose"),
              ("Meetings and actions", "Minutes, decisions and actions on the deal"),
              ("Knowledge and answers", "Each product line's approved content")]
    roomp = ["What we heard", "Requirements and fit", "Choose features", "Our plan", "Questions"]
    bank = ["Business evaluator", "Sponsor", "IT and security", "Procurement"]
    col = lambda t, inner, cls: f'<div class="gcol {cls}"><h4>{t}</h4>{inner}</div>'
    a = col("Our people", "".join(f'<div class="gbox">{ic(i)}{e(n)}</div>' for n, i in ours), "g-ours")
    b = col("Deal Studio", "".join(f'<div class="gbox gstu"><b>{e(n)}</b><span>{e(d)}</span></div>' for n, d in studio), "g-stu")
    c = col("The deal room", f'<div class="groom"><div class="groom-h">{ic("room")}<b>One private room per bank</b></div>'
            + "".join(f'<span>{e(x)}</span>' for x in roomp) + '<p>Only approved content gets here.</p></div>', "g-room")
    d = col("The bank", "".join(f'<div class="gbox gbank">{ic("user")}{e(n)}</div>' for n in bank), "g-bank")
    arrow = f'<div class="garrow" aria-hidden="true">{ic("arrow")}</div>'
    foot = (f'<div class="gfoot"><div>{ic("box")}<b>Sandbox</b> with only the chosen features, in the bank\'s brand</div>'
            f'{ic("arrow", "icon gfa")}<div>{ic("flag")}<b>Day 0</b> the accepted scope becomes the delivery baseline</div></div>')
    return f'<div class="glance card" role="img" aria-label="Deal Studio in one picture: our people work in the studio, the studio publishes an approved deal room, the bank\'s buying team works in the room, and the accepted scope becomes Day 0">{a}{arrow}{b}{arrow}{c}{arrow}{d}{foot}</div>'


TAB_WHY = f"""
<div class="hero">
  <p class="eyebrow">Our sales playbook and deal room platform</p>
  <h1>Deal Studio</h1>
  <p class="lede">A seller enters a prospect and we generate a private, branded deal room from our own product knowledge. The bank's choices become the sandbox, the price and, once won, the Day 0 baseline.</p>
</div>
<h2 class="sh">What Deal Studio is, in one picture</h2>
{glance()}
<h2 class="sh">The problem, from our own recent pursuits</h2>
<p class="lead">We read the packs of five recent pursuits, October to December 2026. In {e(DEADLINE["of"])} bids the strategy call came only {e(DEADLINE["days"])} days before submission. Banks are not named.</p>
<div class="stats">{ev_tiles}</div>
<div class="why2">
  <div class="probs">{prob_cards}</div>
  <div class="card splitcard">
    <b>Most lines are standard. A few need real thought.</b>
    <p class="muted">One response of {e(SPLIT["lines"])} lines, by fit.</p>
    <div class="split" role="img" aria-label="{e(', '.join(f'{k} {v:g}%' for k, v in SPLIT['parts']))}">{split_bar}</div>
    <div class="splitleg">{split_leg}</div>
  </div>
</div>
<h2 class="sh">What changes</h2>
<div class="changes">{changes}</div>
<details class="more"><summary>How we will know it works</summary><ul class="measures">{measures}</ul></details>
"""

# ------------------------------------------------------------------ tab 2: How a deal flows
cols = "".join(
    f'<div class="stg"><span class="stg-p">{e(s["p"])}</span><b>{e(s["name"])}</b><span class="stg-w">{e(s["who"])}</span>' + (f'<span class="stg-n">{e(s["note"])}</span>' if s["note"] else "") + '</div>'
    for s in STAGE_COLS) + '<div class="stg stg-after"><span class="stg-p">After</span><b>The win</b><span class="stg-w">Delivery and the client</span></div>'
tracks = "".join(
    f'<div class="trk-l">{e(n)}</div><div class="trk trk-{k}" style="grid-column:{a + 2} / {b + 3}"><span>{e(d)}</span></div>'
    for n, a, b, k, d in TRACKS)
gates = "".join(f'<li><b>{e(s["p"])}</b> {e(s["gate"])}</li>' for s in STAGE_COLS)
note60 = next((s for s in STAGE_COLS if s["note"]), None)
moments = "".join(
    f'<div class="card mom"><b>{e(m[0])}</b><span>{e(m[1])}</span><ol>' + "".join(f"<li>{e(x[0])}</li>" for x in m[3]) + "</ol></div>"
    for m in MOMENTS)

TAB_FLOW = f"""
<h2 class="sh first">One deal, lead to Day 0, on our P0 to P5 stages</h2>
<p class="lead">The bars show where each part of Deal Studio comes in. The same room link follows the bank from first lead to renewal.</p>
<div class="flowwrap"><div class="flow" role="img" aria-label="Stages P0 to P5 and after the win, with the deal room across all stages, the studio quick room at P0 and P1, bid or no bid at P2, the bid workbench at P3, pricing and the sandbox at P3 to P4, meetings from P2 to P5, and Day 0 after the win">
  <div class="trk-l trk-h">Stage</div>{cols}{tracks}
</div></div>
<div class="legend"><span><i class="lg lg-room"></i>What the bank sees</span><span><i class="lg lg-studio"></i>What our people use</span><span><i class="lg lg-delivery"></i>Delivery</span></div>
<details class="more"><summary>What gets a deal through each gate</summary><ul class="gates">{gates}</ul></details>
<h2 class="sh">Four moments the room carries</h2>
<div class="moms">{moments}</div>
"""

# ------------------------------------------------------------------ tab 3: Who uses it
def pcard(w):
    jobs = "".join(f"<li>{e(j)}</li>" for j in w["jobs"])
    return (f'<button type="button" class="card who" data-who="{w["id"]}" aria-label="See screens for {e(w["name"])}">'
            f'<b>{e(w["name"])}</b><ul>{jobs}</ul></button>')


groups = [("Our pursuit team", lambda w: w["group"] in ("Pursuit", "Leadership")),
          ("The bank's buying team", lambda w: w["group"] == "Buying team")]
cards_html = "".join(
    f'<h3 class="gh">{e(t)}</h3><div class="whos">' + "".join(pcard(w) for w in WHO if f(w)) + "</div>" for t, f in groups)
also = [w for w in WHO if w["group"] not in ("Pursuit", "Leadership", "Buying team")]
also_groups = defaultdict(list)
for w in also:
    also_groups[w["group"]].append(w)
also_html = "".join(f'<div class="also"><b>{e(g)}</b>' + "".join(
    f'<button type="button" class="chip" data-who="{w["id"]}">{e(w["name"])}</button>' for w in ws) + "</div>"
    for g, ws in also_groups.items())
opts = "".join(f'<option value="{w["id"]}">{e(w["name"])}</option>' for w in WHO)

TAB_WHO = f"""
<h2 class="sh first">The people who use it, and what they come to do</h2>
<p class="lead">Pick anyone to see their screens below.</p>
{cards_html}
<h3 class="gh">The people who keep it running</h3>
<div class="alsos">{also_html}</div>
<h2 class="sh" id="wsw">Who sees what</h2>
<div class="wsw card">
  <div class="wsw-h"><label for="who-pick">Person</label><select id="who-pick" class="field">{opts}</select><p id="who-what" class="muted"></p></div>
  <div class="wsw-b" id="who-out" aria-live="polite"></div>
</div>
<p class="note">A screen shows in a person's menu only if they work or review there. Screens they only read open from the deal, bid or room they belong to.</p>
"""

# ------------------------------------------------------------------ tab 4: Journeys
TOP = [("Set up once", ["A"]), ("Keep lines current", ["B"]), ("Run deals", ["C", "D"]),
       ("Close", ["E"]), ("Build environments", ["F"]), ("Hand over", ["G"]), ("Learn", ["H", "I"])]
lname = {l["id"]: l for l in LAYERS}
band = ""
for t, ids in TOP:
    inner = "".join(
        f'<button type="button" class="lay" data-layer="{i}" aria-pressed="false"><b class="num">{LAYER_COUNT[i]}</b>'
        f'<span>{e(lname[i]["name"])}</span></button>' for i in ids)
    band += f'<div class="bandg" style="flex:{len(ids)} 1 0"><span class="bandt">{e(t)}</span><div class="bandc">{inner}</div></div>'
keytabs = "".join(
    f'<button type="button" role="tab" class="vt" id="kt-{k["key"]}" aria-controls="key-out" aria-selected="{str(i == 0).lower()}" tabindex="{0 if i == 0 else -1}" data-key="{k["key"]}">{e(k["name"])}</button>'
    for i, k in enumerate(KEY))
popts = "".join(f'<option value="{p}">{e(PERS[p]["name"])}</option>'
                for p in PERS if any(p in j["who"] for j in JOURNEYS))

TAB_JRN = f"""
<h2 class="sh first">Every journey, end to end</h2>
<p class="lead">{len(JOURNEYS)} journeys in nine layers. Set up once, keep each product line current, then run deals on the quick-room or formal-bid track. Pick a layer to see its journeys.</p>
<div class="band" role="group" aria-label="Journey layers">{band}</div>
<h2 class="sh">Five key journeys, step by step</h2>
<div class="vtabs" role="tablist" aria-label="Key journeys">{keytabs}</div>
<div id="key-out" role="tabpanel" class="keyout"></div>
<h2 class="sh" id="jlist">Browse the journeys</h2>
<div class="filters">
  <div class="chips" id="lay-chips" role="group" aria-label="Layer"></div>
  <label class="sr" for="jp">Person</label><select id="jp" class="field fsel"><option value="">Anyone</option>{popts}</select>
  <span class="count" id="jcount" aria-live="polite"></span>
</div>
<div class="jl" id="jl"></div>
"""

# ------------------------------------------------------------------ tab 5: The studio
area_ic = {"seller": "user", "bid": "list", "knowledge": "book", "desk": "coins", "sandbox": "box",
           "meetings": "chat", "lead": "chart", "admin": "cog"}
acards = ""
for a in area_screens:
    chips = "".join(f'<span class="sc{" sc-" + s if s else ""}">{e(l)}</span>' for l, s in a["screens"])
    acards += f'<div class="card area"><div class="ah">{ic(area_ic[a["key"]])}<b>{e(a["name"])}</b><span class="ac num">{len(a["screens"])}</span></div><p>{e(a["what"])}</p><div class="scs">{chips}</div></div>'
capmap = "".join(f'<div class="capb"><b>{e(c["band"])}</b><span>{e(c["sub"])}</span><ul>' + "".join(f"<li>{e(x)}</li>" for x in c["items"]) + "</ul></div>" for c in CAPMAP)
n_studio = sum(len(a["screens"]) for a in area_screens)

TAB_STUDIO = f"""
<h2 class="sh first">The studio: where our people work</h2>
<p class="lead">{n_studio} screens in eight areas. Each person's menu shows only the screens they work or review in.</p>
<div class="legend"><span><span class="sc sc-ok">Working</span> built and working end to end</span><span><span class="sc sc-info">Being built</span> in build now</span><span><span class="sc sc-next">Next</span> next in line</span><span><span class="sc">Later</span> later waves</span></div>
<div class="areas">{acards}</div>
<h2 class="sh">The product in hand</h2>
{viewer("studio", ["s_wb", "s_sub", "s_min", "s_setup", "s_home"])}
<details class="more"><summary>The twelve capabilities behind the screens</summary><div class="capmap">{capmap}</div></details>
"""

# ------------------------------------------------------------------ tab 6: The deal room
rcards = ""
for r in room:
    chips = "".join(f'<span class="sc{" sc-ok" if s else ""}">{e(l)}</span>' for l, s in r["screens"])
    jobs = "".join(f"<li>{e(j)}</li>" for j in r["jobs"])
    rcards += f'<div class="card rrole"><div class="ah">{ic("user")}<b>{e(r["name"])}</b></div><ul>{jobs}</ul><div class="scs">{chips}</div></div>'
pipe = "".join(
    f'<li class="pp{" pp-" + k if k else ""}"><span class="ppn num">{i + 1}</span><b>{e(n)}</b><span>{e(plain(d))}</span></li>'
    for i, (n, d, k) in enumerate(PIPE))
fit = "".join(f'<tr><th>{e(r[0])}</th><td>{e(" / ".join(r[1:4]))}</td><td>{e(r[4])}</td></tr>' for r in FITMAP)

TAB_ROOM = f"""
<h2 class="sh first">The deal room: what the bank sees</h2>
<p class="lead">One private, branded room per bank. Each buyer lands on what their role cares about, and never sees our internal notes, costs or other clients.</p>
<div class="rroles">{rcards}</div>
<div class="legend"><span><span class="sc sc-ok">Working</span> built and working end to end</span><span><span class="sc">Later</span> coming in later waves</span></div>
<h2 class="sh">The room in hand</h2>
{viewer("room", ["r_home", "r_fit", "r_feat", "r_plan"])}
<h2 class="sh">How a room is made, in eight steps</h2>
<ol class="pipe">{pipe}</ol>
<div class="legend"><span><i class="lg lg-ai"></i>The studio does the work</span><span><i class="lg lg-gate"></i>A check or a named approver</span></div>
<details class="more"><summary>Our fit, in each bank's own codes</summary><div class="tblw"><table class="fit"><thead><tr><th>Our fit</th><th>Codes we have met</th><th>What it means commercially</th></tr></thead><tbody>{fit}</tbody></table></div></details>
"""

# ------------------------------------------------------------------ tab 7: What keeps it safe
RULES = [
    ("users", "Four eyes on every line", "Nobody signs off a line they own or wrote. It goes to another reviewer, or the final approver."),
    ("check", "Only approved answers reach a bank", "Nothing is published without a named approver. Bulk accept never touches priced or dated lines."),
    ("eyeoff", "Other clients' names held back", "Every answer and room is checked for another client's name, an old product name or an internal term."),
    ("chat", "Minutes stay internal", "Minutes, decisions and actions live on the deal. They never appear in a deal room."),
    ("coins", "Pricing in confidence", "Pricing reviews default to attendees, commercial and the BU head only."),
    ("eye", "Each person sees only their fields", "The server sends a person only the fields their role may see. A hidden field never leaves."),
    ("history", "Every change audited", "Who changed what, when, and what it was before. A change to money or dates on an approved line sends it back for sign-off."),
    ("flag", "Flagged, not guessed", "A line with no source stays blank and goes to a person. The AI never fills it in."),
]
rules = "".join(f'<div class="card rule">{ic(i, "icon ri")}<b>{e(t)}</b><p>{e(d)}</p></div>' for i, t, d in RULES)
TAB_SAFE = f"""
<h2 class="sh first">What keeps it safe</h2>
<p class="lead">We work the way a well-run bid desk already works. Each rule is a setting with a safe default, so the business can change it without a release.</p>
<div class="rules">{rules}</div>
<div class="card lanes2">
  <div><b>{ic("lock")} Stays with us</b><p>Our fit before sign-off, costs and margin, owners and notes, minutes, other clients.</p></div>
  <div><b>{ic("room")} Reaches the bank</b><p>Approved answers in their codes, the features they chose, the agreed plan, the proposal.</p></div>
</div>
"""

# ------------------------------------------------------------------ tab 8: Plan
wcards = ""
for i, w in enumerate(WAVES):
    ws = "".join(f'<li><span>{e(n)}</span><b class="num">{c}</b></li>' for n, c in w["ws"])
    gives = "".join(f"<li>{e(g)}</li>" for g in w["gives"])
    wcards += (f'<div class="card wave"><span class="wn">Wave {i + 1}</span><b class="wt">{e(w["name"])}</b>'
               f'<div class="wc"><b class="num">{w["n"]}</b><span>items</span></div><ul class="wg">{gives}</ul>'
               f'<details><summary>By workstream</summary><ul class="wws">{ws}</ul></details></div>')
where = "".join(
    f'<div class="card wh wh-{k}"><div class="whh">{pill(t, k)}</div><ul>' + "".join(f"<li>{e(x)}</li>" for x in items) + "</ul></div>"
    for t, k, items in WHERE)
needs = "".join(f'<tr><th>{e(n["need"])}</th><td>{e(n["from"])}</td><td>{e(n["until"])}</td></tr>' for n in NEEDS)

TAB_PLAN = f"""
<h2 class="sh first">Where we are today</h2>
<div class="where">{where}</div>
<h2 class="sh">Five waves, {len(S.ITEMS)} items</h2>
<div class="waves">{wcards}</div>
<h2 class="sh">What we need from others</h2>
<p class="lead"><b>None of it blocks us.</b> Each need has a working fallback until it arrives, and the swap changes settings, not screens.</p>
<div class="tblw card"><table class="needs"><thead><tr><th>What we need</th><th>From</th><th>Until then</th></tr></thead><tbody>{needs}</tbody></table></div>
"""

TABS = [("why", "Why", TAB_WHY), ("flow", "How a deal flows", TAB_FLOW), ("who", "Who uses it", TAB_WHO),
        ("journeys", "Journeys", TAB_JRN), ("studio", "The studio", TAB_STUDIO), ("room", "The deal room", TAB_ROOM),
        ("safe", "What keeps it safe", TAB_SAFE), ("plan", "Plan", TAB_PLAN)]

# ------------------------------------------------------------------ CSS
sym = (ROOT / "design" / "options_workbench" / "shared" / "symphony.css").read_text(encoding="utf-8")
sym = re.sub(r"@import url\([^)]*\);", "", sym)  # no network: Lato if installed, else the system stack
sym = sym.replace("--font:'Lato','Segoe UI',system-ui,sans-serif", "--font:'Lato','Segoe UI',system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif")

CSS = r"""
:root{--s1:4px;--s2:8px;--s3:12px;--s4:16px;--s5:24px;--s6:32px;--s7:48px;
 --room:#01527D;--room-soft:#E6F2F9;--studio:var(--forest-700);--studio-soft:var(--forest-50);--deliv:var(--aurum-700);--deliv-soft:var(--aurum-50);
 --sg0:var(--forest-700);--sg1:var(--forest-500);--sg2:var(--aurum-500);--sg3:var(--aurum-800)}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--room:#67B8E3;--room-soft:rgba(103,184,227,.12);--studio:var(--forest-400);--studio-soft:rgba(114,168,128,.12);--deliv:var(--aurum-400);--deliv-soft:rgba(223,186,101,.12);--sg0:var(--forest-400);--sg1:var(--forest-600);--sg2:var(--aurum-400);--sg3:var(--aurum-700)}}
:root[data-theme="dark"]{--room:#67B8E3;--room-soft:rgba(103,184,227,.12);--studio:var(--forest-400);--studio-soft:rgba(114,168,128,.12);--deliv:var(--aurum-400);--deliv-soft:rgba(223,186,101,.12);--sg0:var(--forest-400);--sg1:var(--forest-600);--sg2:var(--aurum-400);--sg3:var(--aurum-700)}
body{font-size:14px;line-height:22px}
.skip{position:absolute;left:-999px}.skip:focus{left:12px;top:12px;z-index:99;background:var(--container);padding:8px 12px;border-radius:var(--r)}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.sym-header{gap:12px}
.sym-brand{color:#fff}
.hdr-sp{flex:1}
.theme{display:inline-flex;align-items:center;gap:6px;background:none;border:1px solid rgba(255,255,255,.35);color:#fff;border-radius:var(--r);font:700 13px/1 var(--font);padding:8px 12px;cursor:pointer;min-height:36px}
.theme:hover{background:rgba(255,255,255,.08)}
.tabbar{position:sticky;top:56px;z-index:25;background:var(--bg);border-bottom:1px solid var(--divider)}
.tabbar .tabs{max-width:1240px;margin:0 auto;padding:0 var(--s5);border:0;scrollbar-width:thin}
.tabs [role=tab]{color:var(--subheading);font-weight:700;padding:12px 14px}
.tabs [role=tab]:hover{color:var(--link)}
main{max-width:1240px;margin:0 auto;padding:var(--s5) var(--s5) var(--s7)}
.panel[hidden]{display:none}
.hero{padding:var(--s5) 0 var(--s2)}
.eyebrow{font:700 12px/16px var(--font);letter-spacing:.08em;text-transform:uppercase;color:var(--link);margin:0 0 var(--s2)}
.hero h1{font:900 40px/46px var(--font);margin:0 0 var(--s3)}
.lede{font-size:18px;line-height:28px;color:var(--body-soft);max-width:78ch;margin:0}
.sh{font:700 22px/30px var(--font);margin:var(--s7) 0 var(--s2)}
.sh.first{margin-top:var(--s3)}
.gh{font:700 13px/18px var(--font);letter-spacing:.06em;text-transform:uppercase;color:var(--muted);margin:var(--s5) 0 var(--s3)}
.lead{color:var(--body-soft);margin:0 0 var(--s4);max-width:80ch}
.muted{color:var(--body-soft)}
.note{color:var(--body-soft);font-size:13px;margin:var(--s3) 0 0}
p{margin:0}
ul,ol{margin:0;padding:0}
/* glance */
.glance{display:grid;grid-template-columns:minmax(0,.9fr) 28px minmax(0,1.3fr) 28px minmax(0,1.1fr) 28px minmax(0,.9fr);gap:var(--s2);padding:var(--s5);align-items:stretch}
.gcol{display:flex;flex-direction:column;gap:var(--s2);min-width:0}
.gcol h4{margin:0 0 var(--s1);font:700 12px/16px var(--font);letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.gbox{display:flex;align-items:center;gap:var(--s2);padding:10px 12px;border-radius:var(--r);background:var(--studio-soft);color:var(--heading);font-weight:700;border:1px solid transparent}
.gbox .icon{color:var(--studio)}
.gstu{flex-direction:column;align-items:flex-start;gap:2px;background:var(--container);border:1px solid var(--studio)}
.gstu span{font-weight:400;font-size:13px;line-height:18px;color:var(--body-soft)}
.gbank{background:var(--room-soft)}.gbank .icon{color:var(--room)}
.groom{flex:1;border-radius:12px;border:2px solid var(--room);background:var(--room-soft);padding:var(--s4);display:flex;flex-direction:column;gap:var(--s2)}
.groom-h{display:flex;gap:var(--s2);align-items:center;color:var(--heading)}.groom-h .icon{color:var(--room);width:20px;height:20px}
.groom span{background:var(--container);border-radius:6px;padding:6px 10px;font-weight:700;font-size:13px;color:var(--heading)}
.groom p{margin-top:auto;font-size:13px;color:var(--body-soft)}
.garrow{display:flex;align-items:center;justify-content:center;color:var(--muted)}.garrow .icon{width:22px;height:22px}
.gfoot{grid-column:1/-1;display:flex;align-items:center;gap:var(--s3);margin-top:var(--s3);padding-top:var(--s4);border-top:1px dashed var(--border);flex-wrap:wrap}
.gfoot div{display:flex;align-items:center;gap:var(--s2);padding:10px 14px;border-radius:var(--r);background:var(--deliv-soft);color:var(--heading);flex:1 1 280px}
.gfoot .icon{color:var(--deliv)}.gfoot b{white-space:nowrap}
.gfa{color:var(--muted);width:22px;height:22px}
/* stats */
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--s4)}
.stat{background:var(--container);border:1px solid var(--divider);border-radius:12px;padding:var(--s4) var(--s5);box-shadow:var(--shadow)}
.stat b{display:block;font:900 34px/40px var(--font);color:var(--studio)}
.stat span{color:var(--body-soft)}
.why2{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:var(--s4);margin-top:var(--s4)}
.probs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--s4)}
.pcard{padding:var(--s4)}.pcard b{color:var(--heading);display:block;margin-bottom:var(--s1)}.pcard p{color:var(--body-soft)}
.splitcard{padding:var(--s5);display:flex;flex-direction:column;gap:var(--s3)}.splitcard>b{font-size:16px;color:var(--heading)}
.split{display:flex;gap:2px;height:28px;border-radius:6px;overflow:hidden;margin-top:var(--s2)}
.split i{display:block;min-width:4px}
.sg0{background:var(--sg0)}.sg1{background:var(--sg1)}.sg2{background:var(--sg2)}.sg3{background:var(--sg3)}
.splitleg{display:flex;flex-wrap:wrap;gap:var(--s2) var(--s4);font-size:13px;color:var(--body-soft)}
.splitleg span{display:inline-flex;align-items:center;gap:6px}.splitleg b{color:var(--heading)}
.sw{width:12px;height:12px;border-radius:3px;display:inline-block}
.changes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--s2) var(--s4)}
.chg{display:grid;grid-template-columns:120px minmax(0,1fr) 18px minmax(0,1.2fr);gap:var(--s3);align-items:center;padding:10px 14px;background:var(--container);border:1px solid var(--divider);border-radius:var(--r)}
.chg b{color:var(--heading)}.chg .was{color:var(--muted);font-size:13px;line-height:18px}.chg .now{color:var(--heading);font-size:13px;line-height:18px}
.chg-a{color:var(--studio)}
.measures{display:flex;flex-wrap:wrap;gap:var(--s2);list-style:none;padding:var(--s3) var(--s4)}
.measures li{background:var(--raised);border:1px solid var(--divider);border-radius:var(--r);padding:6px 12px;font-size:13px;color:var(--body-soft)}.measures b{color:var(--heading)}
/* flow */
.flowwrap{overflow-x:auto;padding-bottom:var(--s2)}
.flow{display:grid;grid-template-columns:150px repeat(7,minmax(110px,1fr));gap:var(--s2);min-width:980px;align-items:stretch}
.stg{background:var(--container);border:1px solid var(--divider);box-shadow:inset 0 4px 0 var(--studio);border-radius:var(--r);padding:14px 12px 10px;display:flex;flex-direction:column;gap:2px;min-width:0}
.stg-after{box-shadow:inset 0 4px 0 var(--deliv)}
.stg-p{font:900 18px/22px var(--font);color:var(--studio)}.stg-after .stg-p{color:var(--deliv)}
.stg b{color:var(--heading);line-height:19px}.stg-w{font-size:13px;line-height:17px;color:var(--body-soft)}
.stg-n{margin-top:4px;font-size:12px;line-height:16px;font-weight:700;color:var(--link)}
.trk-l{display:flex;align-items:center;font-weight:700;color:var(--heading);font-size:13px;line-height:18px;grid-column:1}
.trk-h{color:var(--muted);text-transform:uppercase;letter-spacing:.06em;font-size:12px}
.trk{border-radius:var(--r);padding:8px 12px;font-size:13px;line-height:18px;display:flex;align-items:center;min-height:44px}
.trk-room{background:var(--room-soft);border:1.5px solid var(--room);color:var(--heading)}
.trk-studio{background:var(--studio-soft);border:1.5px solid var(--studio);color:var(--heading)}
.trk-delivery{background:var(--deliv-soft);border:1.5px solid var(--deliv);color:var(--heading)}
.legend{display:flex;flex-wrap:wrap;gap:var(--s2) var(--s5);color:var(--body-soft);font-size:13px;margin:var(--s3) 0}
.legend span{display:inline-flex;align-items:center;gap:6px}
.lg{width:14px;height:10px;border-radius:3px;display:inline-block;border:1.5px solid}
.lg-room{background:var(--room-soft);border-color:var(--room)}.lg-studio{background:var(--studio-soft);border-color:var(--studio)}.lg-delivery{background:var(--deliv-soft);border-color:var(--deliv)}
.lg-sys{background:var(--studio-soft);border-color:var(--studio);border-style:dashed}
.lg-ai{background:var(--studio-soft);border-color:var(--studio)}.lg-gate{background:var(--aurum-100);border-color:var(--aurum-700)}
details.more{margin-top:var(--s4);background:var(--container);border:1px solid var(--divider);border-radius:var(--r)}
details.more>summary{cursor:pointer;padding:12px 16px;font-weight:700;color:var(--link);list-style-position:inside}
details.more[open]>summary{border-bottom:1px solid var(--divider)}
.gates{list-style:none;padding:var(--s3) var(--s4);display:grid;gap:6px}.gates b{color:var(--studio);margin-right:6px}
.moms{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--s4)}
.mom{padding:var(--s4)}.mom>b{font-size:16px;color:var(--heading);display:block}.mom>span{color:var(--body-soft);font-size:13px}
.mom ol{margin-top:var(--s3);padding-left:20px;display:grid;gap:4px;font-size:13px;line-height:18px}
/* who */
.whos{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--s3)}
.who{text-align:left;font:inherit;color:inherit;padding:var(--s3) var(--s4);cursor:pointer;display:flex;flex-direction:column;gap:6px;min-width:0}
.who:hover{border-color:var(--btn)}
.who[aria-current=true]{border-color:var(--btn);box-shadow:0 0 0 2px var(--btn)}
.who b{color:var(--heading)}
.who ul{list-style:none;display:grid;gap:4px}.who li{font-size:13px;line-height:18px;color:var(--body-soft);padding-left:12px;position:relative}
.who li::before{content:"";position:absolute;left:0;top:7px;width:5px;height:5px;border-radius:50%;background:var(--studio)}
.alsos{display:grid;gap:var(--s2)}
.also{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.also b{font-size:13px;color:var(--subheading);margin-right:6px;min-width:190px}
.chip{border:1px solid var(--border);background:var(--container);color:var(--body);border-radius:16px;padding:6px 12px;font:700 13px/1.2 var(--font);cursor:pointer;min-height:32px}
.chip:hover{border-color:var(--btn)}
.chip[aria-pressed=true],.chip[aria-current=true]{background:var(--brand);border-color:var(--brand);color:#fff}
:root[data-theme="dark"] .chip[aria-pressed=true],:root[data-theme="dark"] .chip[aria-current=true]{color:#08130C}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .chip[aria-pressed=true],:root:not([data-theme="light"]) .chip[aria-current=true]{color:#08130C}}
.wsw{display:grid;grid-template-columns:minmax(0,300px) minmax(0,1fr);gap:var(--s5);padding:var(--s5)}
.wsw-h{display:flex;flex-direction:column;gap:var(--s2)}.wsw-h label{font-weight:700;color:var(--heading)}
.wsw-b{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--s4);min-width:0}
.mode h4{margin:0 0 var(--s2);font:700 13px/18px var(--font);display:flex;gap:6px;align-items:center;color:var(--heading)}
.mode ul{list-style:none;display:grid;gap:0}
.mode li{padding:5px 0;border-bottom:1px solid var(--divider);min-width:0;font-size:13px;line-height:18px}
.mode li b{color:var(--heading)}.mode li span{color:var(--body-soft)}
.more-btn{margin-top:6px;background:none;border:0;padding:6px 0;color:var(--link);font:700 13px var(--font);cursor:pointer}.more-btn:hover{text-decoration:underline}
.mode .none{color:var(--muted);font-size:13px;background:none;border:0;padding:0}
/* journeys */
.band{display:flex;gap:var(--s2);align-items:stretch;overflow-x:auto;padding-bottom:var(--s2)}
.bandg{display:flex;flex-direction:column;gap:6px;min-width:118px}
.bandt{min-height:24px;display:flex;align-items:flex-end;font:700 12px/16px var(--font);letter-spacing:.04em;text-transform:uppercase;color:var(--muted);padding-bottom:6px;border-bottom:3px solid var(--studio)}
.bandg:nth-child(n+4) .bandt{border-bottom-color:var(--deliv)}
.bandg:nth-child(1) .bandt,.bandg:nth-child(2) .bandt{border-bottom-color:var(--slate-400)}
.bandc{display:flex;gap:6px;flex:1}
.lay{flex:1;min-width:0;text-align:left;font:inherit;color:inherit;background:var(--container);border:1px solid var(--divider);border-radius:var(--r);padding:10px 12px;cursor:pointer;display:flex;flex-direction:column;gap:4px;box-shadow:var(--shadow)}
.lay:hover{border-color:var(--btn)}
.lay[aria-pressed=true]{border-color:var(--btn);box-shadow:0 0 0 2px var(--btn);background:var(--row-selected)}
.lay b{font:900 24px/28px var(--font);color:var(--heading)}.lay span{font-size:13px;line-height:17px;color:var(--body-soft)}
.vtabs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:var(--s3)}
.vt{border:1px solid var(--border);background:var(--container);color:var(--body);border-radius:18px;padding:7px 14px;font:700 13px/1.2 var(--font);cursor:pointer;min-height:34px}
.vt:hover{border-color:var(--btn)}
.vt[aria-selected=true]{background:var(--btn);border-color:var(--btn);color:#fff}
:root[data-theme="dark"] .vt[aria-selected=true]{color:#1B1205}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .vt[aria-selected=true]{color:#1B1205}}
.keyout{background:var(--container);border:1px solid var(--divider);border-radius:12px;box-shadow:var(--shadow);padding:var(--s4) var(--s5)}
.keyout>p{color:var(--body-soft);margin-bottom:var(--s3)}
.swim{overflow-x:auto}
.sv{list-style:none;display:grid;column-gap:0;row-gap:6px;min-width:560px;position:relative}
.sv-h{grid-row:1;font:700 13px/17px var(--font);color:var(--heading);padding:0 10px 8px;border-bottom:2px solid var(--border);display:flex;align-items:flex-end}
.sv-lane{background:transparent;border-right:1px dashed var(--divider);margin-top:-6px;margin-bottom:-6px}
.sv-lane.alt{background:var(--raised)}
.sv .st{margin:0 10px;z-index:1;align-self:center;width:auto}
.sv .st::after{display:none}
.st .role{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.sl{display:grid;gap:0;min-width:900px}
.sl-l{grid-column:1;font-weight:700;font-size:13px;line-height:17px;color:var(--heading);padding:10px 12px 10px 0;display:flex;align-items:center;border-top:1px solid var(--divider)}
.sl-c{border-top:1px solid var(--divider);padding:8px 4px;display:flex;align-items:center;min-width:0}
.sl-alt{background:var(--raised)}
.st{position:relative;background:var(--container);border:1.5px solid var(--studio);border-radius:var(--r);padding:7px 10px;font-size:13px;line-height:18px;color:var(--heading)}
.st.sys{border-style:dashed;background:var(--studio-soft)}
.st.bank{border-color:var(--room);background:var(--room-soft)}
.st .n{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:50%;background:var(--studio);color:#fff;font:900 11px/1 var(--font);margin-right:4px;vertical-align:1px}
.st.bank .n{background:var(--room)}
:root[data-theme="dark"] .st .n{color:#08130C}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .st .n{color:#08130C}}
.st::after{content:"";position:absolute;right:-9px;top:50%;width:8px;height:0;border-top:1.5px solid var(--muted)}
.st.last::after{display:none}
.filters{display:flex;flex-wrap:wrap;gap:var(--s2) var(--s3);align-items:center;margin-bottom:var(--s3)}
.filters .chips{display:flex;flex-wrap:wrap;gap:6px}
.fsel{width:auto;min-width:220px;max-width:100%}
.count{color:var(--body-soft);font-size:13px;margin-left:auto}
.jl{display:grid;gap:6px}
details.jr{background:var(--container);border:1px solid var(--divider);border-radius:var(--r)}
details.jr[open]{border-color:var(--border);box-shadow:var(--shadow)}
details.jr>summary{list-style:none;cursor:pointer;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:var(--s3);padding:10px 14px;align-items:center}
details.jr>summary::-webkit-details-marker{display:none}
details.jr>summary::before{content:"";grid-column:1;display:none}
.jn{font-weight:700;color:var(--heading)}.jn::before{content:"+";display:inline-block;width:16px;color:var(--link);font-weight:900}
details.jr[open] .jn::before{content:"\2212"}
.jw{font-size:12px;color:var(--body-soft);text-align:right}
.jb{padding:4px 16px 16px 30px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.6fr) minmax(0,1fr);gap:var(--s5)}
.jb h5{margin:0 0 4px;font:700 12px/16px var(--font);text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}
.jb ol{padding-left:20px;display:grid;gap:3px;font-size:13px;line-height:18px}
.jb p{font-size:13px;line-height:18px}
.jb .scs{margin-top:4px}
/* studio */
.areas{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--s4)}
.area,.rrole{padding:var(--s4);display:flex;flex-direction:column;gap:var(--s2);min-width:0}
.ah{display:flex;align-items:center;gap:var(--s2)}.ah b{font-size:16px;color:var(--heading)}.ah .icon{color:var(--studio);width:18px;height:18px}
.ac{margin-left:auto;font-weight:900;color:var(--muted)}
.area p{font-size:13px;line-height:18px;color:var(--body-soft)}
.scs{display:flex;flex-wrap:wrap;gap:4px}
.sc{font-size:12px;line-height:16px;padding:3px 8px;border-radius:10px;background:var(--raised);border:1px solid var(--divider);color:var(--subheading)}
.sc-ok{background:var(--ok-bg);border-color:transparent;color:var(--ok);font-weight:700}
.sc-info{background:var(--info-bg);border-color:transparent;color:var(--info);font-weight:700}
.sc-next{background:var(--container);border:1px dashed var(--slate-400);color:var(--subheading);font-weight:700}
.viewer .vpane[hidden]{display:none}
.shot{margin:0}
.shot-btn{display:block;width:100%;padding:0;border:1px solid var(--border);border-radius:12px;overflow:hidden;background:var(--container);cursor:zoom-in;box-shadow:var(--shadow)}
.chrome{display:flex;gap:6px;padding:8px 12px;background:var(--raised);border-bottom:1px solid var(--divider)}
.chrome i{width:9px;height:9px;border-radius:50%;background:var(--slate-300)}
.shot img{display:block;width:100%;height:auto;max-height:640px;object-fit:cover;object-position:top}
.shot figcaption{margin-top:var(--s2);color:var(--body-soft);font-size:13px}.shot figcaption b{color:var(--heading);margin-right:6px}
.capmap{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--s4);padding:var(--s4)}
.capb b{display:block;color:var(--studio);font-size:15px}.capb>span{display:block;font-size:12px;color:var(--body-soft);margin-bottom:var(--s2)}
.capb ul{list-style:none;display:grid;gap:4px}.capb li{background:var(--raised);border-radius:6px;padding:6px 10px;font-size:13px;font-weight:700;color:var(--heading)}
/* room */
.rroles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--s4)}
.rrole .ah .icon{color:var(--room)}
.rrole ul{list-style:none;display:grid;gap:4px}.rrole li{font-size:13px;line-height:18px;color:var(--body-soft)}
.pipe{list-style:none;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--s3)}
.pp{background:var(--container);border:1px solid var(--divider);border-radius:var(--r);padding:10px 12px;display:grid;grid-template-columns:26px minmax(0,1fr);gap:2px 8px}
.pp b{color:var(--heading)}.pp>span:last-child{grid-column:2;font-size:12.5px;line-height:17px;color:var(--body-soft)}
.ppn{grid-row:1/3;width:24px;height:24px;border-radius:50%;background:var(--raised);border:1px solid var(--border);display:flex;align-items:center;justify-content:center;font:900 12px/1 var(--font);color:var(--subheading)}
.pp-ai{background:var(--studio-soft);border-color:var(--studio)}
.pp-gate{background:var(--aurum-50);border-color:var(--aurum-700)}
:root[data-theme="dark"] .pp-gate{background:rgba(223,186,101,.10);border-color:var(--aurum-400)}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .pp-gate{background:rgba(223,186,101,.10);border-color:var(--aurum-400)}:root:not([data-theme="light"]) .lg-gate{background:rgba(223,186,101,.10);border-color:var(--aurum-400)}}
:root[data-theme="dark"] .lg-gate{background:rgba(223,186,101,.10);border-color:var(--aurum-400)}
.tblw{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:13px;line-height:18px}
th,td{text-align:left;padding:10px 14px;border-bottom:1px solid var(--divider);vertical-align:top}
thead th{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);background:var(--raised)}
tbody th{color:var(--heading);font-weight:700}
tbody tr:last-child th,tbody tr:last-child td{border-bottom:0}
/* safe */
.rules{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--s4)}
.rule{padding:var(--s4);display:flex;flex-direction:column;gap:6px}
.rule b{color:var(--heading);font-size:15px}.rule p{font-size:13px;line-height:18px;color:var(--body-soft)}
.ri{width:22px!important;height:22px!important;color:var(--studio)}
.lanes2{display:grid;grid-template-columns:1fr 1fr;margin-top:var(--s4);overflow:hidden}
.lanes2>div{padding:var(--s4) var(--s5)}
.lanes2>div:first-child{background:var(--studio-soft)}.lanes2>div:last-child{background:var(--room-soft)}
.lanes2 b{display:flex;align-items:center;gap:8px;color:var(--heading);margin-bottom:4px}
/* plan */
.where{display:grid;grid-template-columns:1.3fr 1fr .8fr;gap:var(--s4)}
.wh{padding:var(--s4)}.whh{margin-bottom:var(--s3)}
.wh ul{list-style:none;display:grid;gap:6px}
.wh li{font-size:13px;line-height:18px;padding-left:22px;position:relative;color:var(--heading)}
.wh li::before{content:"";position:absolute;left:2px;top:4px;width:10px;height:10px;border-radius:50%;border:2px solid var(--muted)}
.wh-ok li::before{background:var(--ok);border-color:var(--ok)}
.wh-info li::before{border-color:var(--info);background:linear-gradient(90deg,var(--info) 50%,transparent 50%)}
.wh-ok{border-top:4px solid var(--ok)}.wh-info{border-top:4px solid var(--info)}.wh-neutral{border-top:4px solid var(--slate-400)}
.waves{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:var(--s3)}
.wave{padding:var(--s4);display:flex;flex-direction:column;gap:6px;min-width:0}
.wn{font:700 12px/16px var(--font);text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
.wt{font-size:16px;color:var(--heading)}
.wc{display:flex;align-items:baseline;gap:6px}.wc b{font:900 30px/34px var(--font);color:var(--studio)}.wc span{color:var(--body-soft);font-size:13px}
.wg{list-style:none;display:grid;gap:3px}.wg li{font-size:13px;line-height:18px;color:var(--body-soft)}
.wave details summary{cursor:pointer;font-size:12px;font-weight:700;color:var(--link)}
.wws{list-style:none;display:grid;gap:2px;margin-top:4px}.wws li{display:flex;justify-content:space-between;gap:8px;font-size:12px;color:var(--body-soft)}.wws b{color:var(--heading)}
/* dialog */
dialog.lb{border:0;padding:0;background:transparent;max-width:min(1320px,96vw);max-height:94vh}
dialog.lb::backdrop{background:rgba(6,30,41,.72)}
dialog.lb img{display:block;max-width:100%;max-height:86vh;border-radius:10px}
dialog.lb .lbbar{display:flex;justify-content:space-between;align-items:center;gap:12px;color:#fff;padding:0 0 8px}
dialog.lb button{background:var(--container);color:var(--heading);border:0;border-radius:var(--r);padding:8px 14px;font:700 13px var(--font);cursor:pointer}
footer{max-width:1240px;margin:0 auto;padding:0 var(--s5) var(--s6);color:var(--body-soft);font-size:13px}
/* responsive */
@media (max-width:1100px){.areas,.rules,.whos{grid-template-columns:repeat(3,minmax(0,1fr))}.waves{grid-template-columns:repeat(3,minmax(0,1fr))}.moms{grid-template-columns:repeat(2,minmax(0,1fr))}.rroles{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:900px){
 .glance{grid-template-columns:1fr;padding:var(--s4)}.garrow{transform:rotate(90deg);height:24px}
 .why2,.wsw,.where{grid-template-columns:1fr}.changes{grid-template-columns:1fr}
 .stats{grid-template-columns:repeat(2,minmax(0,1fr))}.pipe{grid-template-columns:repeat(2,minmax(0,1fr))}
 .areas,.rules,.whos,.capmap{grid-template-columns:repeat(2,minmax(0,1fr))}.wsw-b{grid-template-columns:1fr}
 .jb{grid-template-columns:1fr;gap:var(--s3)}
}
@media (max-width:600px){
 .sv{display:flex;flex-direction:column;gap:6px;min-width:0}.sv-h,.sv-lane{display:none}
 .sv .st{margin:0;align-self:stretch}.sv .st.moved{margin-top:6px}
 .st .role{position:static;width:auto;height:auto;clip:auto;display:block;font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted)}
 .band{flex-wrap:wrap}.bandg{flex:1 1 40%!important;min-width:0}
 .tabbar{-webkit-mask-image:linear-gradient(90deg,#000 85%,transparent);mask-image:linear-gradient(90deg,#000 85%,transparent)}
 .gfoot div{flex:1 1 100%}.gfa{transform:rotate(90deg);margin:0 auto}
}
@media (max-width:560px){
 main{padding:var(--s4) var(--s4) var(--s6)}.tabbar .tabs{padding:0 var(--s2)}
 .hero h1{font-size:32px;line-height:38px}.lede{font-size:16px;line-height:24px}
 .sh{font-size:20px;line-height:26px;margin-top:var(--s6)}
 .probs,.areas,.rules,.whos,.rroles,.waves,.moms,.pipe,.capmap,.lanes2{grid-template-columns:1fr}
 .stat b{font-size:28px;line-height:32px}
 .chg{grid-template-columns:1fr;gap:2px}.chg-a{display:none}
 .also b{min-width:100%}.fsel{min-width:0;flex:1 1 100%}.count{margin-left:0}
 .theme span{display:none}.sym-brand{font-size:16px}
 details.jr>summary{grid-template-columns:1fr}.jw{text-align:left}
 .jb{padding:4px 12px 14px 14px}
}
"""

# ------------------------------------------------------------------ JS
JSCODE = r"""
const D=JSON.parse(document.getElementById('data').textContent);
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const PN=id=>(D.pers[id]||{name:id}).name;
/* theme */
const root=document.documentElement, tb=$('#theme');
function isDark(){const t=root.dataset.theme;return t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches}
function paintTheme(){const d=isDark();tb.querySelector('span').textContent=d?'Light':'Dark';tb.setAttribute('aria-label',d?'Switch to light theme':'Switch to dark theme');tb.querySelector('.i-sun').style.display=d?'':'none';tb.querySelector('.i-moon').style.display=d?'none':''}
tb.addEventListener('click',()=>{root.dataset.theme=isDark()?'light':'dark';try{localStorage.setItem('ds-theme',root.dataset.theme)}catch(e){}paintTheme()});
try{const t=localStorage.getItem('ds-theme');if(t)root.dataset.theme=t}catch(e){}
paintTheme();
/* tablists with arrow keys */
function tablist(list,onPick){const tabs=[...list.querySelectorAll('[role=tab]')];
 tabs.forEach((t,i)=>{t.addEventListener('click',()=>pick(i,true));t.addEventListener('keydown',ev=>{let j=null;
  if(ev.key==='ArrowRight')j=(i+1)%tabs.length;else if(ev.key==='ArrowLeft')j=(i-1+tabs.length)%tabs.length;else if(ev.key==='Home')j=0;else if(ev.key==='End')j=tabs.length-1;
  if(j!==null){ev.preventDefault();pick(j,true);tabs[j].focus()}})});
 function pick(i,user){tabs.forEach((t,k)=>{t.setAttribute('aria-selected',k===i);t.tabIndex=k===i?0:-1});onPick(tabs[i],user)}
 return pick}
/* main tabs */
const mainTabs=$('#tabs');
const pickMain=tablist(mainTabs,(t,user)=>{$$('.panel').forEach(p=>p.hidden=p.id!==t.getAttribute('aria-controls'));
 if(user){history.replaceState(null,'','#'+t.dataset.tab);window.scrollTo({top:0})}});
function goTab(name){const tabs=[...mainTabs.querySelectorAll('[role=tab]')];const i=tabs.findIndex(t=>t.dataset.tab===name);if(i>=0)pickMain(i,false)}
goTab((location.hash||'#why').slice(1));
addEventListener('hashchange',()=>goTab(location.hash.slice(1)));
/* screen viewers */
$$('.viewer').forEach(v=>tablist(v.querySelector('.vtabs'),t=>{v.querySelectorAll('.vpane').forEach(p=>p.hidden=p.dataset.pane!==t.dataset.key)}));
/* lightbox */
const lb=$('#lb');
$$('.shot-btn').forEach(b=>b.addEventListener('click',()=>{const img=b.querySelector('img');lb.querySelector('img').src=img.src;lb.querySelector('img').alt=img.alt;lb.querySelector('.lbt').textContent=img.alt;lb.showModal()}));
lb.querySelector('button').addEventListener('click',()=>lb.close());
lb.addEventListener('click',ev=>{if(ev.target===lb)lb.close()});
/* who sees what */
const MODES=[['Work','Works here'],['Review','Signs off or returns'],['Read','Reads only']];
function showWho(id){const w=D.who.find(x=>x.id===id);if(!w)return;$('#who-pick').value=id;$('#who-what').textContent=w.what;
 $('#who-out').innerHTML=MODES.map(([m,t])=>{const rows=w.screens.filter(s=>s[1]===m);
  return '<div class="mode"><h4>'+esc(t)+' <span class="muted">('+rows.length+')</span></h4><ul>'+(rows.length?rows.map((s,i)=>'<li'+(i>=6?' class="xtra" hidden':'')+'><b>'+esc(s[0])+'</b><span>: '+esc(s[2])+(s[3]==='room'?' (deal room)':'')+'</span></li>').join(''):'<li class="none">None</li>')+'</ul>'+(rows.length>6?'<button type="button" class="more-btn" aria-expanded="false">Show all '+rows.length+'</button>':'')+'</div>'}).join('');
 $$('#who-out .more-btn').forEach(b=>b.addEventListener('click',()=>{const open=b.getAttribute('aria-expanded')==='true';b.parentNode.querySelectorAll('.xtra').forEach(li=>li.hidden=open);b.setAttribute('aria-expanded',!open);b.textContent=open?'Show all '+b.parentNode.querySelectorAll('li').length:'Show fewer'}));
 $$('[data-who]').forEach(b=>b.setAttribute('aria-current',b.dataset.who===id))}
$('#who-pick').addEventListener('change',e=>showWho(e.target.value));
$$('button[data-who]').forEach(b=>b.addEventListener('click',()=>{showWho(b.dataset.who);document.getElementById('wsw').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'})}));
showWho('BID');
/* key journeys as swimlanes */
const KO=$('#key-out');
function drawKey(k){const L=k.lanes,n=L.length;
 const cls=id=>'st'+(id==='SYS'?' sys':'')+(D.pers[id]&&D.pers[id].side==='Prospect'?' bank':'');
 let h='<p>'+esc(k.why)+'</p><div class="swim"><ol class="sv" style="grid-template-columns:repeat('+n+',minmax(150px,1fr))" aria-label="'+esc(k.name)+'">';
 L.forEach((l,c)=>{h+='<li class="sv-h" aria-hidden="true" style="grid-column:'+(c+1)+'">'+esc(l.name)+'</li>'});
 L.forEach((l,c)=>{h+='<li class="sv-lane'+(c%2?' alt':'')+'" aria-hidden="true" style="grid-column:'+(c+1)+';grid-row:2 / span '+k.steps.length+'"></li>'});
 k.steps.forEach((st,r)=>{const c=L.findIndex(l=>l.id===st[0]);const prev=r?L.findIndex(l=>l.id===k.steps[r-1][0]):c;
  h+='<li class="'+cls(st[0])+(prev!==c?' moved':'')+'" style="grid-column:'+(c+1)+';grid-row:'+(r+2)+'"><span class="n">'+(r+1)+'</span><span class="role">'+esc(L[c].name)+'</span>'+esc(st[1])+'</li>'});
 KO.innerHTML=h+'</ol></div><div class="legend"><span><i class="lg lg-studio"></i>Our people</span><span><i class="lg lg-sys"></i>Deal Studio does it</span>'+(L.some(l=>D.pers[l.id]&&D.pers[l.id].side==='Prospect')?'<span><i class="lg lg-room"></i>The bank</span>':'')+'</div>'}
tablist($('#journeys .vtabs'),t=>drawKey(D.key.find(k=>k.key===t.dataset.key)));
drawKey(D.key[0]);
/* journey browser */
let layer='C',per='';
const chips=$('#lay-chips');
chips.innerHTML='<button type="button" class="chip" data-l="">All layers</button>'+D.layers.map(l=>'<button type="button" class="chip" data-l="'+l.id+'">'+esc(l.name)+' <span class="num">'+D.layerCount[l.id]+'</span></button>').join('');
function setLayer(l){layer=l;chips.querySelectorAll('.chip').forEach(c=>c.setAttribute('aria-pressed',c.dataset.l===l));$$('.lay').forEach(c=>c.setAttribute('aria-pressed',c.dataset.layer===l));renderJ()}
chips.addEventListener('click',e=>{const c=e.target.closest('.chip');if(c)setLayer(c.dataset.l)});
$$('.lay').forEach(b=>b.addEventListener('click',()=>{setLayer(b.dataset.layer);document.getElementById('jlist').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}));
$('#jp').addEventListener('change',e=>{per=e.target.value;renderJ()});
function renderJ(){const rows=D.journeys.filter(j=>(!layer||j.l===layer)&&(!per||j.who.includes(per)));
 $('#jcount').textContent=rows.length+' of '+D.journeys.length+' journeys';
 $('#jl').innerHTML=rows.length?rows.map(j=>'<details class="jr"><summary><span class="jn">'+esc(j.n)+'</span><span class="jw">'+esc(j.who.map(PN).join(', '))+'</span></summary><div class="jb"><div><h5>When</h5><p>'+esc(j.t)+'</p><h5 style="margin-top:10px">Ends with</h5><p>'+esc(j.o)+'</p></div><div><h5>Steps</h5><ol>'+j.s.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ol></div><div><h5>Who does it</h5><p>'+esc(j.who.map(PN).join(', '))+'</p><h5 style="margin-top:10px">Screens</h5>'+(j.sc.length?'<div class="scs">'+j.sc.map(s=>'<span class="sc">'+esc(s)+'</span>').join('')+'</div>':'<p class="muted">Runs behind the scenes, no screen of its own</p>')+'</div></div></details>').join(''):'<p class="muted">No journeys for this person in this layer. Pick another layer or All layers.</p>'}
setLayer('C');
"""

# ------------------------------------------------------------------ assemble
tabs_html = "".join(
    f'<button role="tab" type="button" id="tab-{k}" data-tab="{k}" aria-controls="{k}" aria-selected="{str(i == 0).lower()}" tabindex="{0 if i == 0 else -1}">{e(t)}</button>'
    for i, (k, t, _) in enumerate(TABS))
panels = "".join(f'<section class="panel" id="{k}" role="tabpanel" aria-labelledby="tab-{k}"{"" if i == 0 else " hidden"}>{body}</section>'
                 for i, (k, t, body) in enumerate(TABS))

page = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Deal Studio: what it does, for whom, and where we are</title>
<meta name="color-scheme" content="light dark">
<style>{sym}{CSS}</style></head>
<body>
<a class="skip" href="#main">Skip to the content</a>
<header class="sym-header"><div class="sym-brand"><b>eMACH.ai</b> Deal Studio</div><div class="hdr-sp"></div>
<button type="button" class="theme" id="theme">{ic("sun", "icon i-sun")}{ic("moon", "icon i-moon")}<span>Dark</span></button></header>
<nav class="tabbar" aria-label="Page sections"><div class="tabs" role="tablist" id="tabs" aria-label="Sections">{tabs_html}</div></nav>
<main id="main">{panels}</main>
<footer>Internal page for our sales leadership, BU heads, sellers and the bid team. December 2026. Pursuit figures come from our own recent bid packs; banks are not named. Ashcombe &amp; Hale Private Bank is a demo bank.</footer>
<dialog class="lb" id="lb" aria-label="Screen, larger"><div class="lbbar"><span class="lbt"></span><button type="button">Close</button></div><img alt=""></dialog>
<script type="application/json" id="data">{json.dumps(DATA, ensure_ascii=False).replace("</", "<\\/")}</script>
<script>{JSCODE}</script>
</body></html>
"""

# ------------------------------------------------------------------ guard: banned terms in what a reader sees
visible = re.sub(r"<script.*?</script>|<style.*?</style>|data:image/[^\"]+", " ", page, flags=re.S)
visible += " " + json.dumps(DATA, ensure_ascii=False)
visible = re.sub(r'"(?:id|l|key|side)":\s*"[^"]*"', "", visible)
visible = re.sub(r'"who":\s*\[[^\]]*\]', "", visible)
BANNED = [r"\b(?:SC|DS|UJ|EV|DR)-[A-Z0-9]", r"SOCK", r"AIDLC", r"\btenant", r"\bmock", r"stand-in\b", r"\bSIT\b",
          r"—", r"–", r"&mdash;", r"&ndash;", r"§", r"\.md\b", r"localhost", r"MICROSITE"]
hits = [(b, m.group(0)) for b in BANNED for m in [re.search(b, visible)] if m]
if hits:
    sys.exit(f"Banned terms on the page: {hits}")

OUT.write_text(page, encoding="utf-8")
print(f"Wrote {OUT} ({OUT.stat().st_size // 1024} KB): {len(JOURNEYS)} journeys, {len(SCR)} screens, {len(S.ITEMS)} items, "
      f"{len(WHO)} people, {len(IMGS)} screenshots")
