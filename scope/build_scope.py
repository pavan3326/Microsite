"""Build the Deal Studio scope register from the masters and scope items.

    python scope/build_scope.py

Writes, under scope/output/:
    Deal_Studio_Scope_Register.xlsx   flat Scope Master, pivots, coverage and every master
    scope_mapping.md                  scope item to journey and event, readable
    Deal_Studio_Scope.html            team page with tabs, built from the same data

Edit the data in scope/data/, never the outputs. The build stops if any check fails.
"""
import html
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "data"))
import masters as M  # noqa: E402
from scope_items import ITEMS  # noqa: E402
import screen_policy as SP  # noqa: E402

OUT = ROOT / "output"
OUT.mkdir(exist_ok=True)
CSS = ROOT.parent / "design" / "options_workbench" / "shared" / "symphony.css"

# ------------------------------------------------------------------ plain words for source codes
SOURCE_WORDS = {
    "CP": "Concept", "ST": "Strategy note", "AR": "Architecture note", "PJ": "Persona journeys note",
    "WB": "Workbench prototype", "RB": "Briefing call", "DR": "Sample deal room", "TR": "Team request, 8 Dec 2026",
}
_src_re = re.compile(r"\b(" + "|".join(SOURCE_WORDS) + r")\b")


def plain(text):
    return _src_re.sub(lambda m: SOURCE_WORDS[m.group(1)], text)


# ------------------------------------------------------------------ shape the data
COLS = ["id", "workstream", "l0", "console", "item", "personas", "type", "disposition", "wave",
        "uj", "ev", "design", "size", "why"]
items = []
for row in ITEMS:
    if len(row) != len(COLS):
        sys.exit(f"Column count wrong on {row[0]}: {len(row)} not {len(COLS)}")
    items.append(dict(zip(COLS, row)))

persona = {p[0]: p for p in M.PERSONAS}
console = {c[0]: c for c in M.CONSOLES}
l0 = {x[0]: x for x in M.L0}
layer = {x[0]: x for x in M.LAYERS}
UJC = ["id", "layer", "name", "who", "trigger", "outcome", "steps", "source", "design"]
uj = [dict(zip(UJC, r)) for r in M.UJ]
ujx = {u["id"]: u for u in uj}
EVC = ["id", "category", "event", "trigger", "raised_by", "consumed_by", "rule"]
ev = [dict(zip(EVC, r)) for r in M.EV]
evx = {e["id"]: e for e in ev}

# ------------------------------------------------------------------ checks
problems = []
for name, seq in (("scope item", [i["id"] for i in items]), ("journey", [u["id"] for u in uj]), ("event", [e["id"] for e in ev])):
    dup = [k for k, n in Counter(seq).items() if n > 1]
    if dup:
        problems.append(f"Duplicate {name} ids: {dup}")

ALLOWED = {
    "type": {"Screen", "Configuration", "Service or engine", "Integration", "AI agent", "Data", "Platform and NFR"},
    "disposition": {"New build", "Reuse eMACH stack (to confirm)", "Integrate", "Configure"},
    "wave": {"W1 Foundation", "W2 Decide", "W3 Automate", "W4 Across Intellect", "W5 Day 0"},
    "design": {"Prototype", "Concept", "Journey", "Not started"},
    "size": {"S", "M", "L", "XL"},
}


def split(v):
    return [] if v.strip() == "-" else v.split()


def people(v):
    return [p.strip() for p in v.split(",") if p.strip()]


for i in items:
    for k, allowed in ALLOWED.items():
        if i[k] not in allowed:
            problems.append(f"{i['id']}: {k} '{i[k]}' is not an allowed value")
    if i["l0"] not in l0:
        problems.append(f"{i['id']}: unknown L0 {i['l0']}")
    if i["console"] not in console:
        problems.append(f"{i['id']}: unknown console {i['console']}")
    for p in people(i["personas"]):
        if p not in persona:
            problems.append(f"{i['id']}: unknown persona {p}")
    for u in split(i["uj"]):
        if u not in ujx:
            problems.append(f"{i['id']}: unknown journey {u}")
    for e in split(i["ev"]):
        if e not in evx:
            problems.append(f"{i['id']}: unknown event {e}")
    if len(i["why"].split()) < 8:
        problems.append(f"{i['id']}: rationale too thin")
