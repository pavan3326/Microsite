"""Build the machine-readable index and the evidence index of the UX excellence assessment (writer W8-index).

Run from anywhere with:   python -I tools/build_index.py
Read-only on work/, evidence/ and every deliverable. Writes only:
  assessment-index.json
  EVIDENCE_INDEX.md
  evidence/evidence-index.csv

Rules carried from METHOD.md and the writer brief:
- Only final ids (UXF-, UXS-, UXR-) appear. Draft F-/S- ids in copied text are translated through
  work/RECON/id_map.json and work/RECON/strengths.json. Any draft id that cannot be translated is
  listed in reconciliation_exceptions, never silently dropped.
- Every count in the counts block is computed from the collection it describes. The script stops
  with an error if the findings, severities, classes, environments, workstreams, strengths or theme
  members do not reconcile with work/RECON/summary.json, or if the register and RECON disagree.
- Every finding's screens, personas and journeys must exist in their collections, otherwise they are
  listed in reconciliation_exceptions.
- Runtime facts come only from the RUN workstreams (isolated in-memory H2 copy, synthetic data, dev
  servers). Oracle was never exercised. Nothing is invented: unknown cells say "not recorded".
"""
import csv
import json
import re
import sys
from collections import Counter, OrderedDict, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
W = ROOT / "work"
EV = ROOT / "evidence"
EXCEPTIONS = []


def fail(msg):
    sys.stderr.write("RECONCILIATION FAILURE: " + msg + "\n")
    sys.exit(1)


def rcsv(p):
    with open(p, encoding="utf-8", newline="") as fh:
        return list(csv.DictReader(fh))


def rjson(p):
    with open(p, encoding="utf-8") as fh:
        return json.load(fh)


def split_ids(v):
    return [t.strip() for t in re.split(r"[;,]", v or "") if t.strip()]


# ------------------------------------------------------------------ id translation
ID_MAP = rjson(W / "RECON/id_map.json")
RECON_F = rjson(W / "RECON/findings.json")
RECON_S = rjson(W / "RECON/strengths.json")
SUMMARY = rjson(W / "RECON/summary.json")
S_MAP = {s["draft_id"]: s["id"] for s in RECON_S if s.get("draft_id")}
DRAFT_RE = re.compile(r"\b([FS])-(RUN-VISUAL|RUN-ROOM|RUNC|DISC|BIZ|PER|ROOM|INT|DSY|A11Y|TECH|AI)-(\d{3})\b")
UNMAPPED = set()


def tr(text):
    if not isinstance(text, str) or not text:
        return text

    def sub(m):
        key = m.group(0)
        if m.group(1) == "F" and key in ID_MAP:
            return ID_MAP[key]
        if m.group(1) == "S" and key in S_MAP:
            return S_MAP[key]
        UNMAPPED.add(key)
        return key

    # Expand draft ranges and short forms before translating, so "F-TECH-001 to F-TECH-004" does not become
    # a misleading range of final ids, and "F-BIZ-001, -010" keeps both ids.
    def expand_range(m):
        a, b = int(m.group(3)), int(m.group(5))
        if m.group(2) != m.group(4) or b < a or b - a > 20:
            return m.group(0)
        return ", ".join("%s-%s-%03d" % (m.group(1), m.group(2), i) for i in range(a, b + 1))
    ws = r"(RUN-VISUAL|RUN-ROOM|RUNC|DISC|BIZ|PER|ROOM|INT|DSY|A11Y|TECH|AI)"
    text = re.sub(r"\b([FS])-" + ws + r"-(\d{3}) to [FS]-" + ws + r"-(\d{3})\b", expand_range, text)
    text = re.sub(r"\b([FS])-" + ws + r"-(\d{3})((?:,? (?:and )?-\d{3})+)",
                  lambda m: ", ".join(["%s-%s-%s" % (m.group(1), m.group(2), m.group(3))] +
                                      ["%s-%s-%s" % (m.group(1), m.group(2), n) for n in re.findall(r"-(\d{3})", m.group(4))]), text)
    text = DRAFT_RE.sub(sub, text)
    return re.sub(r"\bPJ-0?([1-7])\b", lambda m: "AS-JRN-%03d" % int(m.group(1)), text)


def trx(obj):
    if isinstance(obj, str):
        return tr(obj)
    if isinstance(obj, list):
        return [trx(x) for x in obj]
    if isinstance(obj, dict):
        return {k: trx(v) for k, v in obj.items()}
    return obj


def row_to_obj(r, list_fields=()):
    out = OrderedDict()
    for k, v in r.items():
        v = tr(v)
        out[k] = split_ids(v) if k in list_fields else v
    return out


# ------------------------------------------------------------------ sources
REG = rcsv(ROOT / "19_UX_FINDINGS_REGISTER.csv")
BACKLOG_P = ROOT / "20_UX_REMEDIATION_BACKLOG.csv"
BACKLOG = rcsv(BACKLOG_P) if BACKLOG_P.exists() else []
SCREENS = rcsv(ROOT / "03_SCREEN_INVENTORY.csv")
JOURNEYS = rcsv(ROOT / "06_JOURNEY_INVENTORY.csv")
MATRIX = rcsv(ROOT / "05_PERSONA_SCREEN_JOURNEY_MATRIX.csv")
REQS = rcsv(ROOT / "02_SOURCE_REQUIREMENTS_TRACEABILITY.csv")
SCORES = rcsv(ROOT / "11_SCREEN_WISE_UX_ASSESSMENT.csv")
COVER = rcsv(ROOT / "31_ASSESSMENT_COVERAGE_MATRIX.csv")
PERSONAS = rcsv(W / "seed_personas.csv")
PER_MATRIX = {r["persona_id"]: r for r in rcsv(W / "PER/persona_matrix.csv")}
CONSOLES = rcsv(W / "seed_consoles.csv")
EVENTS = rcsv(W / "seed_events.csv")
COMPONENTS = rcsv(W / "DSY/consistency_register.csv")
TESTS = rcsv(W / "TECH/test_assertion_review.csv")
CONFIRM = rcsv(W / "RUN-CONFIRM/confirmations.csv")
TIMINGS = rcsv(W / "RUN-CONFIRM/journey_timings.csv")

SCREEN_IDS = {r["screen_id"] for r in SCREENS}
PERSONA_IDS = {r["persona_id"] for r in PERSONAS}
JOURNEY_IDS = {r["journey_id"] for r in JOURNEYS}

# ------------------------------------------------------------------ repository
repository = OrderedDict([
    ("repo", "Deal Studio (studio app, prospect Deal Room, API service, shared UI library)"),
    ("branch", "master"),
    ("baseline_commit", "6c2a495d8147ffeef5604aa2cfb749295dcd426f"),
    ("assessed_date", "2026-12-10"),
    ("assessment_type", "Assessment only. No application code, configuration, schema or Git state was changed."),
    ("environment_notes", [
        "Runtime observation was made only on an isolated, disposable in-memory H2 copy with synthetic data, business date pinned at 11 Jan 2027. The demo stack was not touched.",
        "Studio and Deal Room ran on Angular development servers. Every load time is a dev-server measure, never a production figure. No production build was run.",
        "Oracle was not exercised. Only a static comparison of H2 and Oracle behaviour exists (work/TECH/environment_equivalence.csv, 30_ENVIRONMENT_EQUIVALENCE_REGISTER.csv).",
        "No real invitations, emails, notifications, sandbox provisioning or AI calls were made.",
        "Test counts were obtained by reading test files, not by running them (work/TECH/notes.md section 2).",
        "The knowledge readiness check (DS-KNW-11) was built on 10-Dec by the coordinator's own session. Its findings are reported like any other.",
        "Draft workstream ids were reconciled to final ids. Findings: UXF-nnn, strengths: UXS-nnn, recommendations: UXR-nnn.",
    ]),
    ("method", "METHOD.md"),
])