for u in uj:
    if u["layer"] not in layer:
        problems.append(f"{u['id']}: unknown layer")
    for p in people(u["who"]):
        if p not in persona:
            problems.append(f"{u['id']}: unknown persona {p}")

carried = defaultdict(list)
raised = defaultdict(list)
for i in items:
    for u in split(i["uj"]):
        carried[u].append(i["id"])
    for e in split(i["ev"]):
        raised[e].append(i["id"])
orphan_uj = [u["id"] for u in uj if not carried[u["id"]]]
orphan_ev = [e["id"] for e in ev if not raised[e["id"]]]
if orphan_uj:
    problems.append(f"Journeys carried by no scope item: {orphan_uj}")
if orphan_ev:
    problems.append(f"Events touched by no scope item: {orphan_ev}")

# ------------------------------------------------------------------ screen and field policy checks
MODES = ("Work", "Review", "Read")
FMODES = {"E": "Edit", "E owner": "Edit as the line's owner", "E holder": "Edit while it waits on them",
          "E own side": "Edit only the steps on their own side of the plan", "R": "Read"}
screen_items = {i["id"]: i for i in items if i["type"] == "Screen"}
screens = [{"sid": s[0], "code": s[1], "who": s[2]} for s in SP.SCREENS]
scr_by_code = {s["code"]: s for s in screens}
for name, seq in (("screen code", [s["code"] for s in screens]), ("screen scope id", [s["sid"] for s in screens])):
    dup = [k for k, n in Counter(seq).items() if n > 1]
    if dup:
        problems.append(f"Duplicate {name}: {dup}")
for sid in screen_items:
    if sid not in {s["sid"] for s in screens}:
        problems.append(f"{sid}: Screen item with no persona policy")
for s in screens:
    if s["sid"] not in screen_items:
        problems.append(f"{s['code']}: policy points at {s['sid']}, which is not a Screen item")
    if not s["who"]:
        problems.append(f"{s['code']}: nobody can open it")
    for p, (mode, purpose) in s["who"].items():
        if p not in persona:
            problems.append(f"{s['code']}: unknown persona {p}")
        if mode not in MODES:
            problems.append(f"{s['code']} {p}: mode '{mode}' not one of {MODES}")
        if len(purpose.split()) < 2:
            problems.append(f"{s['code']} {p}: purpose too thin")
        # Purposes show on the person's home page, so they speak to that person, not about them.
        if re.search(r"\b(Same|their|they)\b|our call", purpose):
            problems.append(f"{s['code']} {p}: purpose reads like a spec line, write it to the person: '{purpose}'")
    label = SP.MENU.get(s["code"])
    if not label:
        problems.append(f"{s['code']}: no menu label in MENU")
    elif len(label.split()) > 4:
        problems.append(f"{s['code']}: menu label longer than 4 words: '{label}'")
for c in SP.MENU:
    if c not in {s["code"] for s in screens}:
        problems.append(f"MENU label for unknown screen {c}")
FC =["code", "section", "field", "what", "input", "dtype", "lov", "mandatory", "who"]
fields = [dict(zip(FC, f)) for f in SP.FIELDS]
for f in fields:
    s = scr_by_code.get(f["code"])
    if not s:
        problems.append(f"Field '{f['field']}' is on unknown screen {f['code']}")
        continue
    for p, m in f["who"].items():
        if m not in FMODES:
            problems.append(f"{f['code']} {f['field']} {p}: field mode '{m}' not allowed")
        if p not in s["who"]:
            problems.append(f"{f['code']} {f['field']}: {p} has the field but cannot open the screen")
reach = {p for s in screens for p in s["who"]}
for p in persona:
    if persona[p][2] != "System" and p not in reach:
        problems.append(f"Persona {p} reaches no screen")

# characters that signal an encoding slip, plus dashes and the section mark the voice rules ban
BAD = re.compile("[—§�]|Ã|â€")
def walk(obj):
    if isinstance(obj, str):
        yield obj
    elif isinstance(obj, dict):
        for v in obj.values():
            yield from walk(v)
    elif isinstance(obj, (list, tuple)):
        for v in obj:
            yield from walk(v)
for s in walk([items, uj, ev, M.ENTITIES, M.LOVS, M.PERSONAS, M.CONFIG_AREAS, SP.SCREENS, SP.FIELDS]):
    if BAD.search(s):
        problems.append(f"Banned or broken character in: {s[:80]}")

if problems:
    print("BUILD STOPPED")
    for p in problems:
        print(" -", p)
    sys.exit(1)

# ------------------------------------------------------------------ helpers
def pnames(v):
    return ", ".join(persona[p][1] for p in people(v))


WAVES = sorted(ALLOWED["wave"])
TYPES = ["Screen", "Configuration", "Service or engine", "Integration", "AI agent", "Data", "Platform and NFR"]
DESIGN = ["Prototype", "Concept", "Journey", "Not started"]
WORKSTREAMS = list(dict.fromkeys(i["workstream"] for i in items))

# ------------------------------------------------------------------ workbook
HEAD = PatternFill("solid", fgColor="21552F")
HFONT = Font(bold=True, color="FFFFFF", name="Calibri")
BAND = PatternFill("solid", fgColor="F2F8F4")
THIN = Side(style="thin", color="D3D8D9")
BOX = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
WRAP = Alignment(wrap_text=True, vertical="top")

wb = Workbook()


def sheet(title, header, rows, widths, first=False):
    ws = wb.active if first else wb.create_sheet()
    ws.title = title
    ws.append(header)
    for c in ws[1]:
        c.fill, c.font, c.alignment, c.border = HEAD, HFONT, WRAP, BOX
    for n, r in enumerate(rows, start=2):
        ws.append(list(r))
        for c in ws[n]:
            c.alignment, c.border = WRAP, BOX
            if n % 2 == 0:
                c.fill = BAND
    for k, w in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(k)].width = w
    ws.freeze_panes = "B2"
    if rows:
        ws.auto_filter.ref = f"A1:{get_column_letter(len(header))}{len(rows) + 1}"
    return ws


readme = [
    ("What this is", "The full scope of work to build Deal Studio, derived from its user journeys, foundation up: platform set-up, product line set-up, then every journey a seller, presales, the deal desk, operations, a prospect or a partner runs."),
    ("How to read it", "Scope Master has one row per unit of build. Every row names the journeys it serves and the events it raises or reacts to. Use the filters, or the Pivots sheet for the common cuts."),
    ("Journeys", f"{len(uj)} journeys in {len(M.LAYERS)} layers, foundation first."),
    ("Events", f"{len(ev)} business events in {len(set(e['category'] for e in ev))} categories. Each names the rule or setting that governs it; operational events with no outside rule say so."),
    ("Scope items", f"{len(items)} items. A dash in the events column means the item raises or reacts to no business event, for example a store or an edge service."),
    ("Who sees what", "Screens by persona, Screen access matrix and Field policy say, for every screen, who works there, who reviews, who only reads, and for the bid screens which fields each person can edit, read or never sees. A screen shows in a person's menu only if they work or review there; read-only screens open from the deal, bid or room they belong to. The server applies the same policy, so a hidden field is never sent."),
    ("Size", "S, M, L or XL is our judgement of relative effort, not an estimate. Engineering sizes the work."),
    ("Disposition", "Reuse means we expect the eMACH.ai or Purple Fabric stack to provide it, to be confirmed with engineering. Integrate means we connect a product we don't build."),
    ("Wave", "As the concept places it. The formal bid track sits in Wave 2 with RFP fit; whether the first slice leads with the quick room or the formal bid is still open."),
    ("Design status", "Prototype: built and reviewed as a working screen. Concept: shown on the concept page. Journey: described in the design notes only. Not started: no design yet."),
    ("Sources", "Concept page, strategy note, architecture note, persona journeys note, workbench prototype, the briefing call and the sample deal room shown on it. Nothing here is invented; items added beyond those sources say so."),
]
sheet("Read me", ["Topic", "Notes"], readme, [18, 120], first=True)

sheet("Scope Master",
      ["ID", "Workstream", "L0 group", "L0 capability", "Console", "Item", "Personas", "Item type", "Disposition",
       "Wave", "Journeys", "Journey names", "Events", "Design status", "Size", "Why it is in scope"],
      [(i["id"], i["workstream"], l0[i["l0"]][1], f"{i['l0']} {l0[i['l0']][2]}" if i["l0"] != "PLT" else "Platform",
        console[i["console"]][1], i["item"], pnames(i["personas"]), i["type"], i["disposition"], i["wave"],
        i["uj"], "; ".join(ujx[u]["name"] for u in split(i["uj"])) or "-", i["ev"], i["design"], i["size"], i["why"])
       for i in items],
      [9, 18, 12, 26, 22, 38, 26, 16, 18, 16, 18, 40, 26, 12, 6, 70])