# ------------------------------------------------------------------ applications and modules
applications = []
modules = []
for r in COVER:
    if r["kind"] == "application":
        applications.append(OrderedDict([
            ("id", r["id"]), ("name", r["name"]), ("app", r["app"]), ("coverage_tier", r["tier"]),
            ("static_reviewed_by", r["static_reviewed_by"]), ("runtime_checked", r["runtime_checked"]),
            ("screen_count", sum(1 for s in SCREENS if s["app"] == r["app"])),
            ("uxf_ids", split_ids(tr(r["uxf_ids"]))), ("limits", tr(r["not_covered_or_limits"])),
            ("source", "31_ASSESSMENT_COVERAGE_MATRIX.csv")]))
cons_side = {c["console_id"]: c["side"] for c in CONSOLES}
for r in COVER:
    if r["kind"] == "module (console)":
        cid = r["id"]
        scr = sorted(s["screen_id"] for s in SCREENS if (s["console"] == cid) or (cid == "GLOBAL" and s["console"] == "none"))
        modules.append(OrderedDict([
            ("id", cid), ("name", r["name"]), ("app", r["app"]), ("side", cons_side.get(cid, "Both" if cid == "GLOBAL" else "")),
            ("screens", scr), ("screen_count", len(scr)), ("coverage_tier", r["tier"]),
            ("static_reviewed_by", r["static_reviewed_by"]), ("runtime_checked", r["runtime_checked"]),
            ("uxf_ids", split_ids(tr(r["uxf_ids"]))), ("limits", tr(r["not_covered_or_limits"])),
            ("source", "work/seed_consoles.csv; 31_ASSESSMENT_COVERAGE_MATRIX.csv")]))

# ------------------------------------------------------------------ findings (needed for back references)
recon_ids = [f["id"] for f in RECON_F]
reg_ids = [r["id"] for r in REG]
if sorted(recon_ids) != sorted(reg_ids):
    fail("19_UX_FINDINGS_REGISTER.csv ids differ from work/RECON/findings.json ids")
LIST_F = ("screens", "personas", "journeys", "evidence", "code_refs", "merged_from", "corroborated_by",
          "themes", "uxr_id", "runtime_evidence", "dependencies")
findings = []
for r in REG:
    o = row_to_obj(r, LIST_F)
    o["merged_from"] = split_ids(r["merged_from"])  # draft ids kept as provenance, not translated
    o["draft_id"] = r["draft_id"]
    o["uxr_ids"] = o.pop("uxr_id")
    o["source"] = "19_UX_FINDINGS_REGISTER.csv"
    findings.append(o)
F_BY = {f["id"]: f for f in findings}


def uxf_where(key, value):
    return sorted(f["id"] for f in findings if value in f[key])


# ------------------------------------------------------------------ personas and roles
personas = []
for p in PERSONAS:
    pm = PER_MATRIX.get(p["persona_id"], {})
    personas.append(OrderedDict([
        ("id", p["persona_id"]), ("name", p["name"]), ("application", p["application"]), ("group", p["group"]),
        ("responsibility", p["responsibility"]), ("sign_in_path", pm.get("sign_in_path", "not recorded")),
        ("rail_consoles", pm.get("rail_consoles", "not recorded")), ("landing_actual", pm.get("landing_actual", "not recorded")),
        ("landing_documented", pm.get("landing_documented", "not recorded")),
        ("screen_grants", sorted({m["screen_id"] for m in MATRIX if m["persona_id"] == p["persona_id"]})),
        ("documented_journeys", split_ids(pm.get("documented_journeys", ""))),
        ("needs_but_cannot_reach", tr(pm.get("needs_but_cannot_reach", ""))),
        ("reachable_but_should_not", tr(pm.get("reachable_but_should_not", ""))),
        ("uxf_ids", uxf_where("personas", p["persona_id"])),
        ("source", "work/seed_personas.csv; work/PER/persona_matrix.csv; 05_PERSONA_SCREEN_JOURNEY_MATRIX.csv")]))

MODE_MEANING = {
    "Work": "Persona can act on the screen (edit or submit).",
    "Review": "Persona approves, returns or signs off on the screen.",
    "Read": "Persona may only read the screen.",
    "Home (every signed-in staff role)": "Home page every signed-in staff role lands on.",
    "Sign-in (demo)": "Demo sign-in page.",
    "System page (any visitor)": "System page (no access, signed out, unknown route) any visitor may see.",
    "Invite link": "Prospect reaches the page through a personal invite link.",
    "none": "Screen exists but no persona is granted a mode.",
}
roles = []
mode_counter = Counter(m["mode"] for m in MATRIX)
for mode, n in mode_counter.most_common():
    rows = [m for m in MATRIX if m["mode"] == mode]
    roles.append(OrderedDict([
        ("id", "MODE-" + re.sub(r"[^A-Za-z]+", "-", mode).strip("-").upper()), ("access_mode", mode),
        ("meaning", MODE_MEANING.get(mode, "not recorded")), ("grant_rows", n),
        ("personas", sorted({m["persona_id"] for m in rows})), ("screens", sorted({m["screen_id"] for m in rows})),
        ("source", "05_PERSONA_SCREEN_JOURNEY_MATRIX.csv (mode column); generated screen policy")]))

# ------------------------------------------------------------------ screens, components, journeys
LIST_S = ("personas_modes", "menu_personas", "evidence_screenshots", "backing_endpoints", "uxf_ids", "uxr_ids",
          "uxs_ids_mentioning", "themes", "static_reviewed_by", "runtime_checked_by")
screens = []
for s in SCREENS:
    o = row_to_obj(s, LIST_S)
    o["id"] = o.pop("screen_id")
    o["source"] = "03_SCREEN_INVENTORY.csv"
    screens.append(o)

components = []
for i, c in enumerate(COMPONENTS, 1):
    o = row_to_obj(c)
    o["linked_ids"] = split_ids(tr(c["linked_ids"]))
    o = OrderedDict([("id", "CMP-%02d" % i)] + list(o.items()))
    o["uxf_ids"] = [x for x in o["linked_ids"] if x.startswith("UXF-")]
    o["source"] = "work/DSY/consistency_register.csv (local row key CMP-nn); full inventory in 13_DESIGN_SYSTEM_AUDIT.md"
    components.append(o)

LIST_J = ("personas", "screens", "uxf_ids", "uxr_ids", "maps_to", "static_reviewed_by")
journeys = []
for j in JOURNEYS:
    o = row_to_obj(j, LIST_J)
    o["id"] = o.pop("journey_id")
    o["source"] = "06_JOURNEY_INVENTORY.csv"
    journeys.append(o)

# ------------------------------------------------------------------ requirements, events
business_requirements = []
for r in REQS:
    o = row_to_obj(r, ("personas", "journeys", "screens", "uxf_ids", "uxf_ids_on_screens", "uxr_ids", "related_ids"))
    o["id"] = o.pop("requirement_id")
    o["source"] = "02_SOURCE_REQUIREMENTS_TRACEABILITY.csv"
    business_requirements.append(o)

business_events = []
for e in EVENTS:
    o = row_to_obj(e)
    o["id"] = o.pop("event_id")
    o["source"] = "work/seed_events.csv"
    business_events.append(o)

# ------------------------------------------------------------------ UX principles
DIMENSIONS = [("persona_relevance", "Persona relevance", 10), ("navigation", "Navigation", 10),
              ("task_completion", "Task completion and efficiency", 15), ("interaction_consistency", "Interaction consistency", 10),
              ("visual_hierarchy", "Visual hierarchy", 10), ("error_prevention", "Error prevention and recovery", 10),
              ("accessibility_responsiveness", "Accessibility and responsiveness", 10), ("performance", "Performance", 10),
              ("trust_governance", "Trust and governance clarity", 10), ("contextual_assistance", "Contextual assistance", 5)]
ux_principles = []
for i, (key, name, w) in enumerate(DIMENSIONS, 1):
    ux_principles.append(OrderedDict([("id", "UXP-D%02d" % i), ("type", "scoring dimension"), ("name", name),
                                      ("score_column", key), ("weight", w), ("source", "METHOD.md, Scoring")]))
pr = defaultdict(list)
for f in findings:
    if f["ux_principle"]:
        pr[f["ux_principle"]].append(f["id"])
for i, (text, ids) in enumerate(sorted(pr.items()), 1):
    ux_principles.append(OrderedDict([("id", "UXP-C%03d" % i), ("type", "principle cited by findings"), ("name", text),
                                      ("uxf_ids", sorted(ids)), ("source", "19_UX_FINDINGS_REGISTER.csv (ux_principle)")]))

# ------------------------------------------------------------------ tests
tnotes = (W / "TECH/notes.md").read_text(encoding="utf-8")


def grab(pattern, label):
    m = re.search(pattern, tnotes)
    if not m:
        fail("TECH notes no longer state " + label)
    return int(m.group(1).replace(",", ""))


test_summary = OrderedDict([
    ("basis", "Counted by reading test files, not by running them (work/TECH/notes.md section 2)."),
    ("api_test_files", grab(r"(\d+) test files, \d+ `@Test`", "API test files")),
    ("api_test_methods", grab(r"test files, (\d+) `@Test`", "API test methods")),
    ("api_test_database", "All API tests run on H2 (local profile). No automated test runs on Oracle."),
    ("ui_spec_files", grab(r"(\d+) spec files", "UI spec files")),
    ("ui_tests_approx", grab(r"about (\d+) tests", "UI tests")),
    ("ui_assertions", grab(r"([\d,]+) assertions", "UI assertions")),
    ("studio_and_room_spec_files", grab(r"own (\d+) files with", "studio and room spec files")),
    ("studio_and_room_tests", grab(r"files with (\d+) tests", "studio and room tests")),
    ("what_tests_prove", [tr(l.strip()[2:]).replace("**", "") for l in tnotes.split("## 2. Test evidence")[1].split("## 3.")[0].splitlines()
                          if l.strip().startswith("- **") and "API" not in l[:9] and "UI" not in l[:8] and "Other" not in l[:12]]),
    ("sampled_assertions_reviewed", len(TESTS)),
    ("source", "work/TECH/notes.md; work/TECH/test_assertion_review.csv"),
])
test_rows = []
for t in TESTS:
    o = row_to_obj(t, ("screens", "journeys"))
    o["id"] = "TST-" + o.pop("review_id") if not t["review_id"].startswith("TST") else o.pop("review_id")
    o["source"] = "work/TECH/test_assertion_review.csv"
    test_rows.append(o)
tests = OrderedDict([("summary", test_summary), ("sampled_assertions", test_rows)])

# ------------------------------------------------------------------ recommendations, scores, strengths
recommendations = []
for b in BACKLOG:
    o = row_to_obj(b, ("finding_ids", "screens", "journeys", "themes"))
    o["source"] = "20_UX_REMEDIATION_BACKLOG.csv"
    recommendations.append(o)
R_IDS = {r["id"] for r in recommendations}

scores = []
for s in SCORES:
    o = row_to_obj(s, ("uxf_ids",))
    o["id"] = "SCR-" + s["screen"]
    o["note"] = "Heuristic score from static review and H2 runtime. Not assessed dimensions are excluded; coverage_percent shows assessed weight."
    o["source"] = "11_SCREEN_WISE_UX_ASSESSMENT.csv"
    scores.append(o)

strengths = [OrderedDict([("id", s["id"]), ("title", tr(s["title"])), ("evidence", trx(s.get("evidence", []))),
                          ("why_keep", tr(s.get("why_keep", ""))), ("workstream", s.get("workstream", "")),
                          ("draft_id", s.get("draft_id", "")), ("source", "work/RECON/strengths.json")]) for s in RECON_S]

# ------------------------------------------------------------------ open decisions
open_decisions = []
for ws in ["DISC", "BIZ", "PER", "ROOM", "INT", "DSY", "A11Y", "TECH", "AI", "RUN-CONFIRM", "RUN-VISUAL", "RUN-ROOM"]:
    p = W / ws / "questions.json"
    if not p.exists():
        continue
    for q in rjson(p):
        q = trx(q)
        why = q.get("why_open") or q.get("why_it_matters") or q.get("why") or q.get("context") or ""
        rel = q.get("related") or []
        rel = rel if isinstance(rel, list) else split_ids(rel)
        ids = sorted(set(rel) | set(re.findall(r"UXF-\d{3}", json.dumps(q))))
        open_decisions.append(OrderedDict([
            ("id", q["id"]), ("workstream", ws), ("question", q.get("question", "")), ("why_it_matters", why),
            ("options", q.get("options", [])), ("uxf_ids", [i for i in ids if i.startswith("UXF-")]),
            ("note", "Workstream question key. 24_OPEN_DECISIONS_AND_QUESTIONS.md is the consolidated, curated list."),
            ("source", "work/%s/questions.json" % ws)]))

# ------------------------------------------------------------------ limitations
limitations = [
    OrderedDict([("id", "LIM-M01"), ("area", "Environment"), ("limitation", repository["environment_notes"][0]), ("source", "METHOD.md; work/RUN-*/notes.md")]),
    OrderedDict([("id", "LIM-M02"), ("area", "Performance"), ("limitation", repository["environment_notes"][1]), ("source", "work/RUN-VISUAL/notes.md; work/RUN-ROOM/notes.md")]),
    OrderedDict([("id", "LIM-M03"), ("area", "Oracle"), ("limitation", repository["environment_notes"][2]), ("source", "work/TECH/notes.md section 3")]),
    OrderedDict([("id", "LIM-M04"), ("area", "Side effects"), ("limitation", repository["environment_notes"][3]), ("source", "METHOD.md, Hard boundaries")]),
    OrderedDict([("id", "LIM-M05"), ("area", "Scores"), ("limitation", "All screen, persona and journey scores are heuristic. No real users were tested; 23_REAL_USER_USABILITY_TEST_PLAN.md proposes how to test them."), ("source", "31_ASSESSMENT_COVERAGE_MATRIX.csv XC-08")]),
]
n = 0
for r in COVER:
    if r["kind"] in ("cross-cutting", "application") and r["tier"] in ("not covered", "static only") and r["not_covered_or_limits"]:
        n += 1
        limitations.append(OrderedDict([("id", "LIM-C%02d" % n), ("area", r["name"]), ("tier", r["tier"]),
                                        ("limitation", tr(r["not_covered_or_limits"])), ("coverage_id", r["id"]),
                                        ("source", "31_ASSESSMENT_COVERAGE_MATRIX.csv")]))