# pivots
pv = wb.create_sheet("Pivots and coverage")
row = 1


def block(title, rowkeys, colkeys, count):
    global row
    pv.cell(row=row, column=1, value=title).font = Font(bold=True, size=12)
    row += 1
    hdr = [""] + colkeys + ["Total"]
    for k, h in enumerate(hdr, start=1):
        c = pv.cell(row=row, column=k, value=h)
        c.fill, c.font, c.border, c.alignment = HEAD, HFONT, BOX, WRAP
    row += 1
    for rk in rowkeys:
        vals = [count(rk, ck) for ck in colkeys]
        for k, v in enumerate([rk] + vals + [sum(vals)], start=1):
            c = pv.cell(row=row, column=k, value=v)
            c.border = BOX
        row += 1
    tot = [sum(count(rk, ck) for rk in rowkeys) for ck in colkeys]
    for k, v in enumerate(["Total"] + tot + [sum(tot)], start=1):
        c = pv.cell(row=row, column=k, value=v)
        c.border, c.font = BOX, Font(bold=True)
    row += 2


block("Workstream by item type", WORKSTREAMS, TYPES, lambda r, c: sum(1 for i in items if i["workstream"] == r and i["type"] == c))
block("Workstream by wave", WORKSTREAMS, WAVES, lambda r, c: sum(1 for i in items if i["workstream"] == r and i["wave"] == c))
L0KEYS = [f"{x[0]} {x[2]}" if x[0] != "PLT" else "Platform" for x in M.L0]
L0IDS = [x[0] for x in M.L0]
block("L0 capability by design status", L0KEYS, DESIGN,
      lambda r, c: sum(1 for i in items if i["l0"] == L0IDS[L0KEYS.index(r)] and i["design"] == c))
block("Console by disposition", [c[1] for c in M.CONSOLES], sorted(ALLOWED["disposition"]),
      lambda r, c: sum(1 for i in items if console[i["console"]][1] == r and i["disposition"] == c))
block("Workstream by size (our judgement, not an estimate)", WORKSTREAMS, ["S", "M", "L", "XL"],
      lambda r, c: sum(1 for i in items if i["workstream"] == r and i["size"] == c))

pv.cell(row=row, column=1, value="Coverage").font = Font(bold=True, size=12)
row += 1
for line in (
    f"Journeys carried by at least one scope item: {len(uj) - len(orphan_uj)} of {len(uj)}",
    f"Events touched by at least one scope item: {len(ev) - len(orphan_ev)} of {len(ev)}",
    f"Scope items with no business event (honest dash): {sum(1 for i in items if i['ev'].strip() == '-')}",
    f"Scope items serving no single journey (platform plumbing): {sum(1 for i in items if i['uj'].strip() == '-')}",
):
    pv.cell(row=row, column=1, value=line)
    row += 1
pv.column_dimensions["A"].width = 44
for k in range(2, 12):
    pv.column_dimensions[get_column_letter(k)].width = 16

sheet("Journeys", ["ID", "Layer", "Journey", "Who", "Trigger", "Outcome", "Key steps", "Source", "Design status", "Scope items"],
      [(u["id"], f"{u['layer']}. {layer[u['layer']][1]}", u["name"], pnames(u["who"]), u["trigger"], u["outcome"], u["steps"],
        plain(u["source"]), u["design"], " ".join(carried[u["id"]])) for u in uj],
      [9, 24, 34, 26, 32, 40, 60, 34, 12, 24])
sheet("Events", ["ID", "Category", "Event", "Trigger", "Raised by", "Consumed by", "Rule or source", "Scope items"],
      [(e["id"], e["category"], e["event"], e["trigger"], e["raised_by"], e["consumed_by"], plain(e["rule"]), " ".join(raised[e["id"]]))
       for e in ev],
      [11, 14, 30, 44, 26, 32, 50, 24])