LIMIT_SECTIONS = {"A11Y": "Notes on method and limits", "AI": "What we did not assess", "BIZ": "8. Limits",
                  "DISC": "Method and limits", "DSY": "What we did not check", "INT": "What we did not assess",
                  "PER": "5. What we did not assess", "ROOM": "What we did not assess", "RUN-ROOM": "Limits",
                  "RUN-VISUAL": "Things we could not settle", "TECH": "4. What we did not assess"}
for ws, head in LIMIT_SECTIONS.items():
    text = (W / ws / "notes.md").read_text(encoding="utf-8")
    m = re.search(r"^#+ " + re.escape(head) + r"\s*$(.*?)(?=^#+ |\Z)", text, re.M | re.S)
    if not m:
        EXCEPTIONS.append({"type": "limitation section not found", "workstream": ws, "heading": head})
        continue
    items = [l.strip()[2:].strip() for l in m.group(1).splitlines() if l.strip().startswith(("- ", "* "))]
    if not items:
        items = [p.strip().replace("\n", " ") for p in m.group(1).strip().split("\n\n") if p.strip()]
    for k, it in enumerate(items, 1):
        limitations.append(OrderedDict([("id", "LIM-%s-%02d" % (ws, k)), ("area", ws + " workstream"),
                                        ("limitation", tr(it)), ("source", "work/%s/notes.md (%s)" % (ws, head))]))

# ------------------------------------------------------------------ coverage
coverage_rows = []
for r in COVER:
    o = row_to_obj(r, ("uxf_ids", "static_reviewed_by"))
    o["source"] = "31_ASSESSMENT_COVERAGE_MATRIX.csv"
    coverage_rows.append(o)
coverage = OrderedDict([
    ("tier_meaning", OrderedDict([("deep runtime", "Driven at runtime on H2 with actions and checks"),
                                  ("representative visual", "Rendered on H2 and screenshotted; not every action driven"),
                                  ("static only", "Reviewed in code and documents only"),
                                  ("not covered", "Not assessed")])),
    ("by_kind_and_tier", OrderedDict(sorted(("%s | %s" % k, v) for k, v in Counter((r["kind"], r["tier"]) for r in COVER).items()))),
    ("rows", coverage_rows),
])

# ------------------------------------------------------------------ themes
themes = []
TH_DESC = {
    "TH-01": "Two stores per object. Rooms, opportunities, proposals and related records live in two separate stores. One data decision by the product owner unblocks several findings.",
    "TH-02": "Legacy page kits bypass shared components. Older local-kit screens re-implement controls the shared library already provides. One remediation programme fixes them together.",
}
for name, members in SUMMARY["themes"].items():
    tid = name.split()[0]
    tagged = sorted(f["id"] for f in findings if name in f["themes"])
    if sorted(members) != tagged:
        fail("theme %s members in RECON summary differ from findings tagged in the register" % tid)
    themes.append(OrderedDict([("id", tid), ("name", name[len(tid) + 1:]), ("description", TH_DESC.get(tid, "")),
                               ("uxf_ids", tagged), ("uxr_ids", sorted(r["id"] for r in recommendations if name in r["themes"])),
                               ("source", "work/RECON/summary.json; 19_UX_FINDINGS_REGISTER.csv; 20_UX_REMEDIATION_BACKLOG.csv")]))

# ------------------------------------------------------------------ evidence index
PREFIX_SCREEN = {}
for sid in SCREEN_IDS:
    m = re.match(r"(DS|DR)-([A-Z]+)-(\d+)$", sid)
    if m:
        PREFIX_SCREEN[(m.group(2).lower(), int(m.group(3)))] = PREFIX_SCREEN.get((m.group(2).lower(), int(m.group(3))), sid)
DIR_AREA = {"admin": "Admin and configuration (C11)", "deal-desk": "Deal desk console (C05)", "deal-studio": "Deal studio (C03)",
            "enablement": "Enablement hub (C09)", "global": "Global pages", "knowledge": "Knowledge and content studio (C08)",
            "leadership": "Leadership command centre (C06)", "partner": "Partner portal (C10)", "presales": "Presales workbench (C04)",
            "room": "Prospect deal room (C01) and room global pages", "run-confirm": "Runtime confirmation runs (cross-console)",
            "sales": "Sales lead workspace (C02)", "sandbox": "Sandbox console (C07)"}
JSON_DESC = {
    "accessibility/axe_room.json": ("RUN-ROOM", "axe-core violations for every built room page and prospect persona at 1440 and 390 px, light and dark (120 loads)."),
    "accessibility/axe_studio.json": ("RUN-VISUAL", "axe-core violations for the studio routes at 1440 light, the dark-theme runs, and extra field checks (placeholder-only names, small text, field border contrast)."),
    "accessibility/focus_question_box.json": ("RUN-ROOM", "Focus sequence and focus visibility on the room question box, light and dark."),
    "accessibility/keyboard_room.json": ("RUN-ROOM", "Keyboard walk of room pages: first Tab stop, skip link target, Tab stops and stops without a visible ring."),
    "accessibility/names_room.json": ("RUN-ROOM", "Accessible names of brand and sandbox inputs in the room."),
    "accessibility/skiplink_room.json": ("RUN-ROOM", "Skip link behaviour on room pages and help panel focus after Escape."),
    "performance/load_room.json": ("RUN-ROOM", "Dev-server load timings (DOMContentLoaded, network idle) for 120 room loads. Not production figures."),
    "performance/load_studio.json": ("RUN-VISUAL", "Dev-server load timings for the studio routes. Not production figures."),
    "runtime/i1_sel_storage.json": ("RUN-CONFIRM", "Item 1 quick room to guest: browser storage after the sales lead's run, used to read the generated room and link."),
    "runtime/i2_expired_session.json": ("RUN-CONFIRM", "Item 2 expired saved sign-in: studio and room behaviour with a corrupted or expired stored session."),
    "runtime/i2b_studio_signin_again.json": ("RUN-CONFIRM", "Item 2: the studio sign-in-again banner and what happens after pressing it."),
    "runtime/i3_buh_leadership.json": ("RUN-CONFIRM", "Item 3: BU head rail, Home text and the result of typing each Leadership URL."),
    "runtime/i4_undo_timing.json": ("RUN-CONFIRM", "Item 4 bulk accept undo window: event timeline of the toast, the bulk-approve request and the Undo press."),
    "runtime/i4b_tabclose_undo_window.json": ("RUN-CONFIRM", "Item 4: requests observed when the tab closes inside the undo window."),
    "runtime/i4c_inapp_leave_undo_window.json": ("RUN-CONFIRM", "Item 4: requests observed when leaving the page in-app inside the undo window."),
    "runtime/i5_reachability.json": ("RUN-CONFIRM", "Item 5: click-reachability crawl for 10 Read grants and the verdict for each."),
    "runtime/i6a_readiness.json": ("RUN-CONFIRM", "Item 6 readiness check: result per product line and the Knowledge upload controls."),
    "runtime/i6b_readiness_fix.json": ("RUN-CONFIRM", "Item 6: following the fix link, recording a corrected batch and re-running the check."),
    "runtime/i6d_register_line.json": ("RUN-CONFIRM", "Item 6: registering a line and how the readiness picker reflects it."),
    "runtime/i6f_core_plp.json": ("RUN-CONFIRM", "Item 6: readiness for the core line as the product line publisher."),
    "runtime/i7a_accept.json": ("RUN-CONFIRM", "Item 7 proposal accept as sponsor: dialog state, page after accept, and room choices afterwards."),
    "runtime/i7b_accepted_figure_after_change.json": ("RUN-CONFIRM", "Item 7: the accepted proposal figure after a room choice changed later."),
    "runtime/i8a_conflict_room_features.json": ("RUN-CONFIRM", "Item 8a stale-version conflict on room features between two browser contexts."),
    "runtime/i8b_conflict_timeline.json": ("RUN-CONFIRM", "Item 8a: toast and field timeline after the conflict."),
    "runtime/i8c_validation.json": ("RUN-CONFIRM", "Item 8b validation error: inline and toast feedback for invalid input, including an invalid invite."),
    "runtime/i8d_validation_brand.json": ("RUN-CONFIRM", "Item 8b: brand page validation for an empty name and a bad colour, and the restore."),
    "runtime/j1_timed.json": ("RUN-CONFIRM", "Timed journey J-RC-01, RFP import to first approved answer. Machine time on a dev server."),
    "runtime/j2_timed.json": ("RUN-CONFIRM", "Timed journey J-RC-02, bid readiness to submission. Machine time on a dev server."),
    "runtime/j3_timed.json": ("RUN-CONFIRM", "Timed journey J-RC-03, knowledge readiness to publish. Machine time on a dev server."),
    "runtime/keyboard_stress_studio.json": ("RUN-VISUAL", "Studio keyboard walk (first 25 Tab stops, skip link, overlays) and stress check (long names, big numbers)."),
    "runtime/rc_dark_390.json": ("RUN-CONFIRM", "Dark theme at 390 px on three screens (DS-STU-02, DR-ROOM-11, DS-BID-04)."),
    "runtime/room_edges.json": ("RUN-ROOM", "Room edge states: invite token cases, login, signed out, no access, unknown route, not-granted pages, unbuilt page."),
    "runtime/room_shell.json": ("RUN-ROOM", "Room shell: header buttons, help, user menu and where signed-out sign-in leads."),
    "runtime/room_sweep_all.json": ("RUN-ROOM", "Room sweep: 120 loads with load status, console errors and final URL."),
    "runtime/room4321.log": ("Coordinator (isolated H2 stack)", "Development server build and run log of the isolated Deal Room. No credentials."),
    "runtime/service8431.log": ("Coordinator (isolated H2 stack)", "Start-up and run log of the isolated API service on the in-memory H2 copy. No credentials."),
    "runtime/studio4320.log": ("Coordinator (isolated H2 stack)", "Development server build and run log of the isolated studio. No credentials."),
}
CONFIRM_ITEM = {}
for c in CONFIRM:
    m = re.match(r"(\d+)([a-z]?)", c["item"])
    if m:
        CONFIRM_ITEM.setdefault(m.group(1), set()).update(split_ids(tr(c["finding_ids"].replace(";", ","))))
EV_CITE = defaultdict(set)
for f in findings:
    blob = " ".join(json.dumps(v) if isinstance(v, list) else str(v) for v in f.values())
    for m in re.findall(r"evidence/[A-Za-z0-9_./-]+", blob):
        EV_CITE[m.rstrip(".")].add(f["id"])
for c in CONFIRM:
    for m in re.findall(r"evidence/[A-Za-z0-9_./-]+", c["evidence"]):
        EV_CITE[m.rstrip(".")].update(i for i in split_ids(tr(c["finding_ids"])) if i.startswith("UXF-"))
S_CITE = defaultdict(set)
for s in RECON_S:
    for m in re.findall(r"evidence/[A-Za-z0-9_./-]+", json.dumps(s)):
        S_CITE[m.rstrip(".")].add(s["id"])
TIMING_FOR = defaultdict(list)
for t in TIMINGS:
    for m in re.findall(r"evidence/[A-Za-z0-9_./-]+", t["evidence"]):
        TIMING_FOR[m.rstrip(".")].append(t["journey"])
RUNTIME_SCREEN = defaultdict(set)
for p, col in ((W / "RUN-VISUAL/screen_runtime.csv", "screen"), (W / "RUN-ROOM/room_runtime.csv", "screen")):
    for r in rcsv(p):
        for m in re.findall(r"evidence/[A-Za-z0-9_./-]+", r.get("evidence", "")):
            if r[col] in SCREEN_IDS:
                RUNTIME_SCREEN[m.rstrip(".")].add(r[col])


def screens_from_name(name):
    found = set(re.findall(r"(?:DS|DR)-[A-Z]{3,4}-\d{2}|AS-SCR-\d{3}", name)) & SCREEN_IDS
    for pre, num in re.findall(r"(?<![A-Za-z])([a-z]{3,4})-?(\d{2})(?=[_.-]|$)", name):
        sid = PREFIX_SCREEN.get((pre, int(num)))
        if sid:
            found.add(sid)
    return found


ITEM_SCREENS = {}
for c in CONFIRM:
    m = re.match(r"(\d+)", c["item"])
    if m:
        ITEM_SCREENS.setdefault("i" + m.group(1), set()).update(screens_from_name(c["steps"] + " " + c["observed"]))
for t in TIMINGS:
    m = re.match(r"J-RC-0?(\d+)", t["journey"])
    if m:
        ITEM_SCREENS["j" + m.group(1)] = screens_from_name(t["steps"])


def persona_from_name(stem):
    return sorted({t.upper() for t in stem.split("_") if t.upper() in PERSONA_IDS})