sheet("Entities", ["Group", "Entity", "What it holds", "Source", "Disposition"],
      [(g, n, w, plain(s), d) for g, n, w, s, d in M.ENTITIES], [22, 22, 60, 30, 30])
sheet("Lists of values", ["List", "Values", "Owner", "Usually set at", "Source"],
      [(a, b, c, d, plain(e)) for a, b, c, d, e in M.LOVS], [28, 70, 28, 22, 40])
sheet("Settings areas", ["Area", "Example setting", "Owner"], M.CONFIG_AREAS, [22, 60, 24])
sheet("Personas", ["ID", "Persona", "Side", "Group", "Comes for", "Source", "Journeys led", "Scope items"],
      [(p[0], p[1], p[2], p[3], p[4], plain(p[5]),
        sum(1 for u in uj if p[0] in people(u["who"])), sum(1 for i in items if p[0] in people(i["personas"])))
       for p in M.PERSONAS], [7, 32, 10, 24, 60, 30, 10, 10])
sheet("Consoles", ["ID", "Console", "Audience", "Scope items"],
      [(c[0], c[1], c[2], sum(1 for i in items if i["console"] == c[0])) for c in M.CONSOLES], [7, 40, 12, 12])

# ------------------------------------------------------------------ who sees what
WHERE = {"Work": "In their menu", "Review": "In their menu", "Read": "Opens from the record"}
SIDES = ["Studio", "Prospect", "Client", "Partner"]
PORDER = [p[0] for p in M.PERSONAS if p[2] != "System"]
cons_order = {c[0]: k for k, c in enumerate(M.CONSOLES)}
screens.sort(key=lambda s: (cons_order[screen_items[s["sid"]]["console"]], s["code"]))
for s in screens:
    s["name"] = screen_items[s["sid"]]["item"]
    s["console"] = screen_items[s["sid"]]["console"]

sheet("Screens by persona",
      ["Screen", "Scope ID", "Screen name", "Console", "Persona", "Side", "Mode", "Where it shows", "What they come to do"],
      [(s["code"], s["sid"], s["name"], console[s["console"]][1], persona[p][1], persona[p][2], m, WHERE[m], why)
       for s in screens for p, (m, why) in sorted(s["who"].items(), key=lambda x: PORDER.index(x[0]))],
      [12, 9, 40, 26, 30, 10, 9, 20, 60])

MCODE = {"Work": "W", "Review": "Rv", "Read": "R"}
MFILL = {"W": PatternFill("solid", fgColor="CFE8D6"), "Rv": PatternFill("solid", fgColor="F3E3BD"),
         "R": PatternFill("solid", fgColor="E6EAEB")}
mx = sheet("Screen access matrix", ["Screen", "Screen name"] + PORDER + ["People"],
           [[s["code"], s["name"]] + [MCODE[s["who"][p][0]] if p in s["who"] else "" for p in PORDER] + [len(s["who"])]
            for s in screens],
           [12, 40] + [5] * len(PORDER) + [8])
for row_cells in mx.iter_rows(min_row=2):
    for c in row_cells[2:2 + len(PORDER)]:
        if c.value in MFILL:
            c.fill = MFILL[c.value]
        c.alignment = Alignment(horizontal="center", vertical="top")
tot = ["", "Screens in menu (W or Rv)"] + [sum(1 for s in screens if p in s["who"] and s["who"][p][0] != "Read") for p in PORDER] + [""]
mx.append(tot)
tot2 = ["", "Screens from the record (R)"] + [sum(1 for s in screens if p in s["who"] and s["who"][p][0] == "Read") for p in PORDER] + [""]
mx.append(tot2)
for r in (mx.max_row - 1, mx.max_row):
    for c in mx[r]:
        c.font, c.border = Font(bold=True), BOX
mx.cell(row=mx.max_row + 2, column=1, value="W = works here, Rv = reviews or approves, R = reads only. Blank = no access. Codes along the top are the personas; the Personas sheet names them.")

FPER = [p for p in PORDER if any(p in f["who"] for f in fields)]
sheet("Field policy",
      ["Screen", "Section", "Field", "What it holds", "Input", "Data type", "List of values", "Mandatory"] + [persona[p][1] for p in FPER],
      [(f["code"], f["section"], f["field"], f["what"], f["input"], f["dtype"], f["lov"] or "-", f["mandatory"] or "-")
       + tuple(FMODES[f["who"][p]] if p in f["who"] else ("Hidden" if p in scr_by_code[f["code"]]["who"] else "No access") for p in FPER)
       for f in fields],
      [11, 12, 24, 40, 16, 12, 22, 14] + [14] * len(FPER))