evidence = []
for p in sorted(EV.rglob("*")):
    if not p.is_file() or p.name == "evidence-index.csv":
        continue
    rel = p.relative_to(ROOT).as_posix()
    sub = p.relative_to(EV).as_posix()
    d = p.parent.relative_to(EV).as_posix()
    ext = p.suffix.lower()
    stem = p.stem
    scr = screens_from_name(p.name) | RUNTIME_SCREEN.get(rel, set())
    screen_basis = "file name or runtime table" if scr else ""
    if not scr and (d.endswith("run-confirm") or d == "runtime"):
        m = re.match(r"([ij])(\d+)", stem)
        if m and (m.group(1) + m.group(2)) in ITEM_SCREENS:
            scr = set(ITEM_SCREENS[m.group(1) + m.group(2)])
            screen_basis = "screens named in the RUN-CONFIRM item or timed journey" if scr else ""
    if not scr and ext == ".json":
        txt = p.read_text(encoding="utf-8", errors="replace")
        scr = set(re.findall(r"(?:DS|DR)-[A-Z]{3,4}-\d{2}|AS-SCR-\d{3}", txt)) & SCREEN_IDS
        screen_basis = "screen ids found inside the file" if scr else ""
    if ext == ".png":
        top = d.split("/")[-1]
        ftype = "screenshot"
        area = DIR_AREA.get(top, top)
        producer = {"room": "RUN-ROOM", "run-confirm": "RUN-CONFIRM"}.get(top, "RUN-VISUAL")
        toks = stem.split("_")
        width = next((t for t in toks if t in ("1440", "390")), "")
        theme = next((t for t in toks if t in ("light", "dark") or t.startswith("osdark")), "")
        pers = persona_from_name(stem)
        if "NONE" in toks or "anon" in toks:
            pers_txt = "no signed-in persona"
        else:
            pers_txt = "persona " + ", ".join(pers) if pers else "persona not stated in the file name"
        variant = [t for t in toks if t not in ("1440", "390", "light", "dark", "NONE", "anon") and t.upper() not in PERSONA_IDS
                   and not re.fullmatch(r"(?:DS|DR)-[A-Z]{3,4}-\d{2}|AS-SCR-\d{3}", t)]
        item = re.match(r"(i\d+[a-z]?|j\d+)$", toks[0]) if toks else None
        page = ", ".join(sorted(scr)) if screen_basis == "file name or runtime table" else "the page named in the file"
        what = "Screenshot of %s, %s%s%s" % (page, pers_txt,
                                              (", %s px" % width) if width else "", (", %s theme" % theme) if theme else "")
        if variant:
            what += "; state: " + " ".join(variant)
        if item and top == "run-confirm":
            what += " (runtime confirmation %s)" % ("journey " + item.group(1) if item.group(1).startswith("j") else "item " + item.group(1)[1:])
        what += ". H2 runtime, synthetic data."
    else:
        producer, what = JSON_DESC.get(sub, ("not recorded", "not recorded"))
        ftype = {".json": "runtime result (JSON)", ".log": "run log"}.get(ext, ext.lstrip("."))
        area = {"accessibility": "Accessibility", "performance": "Performance", "runtime": "Runtime behaviour"}.get(d, d)
        if sub not in JSON_DESC:
            EXCEPTIONS.append({"type": "evidence file without a description", "path": rel})
    uxf = set(EV_CITE.get(rel, set()))
    if ext == ".png" and d.endswith("run-confirm"):
        m = re.match(r"i(\d+)", stem)
        if m and m.group(1) in CONFIRM_ITEM:
            uxf |= {i for i in CONFIRM_ITEM[m.group(1)] if i.startswith("UXF-")}
    # Only for files about one to three screens; a sweep file over dozens of screens would list almost every finding.
    uxf_on_screen = sorted({f["id"] for f in findings for s in scr if s in f["screens"]}) if len(scr) <= 3 else []
    evidence.append(OrderedDict([
        ("id", "EV-" + re.sub(r"[^A-Za-z0-9]+", "-", sub).strip("-")), ("path", rel), ("directory", "evidence/" + d),
        ("type", ftype), ("area", area), ("what_it_shows", what), ("produced_by", producer),
        ("related_screens", sorted(scr)), ("screen_basis", screen_basis or "not derivable"), ("journeys", sorted(set(TIMING_FOR.get(rel, [])))),
        ("uxf_ids_citing", sorted(uxf)), ("uxs_ids_citing", sorted(S_CITE.get(rel, set()))),
        ("uxf_ids_on_related_screens", uxf_on_screen), ("bytes", p.stat().st_size)]))

for cited in sorted(set(EV_CITE) | set(S_CITE)):
    if not (ROOT / cited).exists():
        EXCEPTIONS.append({"type": "evidence path cited but not on disk", "path": cited,
                           "cited_by": sorted(EV_CITE.get(cited, set()) | S_CITE.get(cited, set()))})

# ------------------------------------------------------------------ deliverables
BRIEF = OrderedDict([
    ("00", "Executive summary: product understanding, maturity, strengths, risks, recommendations, readiness, limits, decisions."),
    ("01", "As-built application discovery: landscape, capability map, routes, modules, integrations, data flow, maturity."),
    ("02", "Source requirements traceability: requirements and strategic intent mapped to implementation evidence and gaps."),
    ("03", "Screen inventory: every screen, route, component, persona and implementation status."),
    ("04", "Persona experience assessment: landing, navigation, tasks, handoffs and usability per persona."),
    ("05", "Persona, screen and journey matrix: persona, screen, journey and action coverage."),
    ("06", "Journey inventory: documented, implemented and discovered journeys."),
    ("07", "End-to-end journey assessment: journey findings, interaction measurements, simplification."),
    ("08", "P0 to P5 business alignment: lifecycle, ownership, stage rules, governance, discrepancies."),
    ("09", "Strategic vision alignment: the 7 December briefing, the original Deal Room prototype and the sales vision."),
    ("10", "Information architecture assessment: navigation, menus, contextual navigation, discoverability."),
    ("11", "Screen-wise UX assessment: weighted screen scores, coverage, evidence and findings."),
    ("12", "Critical experience assessment: quick room, Deal Room, feature selection, RFP workbench, sandbox, proposal, commercial, approval, knowledge."),
    ("13", "Design system audit: Symphony consistency, components, tokens, hierarchy, debt."),
    ("14", "Accessibility audit: WCAG 2.2 AA criteria, automated evidence and manual checks."),
    ("15", "Responsive and i18n assessment: desktop, tablet, mobile, language, locale and RTL readiness."),
    ("16", "AI experience and trust audit: AI inventory, human control, evidence, transparency, safety, recovery."),
    ("17", "Performance and resilience: measured performance (dev server), environment, reliability, recoverability."),
    ("18", "Engagement and usability analytics: telemetry, engagement scoring, measurement improvements."),
    ("19", "UX findings register: master register of evidence-backed findings (UXF ids)."),
    ("20", "UX remediation backlog: prioritised recommendations (UXR ids) with root causes, acceptance criteria, complexity, dependencies, risk."),
    ("21", "UX excellence traceability matrix: each brief recommendation against capability, implementation, evidence, gap, action."),
    ("22", "Release readiness scorecard: product, application, module, persona and journey maturity with coverage and gates."),
    ("23", "Real-user usability test plan: participants, task scenarios, outcomes, measures, feedback."),
    ("24", "Open decisions and questions: material unresolved product-owner decisions only."),
    ("25", "Existing strengths and reuse: what to preserve and shared capabilities for remediation."),
    ("26", "Independent review handover: self-contained document for a reviewer without repository access."),
    ("27", "Complexity and friction analysis."),
    ("28", "Simplification and consolidation register."),
    ("29", "Configuration versus standardisation matrix."),
    ("30", "Environment equivalence register: H2 against Oracle, static comparison only."),
    ("31", "Assessment coverage matrix: what was covered, at which tier, and what was not."),
    ("33", "Automation value chain assessment."),
])
deliverables = []
present = {p.name[:2]: p for p in sorted(ROOT.glob("[0-3][0-9]_*")) if p.is_file()}
for num in sorted(set(BRIEF) | set(present)):
    p = present.get(num)
    purpose = BRIEF.get(num)
    if p is not None and p.suffix == ".md":
        first = next((l[2:].strip() for l in p.read_text(encoding="utf-8").splitlines() if l.startswith("# ")), "")
        if not purpose:
            purpose = first or "not recorded"
    deliverables.append(OrderedDict([("number", num), ("path", p.name if p else "not yet written"),
                                     ("exists", p is not None), ("purpose", purpose or "not recorded"),
                                     ("defined_by", "brief section 29" if num <= "26" else "assessment plan")]))
for name, purpose in [("EVIDENCE_INDEX.md", "Evidence index: every file under evidence/, grouped by directory."),
                      ("evidence/evidence-index.csv", "Evidence index as CSV, one row per evidence file."),
                      ("METHOD.md", "Shared method, ids, classifications, scoring and evidence rules, with the corrections after the challenge."),
                      ("assessment-index.json", "This machine-readable index."),
                      ("tools/build_index.py", "Script that rebuilds this index and the evidence index.")]:
    deliverables.append(OrderedDict([("number", ""), ("path", name), ("exists", True if name in ("EVIDENCE_INDEX.md", "evidence/evidence-index.csv", "assessment-index.json") else (ROOT / name).exists()),
                                     ("purpose", purpose), ("defined_by", "brief section 29 / 30" if "INDEX" in name.upper() or name.endswith(".json") else "assessment plan")]))
dash = sorted(list(ROOT.glob("*.html")) + list(ROOT.glob("dashboard/*.html")))
if dash:
    for d in dash:
        deliverables.append(OrderedDict([("number", ""), ("path", d.relative_to(ROOT).as_posix()), ("exists", True),
                                         ("purpose", "Self-contained HTML assessment dashboard for navigating findings, personas, screens, journeys, evidence and remediation priorities."),
                                         ("defined_by", "brief section 29")]))
else:
    deliverables.append(OrderedDict([("number", ""), ("path", "HTML assessment dashboard (not yet written)"), ("exists", False),
                                     ("purpose", "Self-contained HTML assessment dashboard for navigating findings, personas, screens, journeys, evidence and remediation priorities."),
                                     ("defined_by", "brief section 29")]))

# ------------------------------------------------------------------ reconciliation
for f in findings:
    for key, ids, coll in (("screens", SCREEN_IDS, "screens"), ("personas", PERSONA_IDS, "personas"), ("journeys", JOURNEY_IDS, "journeys")):
        for v in f[key]:
            if v not in ids:
                EXCEPTIONS.append({"type": "finding references id missing from collection", "finding": f["id"], "field": key, "value": v, "collection": coll})
    for u in f["uxr_ids"]:
        if R_IDS and u not in R_IDS:
            EXCEPTIONS.append({"type": "finding references unknown recommendation", "finding": f["id"], "value": u})
    if not f["evidence"] and not f["code_refs"]:
        EXCEPTIONS.append({"type": "finding has no evidence path or code reference", "finding": f["id"]})
for r in recommendations:
    for u in r["finding_ids"]:
        if u not in F_BY:
            EXCEPTIONS.append({"type": "recommendation references unknown finding", "recommendation": r["id"], "value": u})
for s in scores:
    if s["screen"] not in SCREEN_IDS:
        EXCEPTIONS.append({"type": "score for unknown screen", "screen": s["screen"]})
for s in screens:
    if s["id"] not in {x["screen"] for x in scores}:
        EXCEPTIONS.append({"type": "screen without a score row", "screen": s["id"]})
for k in sorted(UNMAPPED):
    EXCEPTIONS.append({"type": "draft id with no final id (left as written)", "value": k})

# counts computed from the collections
counts = OrderedDict([
    ("applications", len(applications)), ("modules", len(modules)), ("personas", len(personas)),
    ("roles_access_modes", len(roles)), ("persona_screen_grant_rows", sum(r["grant_rows"] for r in roles)),
    ("screens", len(screens)), ("screens_by_app", dict(Counter(s["app"] for s in screens))),
    ("components", len(components)), ("journeys", len(journeys)), ("journeys_by_id_type", dict(Counter(j["id_type"] for j in journeys))),
    ("business_requirements", len(business_requirements)), ("business_requirements_by_record_type", dict(Counter(r["record_type"] for r in business_requirements))),
    ("business_events", len(business_events)), ("ux_principles", len(ux_principles)),
    ("tests_sampled_assertions", len(test_rows)),
    ("findings", len(findings)), ("findings_by_severity", dict(Counter(f["severity"] for f in findings))),
    ("findings_by_class", dict(Counter(f["class"] for f in findings))), ("findings_by_env", dict(Counter(f["env"] for f in findings))),
    ("findings_by_workstream", dict(Counter(f["workstream"] for f in findings))),
    ("findings_runtime_checked", sum(1 for f in findings if f["runtime_verdict"])),
    ("findings_by_runtime_verdict", dict(Counter(f["runtime_verdict"] or "not runtime checked" for f in findings))),
    ("findings_by_challenge_verdict", dict(Counter(f["challenge_verdict"] or "none" for f in findings))),
    ("strengths", len(strengths)),
    ("recommendations", len(recommendations)), ("recommendations_by_priority", dict(Counter(r["priority"] for r in recommendations))),
    ("evidence_files", len(evidence)), ("evidence_by_type", dict(Counter(e["type"] for e in evidence))),
    ("evidence_by_directory", dict(sorted(Counter(e["directory"] for e in evidence).items()))),
    ("scores", len(scores)), ("open_decisions", len(open_decisions)), ("limitations", len(limitations)),
    ("coverage_rows", len(coverage_rows)), ("themes", len(themes)),
    ("theme_members", {t["id"]: len(t["uxf_ids"]) for t in themes}),
    ("deliverables_listed", len(deliverables)), ("deliverables_present", sum(1 for d in deliverables if d["exists"])),
])

checks = [("findings", counts["findings"], SUMMARY["final"]),
          ("findings_by_severity", counts["findings_by_severity"], SUMMARY["by_severity"]),
          ("findings_by_class", counts["findings_by_class"], SUMMARY["by_class"]),
          ("findings_by_env", counts["findings_by_env"], SUMMARY["by_env"]),
          ("findings_by_workstream", counts["findings_by_workstream"], SUMMARY["by_workstream"]),
          ("findings_runtime_checked", counts["findings_runtime_checked"], SUMMARY["runtime_checked"]),
          ("strengths", counts["strengths"], SUMMARY["strengths"]),
          ("screens vs 11 score rows", counts["screens"], counts["scores"]),
          ("screens vs DISC screen inventory", counts["screens"], len(rcsv(W / "DISC/screen_inventory.csv"))),
          ("personas vs seed", counts["personas"], len(PERSONAS)),
          ("persona-screen grant rows vs 05 matrix", counts["persona_screen_grant_rows"], len(MATRIX)),
          ("evidence files on disk", counts["evidence_files"], sum(1 for p in EV.rglob("*") if p.is_file() and p.name != "evidence-index.csv"))]
for name, got, want in checks:
    if got != want:
        fail("%s: index has %r, source has %r" % (name, got, want))
if BACKLOG:
    rec_from_findings = sorted({u for f in findings for u in f["uxr_ids"]})
    if sorted(R_IDS) != rec_from_findings:
        EXCEPTIONS.append({"type": "recommendations not referenced by any finding, or referenced but absent",
                           "only_in_backlog": sorted(R_IDS - set(rec_from_findings)),
                           "only_in_findings": sorted(set(rec_from_findings) - R_IDS)})

index = OrderedDict([
    ("title", "Deal Studio and Deal Room: as-built discovery, UX audit and experience excellence assessment index"),
    ("generated_by", "tools/build_index.py"),
    ("id_scheme", OrderedDict([("finding", "UXF-nnn"), ("strength", "UXS-nnn"), ("recommendation", "UXR-nnn"),
                               ("screen", "DS-XXX-nn, DR-ROOM-nn, DS-GLB-nn, DR-GLB-nn, DS-HOM-01, AS-SCR-nnn"),
                               ("persona", "role code, e.g. SEL (Sales lead)"), ("journey", "UJ-Xnn, BJ-nn, AS-JRN-nnn, J-RC-nn"),
                               ("event", "EV-XXX-nn"), ("local keys", "CMP-nn, UXP-, TST-, SCR-, LIM-, EV- are keys local to this index")])),
    ("repository", repository), ("applications", applications), ("modules", modules), ("personas", personas),
    ("roles", roles), ("screens", screens), ("components", components), ("journeys", journeys),
    ("business_requirements", business_requirements), ("business_events", business_events), ("ux_principles", ux_principles),
    ("tests", tests), ("findings", findings), ("strengths", strengths), ("recommendations", recommendations),
    ("evidence", evidence), ("scores", scores), ("open_decisions", open_decisions), ("limitations", limitations),
    ("coverage", coverage), ("themes", themes), ("deliverables", deliverables), ("counts", counts),
    ("reconciliation_checks", [OrderedDict([("check", n), ("index", g), ("source", w), ("ok", g == w)]) for n, g, w in checks]),
    ("reconciliation_exceptions", EXCEPTIONS),
])