xlsx = OUT / "Deal_Studio_Scope_Register.xlsx"
wb.save(xlsx)

# ------------------------------------------------------------------ mapping doc
md = ["# Deal Studio scope: items to journeys and events", "",
      f"{len(items)} scope items, {len(uj)} journeys, {len(ev)} events. Built from the scope data; do not edit by hand.", ""]
for ws_name in WORKSTREAMS:
    md += [f"## {ws_name}", "", "| Item | What | Journeys | Events |", "|---|---|---|---|"]
    for i in items:
        if i["workstream"] != ws_name:
            continue
        js = ", ".join(f"{u} {ujx[u]['name']}" for u in split(i["uj"])) or "-"
        es = ", ".join(evx[e]["event"] for e in split(i["ev"])) or "-"
        md.append(f"| {i['id']} | {i['item']} | {js} | {es} |")
    md.append("")
md += ["## Journeys and the items that carry them", "", "| Journey | Items |", "|---|---|"]
md += [f"| {u['id']} {u['name']} | {', '.join(carried[u['id']])} |" for u in uj]
(OUT / "scope_mapping.md").write_text("\n".join(md) + "\n", encoding="utf-8")

# ------------------------------------------------------------------ team page
data = {
    "layers": [{"id": a, "name": b, "desc": c} for a, b, c in M.LAYERS],
    "l0": [{"id": a, "grp": b, "name": c if a != "PLT" else "Platform: engines, data, security, operations"} for a, b, c in M.L0],
    "personas": {p[0]: p[1] for p in M.PERSONAS},
    "consoles": {c[0]: c[1] for c in M.CONSOLES},
    "uj": [{**u, "source": plain(u["source"]), "items": carried[u["id"]]} for u in uj],
    "ev": [{**e, "rule": plain(e["rule"]), "items": raised[e["id"]]} for e in ev],
    "items": items,
    "entities": [{"g": g, "n": n, "w": w, "d": d} for g, n, w, s, d in M.ENTITIES],
    "lovs": [{"l": a, "v": b, "o": c, "s": d} for a, b, c, d, e in M.LOVS],
    "areas": [{"a": a, "e": b, "o": c} for a, b, c in M.CONFIG_AREAS],
    "waves": WAVES, "types": TYPES, "design": DESIGN, "workstreams": WORKSTREAMS,
    "pside": {p[0]: p[2] for p in M.PERSONAS},
    "porder": PORDER,
    "screens": [{"code": s["code"], "sid": s["sid"], "name": s["name"], "console": s["console"],
                 "who": {p: list(v) for p, v in s["who"].items()}} for s in screens],
    "fields": [{k: f[k] for k in ("code", "section", "field", "what", "mandatory")} | {"who": {p: FMODES[m] for p, m in f["who"].items()}}
               for f in fields],
}
css = CSS.read_text(encoding="utf-8")
page = (ROOT / "page_template.html").read_text(encoding="utf-8")
page = page.replace("/*SYMPHONY*/", css).replace("/*DATA*/", json.dumps(data, ensure_ascii=False).replace("</", "<\\/"))
(OUT / "Deal_Studio_Scope.html").write_text(page, encoding="utf-8")

print(f"OK  items={len(items)} journeys={len(uj)} events={len(ev)} entities={len(M.ENTITIES)} lists={len(M.LOVS)}")
print(f"    no-event items={sum(1 for i in items if i['ev'].strip() == '-')}  no-journey items={sum(1 for i in items if i['uj'].strip() == '-')}")
print("    by type:", dict(Counter(i['type'] for i in items)))
print("    by wave:", dict(sorted(Counter(i['wave'] for i in items).items())))
print("    by design:", dict(Counter(i['design'] for i in items)))
print("    by size:", dict(Counter(i['size'] for i in items)))
menu = Counter(p for s in screens for p, (m, _) in s["who"].items() if m != "Read")
print(f"    screens={len(screens)} field rules={len(fields)}  largest menus:", menu.most_common(5))