# hygiene: no credentials or connection details in the output
blob = json.dumps(index, ensure_ascii=False)
for pat in (r"jdbc:", r"(?i)password\s*[:=]", r"(?i)secret\s*[:=]", r"local\.env", r"DB Details"):
    if re.search(pat, blob):
        fail("output would contain a forbidden pattern: " + pat)

with open(ROOT / "assessment-index.json", "w", encoding="utf-8", newline="\n") as fh:
    json.dump(index, fh, ensure_ascii=False, indent=1)

# ------------------------------------------------------------------ evidence index CSV and MD
EV_COLS = ["path", "directory", "type", "area", "what_it_shows", "produced_by", "related_screens", "screen_basis", "journeys",
           "uxf_ids_citing", "uxs_ids_citing", "uxf_ids_on_related_screens"]
with open(EV / "evidence-index.csv", "w", encoding="utf-8", newline="") as fh:
    wr = csv.writer(fh)
    wr.writerow(EV_COLS)
    for e in evidence:
        wr.writerow(["; ".join(e[c]) if isinstance(e[c], list) else e[c] for c in EV_COLS])

by_dir = defaultdict(list)
for e in evidence:
    by_dir[e["directory"]].append(e)
all_dirs = sorted({"evidence/" + p.relative_to(EV).as_posix() for p in EV.rglob("*") if p.is_dir()})
DIR_PURPOSE = {
    "evidence/accessibility": "Automated accessibility results (axe-core) and keyboard checks.",
    "evidence/performance": "Dev-server load timings. Not production figures.",
    "evidence/runtime": "Raw results of runtime confirmations, timed journeys, room sweeps and the isolated stack logs.",
    "evidence/screenshots": "Screenshots, one folder per console or run.",
    "evidence/component-analysis": "Empty. Component analysis is in 13_DESIGN_SYSTEM_AUDIT.md and work/DSY/consistency_register.csv.",
    "evidence/journey-tests": "Empty. Timed journey results are in evidence/runtime (j1 to j3) and 06_JOURNEY_INVENTORY.csv.",
    "evidence/source-traceability": "Empty. Source traceability is in 02_SOURCE_REQUIREMENTS_TRACEABILITY.csv.",
}
L = []
L.append("# Evidence index")
L.append("")
L.append("## Summary")
L.append("")
L.append("We list every file under `evidence/`: %d files in %d folders that hold files. Of these, %d are screenshots, %d are JSON runtime results and %d are run logs. "
         % (len(evidence), len(by_dir), counts["evidence_by_type"].get("screenshot", 0),
            counts["evidence_by_type"].get("runtime result (JSON)", 0), counts["evidence_by_type"].get("run log", 0)))
L.append("")
L.append("All of it comes from the isolated in-memory H2 copy with synthetic data, on development servers. Timings are dev-server measures, not production figures. Nothing here was taken on Oracle. Screenshots were taken at 1440 and 390 px only; tablet widths were not rendered.")
L.append("")
L.append("The same rows are in `evidence/evidence-index.csv`, and in the `evidence` collection of `assessment-index.json`. Both are rebuilt by `tools/build_index.py`.")
L.append("")
L.append("How to read the columns:")
L.append("")
L.append("| Column | Meaning |")
L.append("|---|---|")
L.append("| Produced by | The workstream whose scripts wrote the file. RUN-VISUAL: studio sweep. RUN-ROOM: room sweep. RUN-CONFIRM: targeted confirmations and timed journeys. |")
L.append("| Screens | Screen ids read from the file name or from the runtime table that cites the file. |")
L.append("| Findings citing | UXF ids whose evidence names this file, or the RUN-CONFIRM item the file belongs to. |")
L.append("| Findings on screen | (CSV only) every UXF id that lists one of the related screens, for files about one to three screens. Broader than Findings citing, for navigation. |")
L.append("")
L.append("## Files per folder")
L.append("")
L.append("| Folder | Files | Produced by | What it holds |")
L.append("|---|---|---|---|")
for d in all_dirs:
    es = by_dir.get(d, [])
    prod = ", ".join(sorted({e["produced_by"] for e in es})) or "none"
    purpose = DIR_PURPOSE.get(d) or ("Screenshots: " + DIR_AREA.get(d.split("/")[-1], d.split("/")[-1]) + "." if "/screenshots/" in d else "")
    L.append("| `%s` | %d | %s | %s |" % (d, len(es), prod, purpose))
L.append("")
for d in sorted(by_dir):
    es = by_dir[d]
    L.append("## %s (%d files)" % (d, len(es)))
    L.append("")
    if d.startswith("evidence/screenshots"):
        L.append("| File | Screens | Persona, width, theme, state | Findings citing |")
        L.append("|---|---|---|---|")
        for e in es:
            desc = e["what_it_shows"]
            m = re.match(r"Screenshot of [^,]*(?:, [A-Z]{2}-[A-Z]{3,4}-\d+)*, (.*?)\. H2 runtime, synthetic data\.$", desc)
            short = m.group(1) if m else desc
            L.append("| `%s` | %s | %s | %s |" % (Path(e["path"]).name, ", ".join(e["related_screens"]) or "none",
                                                short.replace("|", "/"), ", ".join(e["uxf_ids_citing"]) or "none"))
    else:
        L.append("| File | Type | What it shows | Produced by | Screens | Findings citing |")
        L.append("|---|---|---|---|---|---|")
        for e in es:
            L.append("| `%s` | %s | %s | %s | %s | %s |" % (Path(e["path"]).name, e["type"], e["what_it_shows"].replace("|", "/"),
                                                         e["produced_by"], ", ".join(e["related_screens"]) or "none",
                                                         ", ".join(e["uxf_ids_citing"]) or "none"))
    L.append("")
L.append("## What is not here")
L.append("")
L.append("- No Oracle evidence. The H2 against Oracle comparison is static only, in `30_ENVIRONMENT_EQUIVALENCE_REGISTER.csv`.")
L.append("- No production build timings and no load test.")
L.append("- No screen reader recordings. Keyboard and axe-core results are automated checks.")
L.append("- No evidence of real invitations, emails or AI calls. None were made.")
L.append("- Runtime scripts and their raw line-by-line outputs stay with each run workstream's scripts folder; they are not copied here.")
L.append("")
(ROOT / "EVIDENCE_INDEX.md").write_text("\n".join(L), encoding="utf-8")

print(json.dumps({"findings": counts["findings"], "recommendations": counts["recommendations"], "evidence_files": counts["evidence_files"],
                  "deliverables_present": counts["deliverables_present"], "deliverables_listed": counts["deliverables_listed"],
                  "exceptions": len(EXCEPTIONS), "exception_types": dict(Counter(e["type"] for e in EXCEPTIONS))}, indent=1))
