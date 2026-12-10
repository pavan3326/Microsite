"""Build the inventory CSVs of the UX excellence assessment (writer W1-inventories).

Re-runnable, read-only on everything under work/ and evidence/. Run with:  python -I tools/build_inventories.py
Writes, at the assessment root:
  02_SOURCE_REQUIREMENTS_TRACEABILITY.csv
  03_SCREEN_INVENTORY.csv
  05_PERSONA_SCREEN_JOURNEY_MATRIX.csv
  06_JOURNEY_INVENTORY.csv
  30_ENVIRONMENT_EQUIVALENCE_REGISTER.csv
  31_ASSESSMENT_COVERAGE_MATRIX.csv

Rules carried from METHOD.md and the writer brief:
- Only final ids appear in outputs (UXF-, UXS-, UXR- when the backlog exists). Draft F-/S- ids found in any
  copied text are translated through work/RECON/id_map.json and RECON/strengths.json; PER keys PJ-nn become AS-JRN-0nn.
- Runtime facts come only from RUN-VISUAL, RUN-ROOM and RUN-CONFIRM files (isolated in-memory H2, synthetic data,
  dev server). Load times are dev-server figures, never production. Oracle was never exercised.
- Nothing is invented: where no source says something, the cell says "not tested" or "not recorded".
"""
import csv, json, re, sys
from collections import defaultdict, OrderedDict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
W = ROOT / "work"
UNMAPPED = set()


def rcsv(p):
    with open(p, encoding="utf-8", newline="") as fh:
        return list(csv.DictReader(fh))


def rjson(p):
    with open(p, encoding="utf-8") as fh:
        return json.load(fh)


def wcsv(name, header, rows):
    p = ROOT / name
    with open(p, "w", encoding="utf-8", newline="") as fh:
        wr = csv.writer(fh)
        wr.writerow(header)
        for r in rows:
            wr.writerow([sanitize(tr(str(r.get(h, "")))) for h in header])
    return p, len(rows)


# ---------------------------------------------------------------- id translation and hygiene
ID_MAP = rjson(W / "RECON/id_map.json")
FINDINGS = rjson(W / "RECON/findings.json")
STRENGTHS = rjson(W / "RECON/strengths.json")
SUMMARY = rjson(W / "RECON/summary.json")
S_MAP = {s["draft_id"]: s["id"] for s in STRENGTHS}
PJ_MAP = {f"PJ-{i:02d}": f"AS-JRN-{i:03d}" for i in range(1, 8)}
UXR_BY_UXF = defaultdict(list)
BACKLOG = ROOT / "20_UX_REMEDIATION_BACKLOG.csv"
if BACKLOG.exists():
    for r in rcsv(BACKLOG):
        rid = r.get("id") or r.get("uxr_id") or r.get("recommendation_id") or ""
        src = r.get("finding_ids") or " ".join(v for v in r.values() if v)
        for u in sorted(set(re.findall(r"UXF-\d{3}", src))):
            if rid.startswith("UXR-") and rid not in UXR_BY_UXF[u]:
                UXR_BY_UXF[u].append(rid)

DRAFT_RE = re.compile(r"\b([FS])-(RUN-VISUAL|RUN-ROOM|RUNC|DISC|BIZ|PER|ROOM|INT|DSY|A11Y|TECH|AI)-(\d{3})\b")


def tr(text):
    if not text:
        return text or ""

    def sub(m):
        key = m.group(0)
        if m.group(1) == "F" and key in ID_MAP:
            return ID_MAP[key]
        if m.group(1) == "S" and key in S_MAP:
            return S_MAP[key]
        UNMAPPED.add(key)
        return key
    text = DRAFT_RE.sub(sub, text)
    text = re.sub(r"\bPJ-0([1-7])\b", lambda m: PJ_MAP[m.group(0)], text)
    return text


def sanitize(v):
    v = "" if v is None else str(v)
    # Confidential: no database details in outputs (schema name appears in the TECH register).
    v = v.replace("schema MICROSITE", "the pilot schema").replace("on MICROSITE", "on the pilot schema").replace("MICROSITE", "the pilot schema")
    v = re.sub(r"127\.0\.0\.1:\d+", "the local H2 stack", v)
    v = v.replace("—", ", ").replace("–", "-")
    return v


def j(items, sep=" "):
    out = []
    for i in items:
        if i and i not in out:
            out.append(i)
    return sep.join(out)


SEV = ["UX-BLOCKER", "UX-HIGH", "UX-MEDIUM", "UX-LOW", "UX-FUTURE"]


def top_sev(uxfs):
    sevs = [FBY[u]["severity"] for u in uxfs if u in FBY]
    for s in SEV:
        if s in sevs:
            return s
    return ""


def uxf_sort(ids):
    return sorted(set(ids), key=lambda x: int(x.split("-")[1]))


def uxr_for(uxfs):
    return j([r for u in uxfs for r in UXR_BY_UXF.get(u, [])])


# ---------------------------------------------------------------- base inventories
SCREENS = rcsv(W / "DISC/screen_inventory.csv")
SCREEN_IDS = [s["screen_id"] for s in SCREENS]
SBY = {s["screen_id"]: s for s in SCREENS}
PERSONAS = rcsv(W / "seed_personas.csv")
PBY = {p["persona_id"]: p for p in PERSONAS}
CONSOLES = rcsv(W / "seed_consoles.csv")
JOURNEYS = rcsv(W / "seed_journeys.csv")
JBY = {x["journey_id"]: x for x in JOURNEYS}
SCOPE = rcsv(W / "seed_scope_items.csv")
COVSEED = rcsv(W / "DISC/coverage_seed.csv")
COV_SCREEN = {r["id"]: r for r in COVSEED if r["kind"] == "screen"}
COV_JRN = {r["id"]: r for r in COVSEED if r["kind"] == "journey"}
JRN_SCREENS = {k: v["screens"].split() for k, v in COV_JRN.items()}
PMATRIX = rcsv(W / "PER/persona_matrix.csv")
PMBY = {r["persona_id"]: r for r in PMATRIX}
PJ = rcsv(W / "PER/journey_complexity.csv")
TIMINGS = rcsv(W / "RUN-CONFIRM/journey_timings.csv")
CONFIRM = rcsv(W / "RUN-CONFIRM/confirmations.csv")
VIS = rcsv(W / "RUN-VISUAL/screen_runtime.csv")
ROOMRT = rcsv(W / "RUN-ROOM/room_runtime.csv")
REACH = rjson(ROOT / "evidence/runtime/i5_reachability.json")
TRACE = rcsv(W / "BIZ/requirement_traceability.csv")
ENVEQ = rcsv(W / "TECH/environment_equivalence.csv")
FBY = {f["id"]: f for f in FINDINGS}

# Findings use DS-GLB-01 / DR-GLB-01 for the boot shell; METHOD corrections name it DS-GLB-00 / DR-GLB-00.
SCREEN_ALIAS = {"DS-GLB-01": "DS-GLB-00", "DR-GLB-01": "DR-GLB-00"}


def fscreens(f):
    return [SCREEN_ALIAS.get(s, s) for s in f.get("screens", [])]


UXF_BY_SCREEN = defaultdict(list)
UXF_BY_JRN = defaultdict(list)
UXF_BY_PERSONA = defaultdict(list)
UXF_BY_PS = defaultdict(list)
for f in FINDINGS:
    for s in fscreens(f):
        UXF_BY_SCREEN[s].append(f["id"])
        for p in f.get("personas", []):
            UXF_BY_PS[(p, s)].append(f["id"])
    for jn in f.get("journeys", []):
        UXF_BY_JRN[jn].append(f["id"])
    for p in f.get("personas", []):
        UXF_BY_PERSONA[p].append(f["id"])

SCREEN_RE = re.compile(r"\b(?:DS-[A-Z]{3}-\d{2}|DR-ROOM-\d{2}|DR-GLB-\d{2}|AS-SCR-\d{3})\b")
UJ_RE = re.compile(r"\bUJ-[A-I]\d{2}\b")


def ws_of_draft(d):
    m = re.match(r"[FS]-(RUN-VISUAL|RUN-ROOM|RUNC|[A-Z0-9]+)-\d+", d)
    if not m:
        return ""
    return {"RUNC": "RUN-CONFIRM"}.get(m.group(1), m.group(1))


RUNTIME_WS = {"RUN-CONFIRM", "RUN-VISUAL", "RUN-ROOM"}

# Which static workstreams looked at a screen / journey: DISC inventory, PER matrix, findings and owned registers.
STATIC_WS_SCREEN = defaultdict(set)
STATIC_WS_JRN = defaultdict(set)
RUNTIME_WS_SCREEN = defaultdict(set)
for s in SCREEN_IDS:
    STATIC_WS_SCREEN[s].add("DISC")
for jid in JBY:
    STATIC_WS_JRN[jid].add("DISC")
for f in FINDINGS:
    wss = {f.get("workstream", "")} | {ws_of_draft(d) for d in f.get("merged_from", []) + [f.get("draft_id", "")]}
    for w in wss:
        if not w:
            continue
        # Runtime workstreams count as "runtime checked" only through their own runtime data, below.
        if w not in RUNTIME_WS:
            for s in fscreens(f):
                STATIC_WS_SCREEN[s].add(w)
        if w not in RUNTIME_WS:
            for jn in f.get("journeys", []):
                STATIC_WS_JRN[jn].add(w)
for p in PMATRIX:
    for col in ("edit_screens_work", "review_screens", "read_screens", "room_items"):
        for s in p[col].split():
            STATIC_WS_SCREEN[s].add("PER")
    for jn in p["documented_journeys"].split():
        STATIC_WS_JRN[jn].add("PER")
for r in PJ:
    for jn in r["seed_journeys"].split():
        STATIC_WS_JRN[jn].add("PER")
OWNED = {
    "BIZ": ["BIZ/requirement_traceability.csv"],
    "ROOM": ["ROOM/room_screen_review.csv"],
    "INT": ["INT/config_vs_standard.csv", "INT/simplification_register.csv"],
    "DSY": ["DSY/consistency_register.csv"],
    "A11Y": ["A11Y/a11y_checks.csv"],
    "TECH": ["TECH/test_assertion_review.csv"],
    "AI": ["AI/value_chain.csv"],
}
for ws, files in OWNED.items():
    for fn in files:
        for r in rcsv(W / fn):
            txt = " ".join(v for v in r.values() if v)
            txt = txt.replace("DR-GLB-00 (/invite)", "AS-SCR-001")
            for s in SCREEN_RE.findall(txt):
                STATIC_WS_SCREEN[SCREEN_ALIAS.get(s, s)].add(ws)
            for jn in UJ_RE.findall(txt):
                STATIC_WS_JRN[jn].add(ws)

WS_ORDER = ["DISC", "BIZ", "PER", "ROOM", "INT", "DSY", "A11Y", "TECH", "AI", "RUN-CONFIRM", "RUN-VISUAL", "RUN-ROOM"]


def ws_list(sset):
    return j([w for w in WS_ORDER if w in sset])


# ---------------------------------------------------------------- runtime facts (H2 only)
# RUN-CONFIRM: screens where actions were driven (not just loaded). Source: confirmations.csv, journey_timings.csv,
# RUN-CONFIRM/notes.md and the screenshot names in evidence/screenshots/run-confirm/.
RC_ACTIONS = OrderedDict([
    ("DS-STU-01", ("item 1 / J-RC-04: SEL created room RM-NEW-101", "evidence/screenshots/run-confirm/i1_stu01_step3_sel_1440_light.png")),
    ("DS-STU-02", ("item 1 / J-RC-04: SEL submitted, FAP approved and published (demo link only)", "evidence/screenshots/run-confirm/i1_stu02_approved_fap_1440_light.png")),
    ("DS-SEL-01", ("item 1: invite sent, landed in the seeded room, not the new one; item 8b: invite validation", "evidence/screenshots/run-confirm/i1_sel01_invite_sent_sel_1440_light.png")),
    ("AS-SCR-001", ("item 1: guest opened the personal link", "evidence/screenshots/run-confirm/i1_room_invite_open_testguest_1440_light.png")),
    ("DR-ROOM-01", ("item 1: guest landed on the seeded room home", "evidence/screenshots/run-confirm/i1_room_invite_open_testguest_1440_light.png")),
    ("DS-GLB-00", ("item 2: stored session made invalid; app stayed on the boot skeleton", "evidence/screenshots/run-confirm/i2_studio_corrupt_reload_sel_1440_light.png")),
    ("DR-GLB-00", ("item 2: stored guest session made invalid; app stayed on the boot skeleton", "evidence/screenshots/run-confirm/i2_room_corrupt_reload_pbe_1440_light.png")),
    ("DS-BID-04", ("item 4: bulk accept and Undo timing; J-RC-01: first answer approved", "evidence/screenshots/run-confirm/i4_undo_toast_fnl_1440_light.png")),
    ("DS-BID-05", ("item 4: bulk accept (an action inside DS-BID-04)", "evidence/screenshots/run-confirm/i4_bulk_dialog_fnl_1440_light.png")),
    ("DS-KNW-11", ("item 6: readiness check and fix link; J-RC-03: check run and line published", "evidence/screenshots/run-confirm/i6_knw11_after_fix_pla_1440_light.png")),
    ("DS-KNW-02", ("item 6: fix link opened with the line chosen; a batch was recorded", "evidence/screenshots/run-confirm/i6_knw02_corrected_pla_1440_light.png")),
    ("DS-ADM-11", ("item 6: line registration attempted; not completed (custom pickers closed by our script)", "evidence/screenshots/run-confirm/i6_adm11_register_dialog_adm_1440_light.png")),
    ("DR-ROOM-11", ("item 7: proposal accepted as sponsor; figure changed afterwards", "evidence/screenshots/run-confirm/i7_room11_after_change_psp_1440_light.png")),
    ("DR-ROOM-05", ("item 7: evaluator changed features after acceptance; item 8a: stale-version conflict", "evidence/screenshots/run-confirm/i8_conflict_room05_b_pbe_1440_light.png")),
    ("DR-ROOM-06", ("item 8b: validation errors on Your brand", "evidence/screenshots/run-confirm/i8_validation_room06_empty_name_pbe_1440_light.png")),
    ("DS-BID-01", ("J-RC-01 context: bid set-up wizard completed (28 clicks, 14 fields)", "evidence/screenshots/run-confirm/j1_bid01_step4_bid_1440_light.png")),
    ("DS-BID-02", ("J-RC-01: synthetic 3-line RFP imported", "evidence/screenshots/run-confirm/j1_timed_lines_created_bid_1440_light.png")),
    ("DS-BID-11", ("J-RC-02: readiness shown, FAP approved and locked", "evidence/screenshots/run-confirm/j2_bid11_after_fap_1440_light.png")),
])
RC_VIEWS = {
    "DS-LDR-01": "item 3: BUH opened by typed address (no menu entry)",
    "DS-LDR-02": "item 3: BUH opened by typed address (no menu entry)",
    "DS-LDR-03": "item 3: BUH opened by typed address (no menu entry)",
    "DS-HOM-01": "item 3 and item 5: Home used as crawl start",
}
for s in list(RC_ACTIONS) + list(RC_VIEWS):
    RUNTIME_WS_SCREEN[s].add("RUN-CONFIRM")

VIS_BY = defaultdict(list)
for r in VIS:
    VIS_BY[r["screen"]].append(r)
    RUNTIME_WS_SCREEN[r["screen"]].add("RUN-VISUAL")
ROOM_MAIN = defaultdict(list)
ROOM_EDGE = defaultdict(list)
for r in ROOMRT:
    if r["what_they_can_do"].startswith("Case"):
        ROOM_EDGE[r["screen"]].append(r)
    else:
        ROOM_MAIN[r["screen"]].append(r)
    if r["screen"] in SBY:
        RUNTIME_WS_SCREEN[r["screen"]].add("RUN-ROOM")


def cs(v):
    try:
        c, s = v.split("/")
        return int(c), int(s)
    except Exception:
        return 0, 0


def runtime_for_screen(sid):
    """Return dict of runtime columns for one screen from RUN-VISUAL (studio) or RUN-ROOM (room)."""
    d = dict(rt_source="", rt_personas="", loaded_ok="not tested", console_errors="", failed_calls="",
             axe_critical="", axe_serious="", overflow_390="not tested", dark_ok="not tested",
             load_ms_dev_server="", rt_notes="", evidence_screenshots="")
    if sid in VIS_BY:
        rows = VIS_BY[sid]
        d["rt_source"] = "RUN-VISUAL (studio sweep, H2)"
        d["rt_personas"] = j([r["persona"] for r in rows])
        d["loaded_ok"] = j([("yes" if r["loads ok"] == "yes" else f"no as {r['persona']}: {r['loads ok']}") +
                            (f" (as {r['persona']})" if len(rows) > 1 else "") for r in rows], "; ")
        d["console_errors"] = j([r["console errors"] for r in rows], "; ")
        d["failed_calls"] = j([r["failed calls"] for r in rows], "; ")
        d["axe_critical"] = j([r["axe critical"] for r in rows], "; ")
        d["axe_serious"] = j([r["axe serious"] for r in rows], "; ")
        d["overflow_390"] = j([r["overflow 390"] for r in rows], "; ")
        d["dark_ok"] = j([r["dark ok"] for r in rows], "; ")
        d["load_ms_dev_server"] = j([r["load ms"] for r in rows], "; ")
        d["rt_notes"] = j([r["notes"] for r in rows if r["notes"]], " | ")
        d["evidence_screenshots"] = j([r["evidence"] for r in rows], " | ")
        return d
    rows = ROOM_MAIN.get(sid, [])
    edge = ROOM_EDGE.get(sid, [])
    if not rows and not edge:
        return d
    d["rt_source"] = "RUN-ROOM (room sweep, H2)"
    if rows:
        d["rt_personas"] = j([r["persona"] for r in rows])
        ok = sum(1 for r in rows if r["loads_ok"] == "yes")
        d["loaded_ok"] = "yes" if ok == len(rows) else f"{ok} of {len(rows)} loads"
        d["loaded_ok"] += f" ({len(rows)} loads: 1440 and 390, light and dark)"
        d["console_errors"] = str(sum(int(r["console_errors"] or 0) for r in rows))
        fc = [r for r in rows if r["failed_calls"] not in ("0", "")]
        d["failed_calls"] = f"{len(fc)} of {len(rows)} loads logged an aborted session call during boot" if fc else "0"
        light = [r for r in rows if r["width"] == "1440" and r["theme"] == "light"]
        d["axe_critical"] = str(max(cs(r["axe_critical_serious"])[0] for r in light)) if light else ""
        d["axe_serious"] = str(max(cs(r["axe_critical_serious"])[1] for r in light)) if light else ""
        if sid == "DR-ROOM-07" and d["axe_serious"] != "0":
            d["axe_serious"] += " (RUN-ROOM rates this hit a false positive)"
        ph = [r for r in rows if r["width"] == "390"]
        d["overflow_390"] = ("yes" if any(r["overflow_390"] not in ("no", "n/a") for r in ph) else "no") if ph else "not tested"
        dark = [r for r in rows if r["theme"] == "dark"]
        if dark:
            issues = j([r["issues"] for r in rows])
            dserious = max(cs(r["axe_critical_serious"])[1] for r in dark)
            if "dark:" in issues:
                d["dark_ok"] = "no: " + issues.split("dark:")[1].split(";")[0].strip()
            elif dserious and sid != "DR-ROOM-07":
                d["dark_ok"] = f"no: axe serious {dserious} per load in dark"
            else:
                d["dark_ok"] = "yes"
        ms = sorted(int(r["load_ms_idle"]) for r in rows if r["load_ms_idle"])
        if ms:
            d["load_ms_dev_server"] = f"network idle {ms[0]} to {ms[-1]}"
        d["rt_notes"] = j([r["issues"] for r in rows if r["issues"]], " | ")
        d["evidence_screenshots"] = j([r["evidence"] for r in rows if r["width"] == "1440" and r["theme"] == "light"] +
                                      [r["evidence"] for r in rows if r["width"] == "390" and r["theme"] == "light"][:1] +
                                      [r["evidence"] for r in rows if r["theme"] == "dark"][:1], " | ")
    if edge:
        en = j([r["what_they_can_do"].split(":")[0].replace("Case ", "") + " as " + r["persona"] for r in edge if r["width"] == "1440"], "; ")
        d["rt_notes"] = j([d["rt_notes"], "Edge states loaded: " + en], " | ")
        if not rows:
            ok = sum(1 for r in edge if r["loads_ok"] == "yes")
            d["rt_personas"] = j([("signed out" if r["persona"] == "NONE" else r["persona"]) for r in edge])
            d["loaded_ok"] = f"yes ({ok} edge-state loads)" if ok == len(edge) else f"{ok} of {len(edge)} edge-state loads"
            d["console_errors"] = str(sum(int(r["console_errors"] or 0) for r in edge)) + " (expected 403/404 logs on invalid invites)" if sid == "AS-SCR-001" else str(sum(int(r["console_errors"] or 0) for r in edge))
            d["axe_critical"] = str(max(cs(r["axe_critical_serious"])[0] for r in edge))
            d["axe_serious"] = str(max(cs(r["axe_critical_serious"])[1] for r in edge))
            ph = [r for r in edge if r["width"] == "390"]
            d["overflow_390"] = ("yes" if any(r["overflow_390"] not in ("no", "n/a") for r in ph) else "no") if ph else "not tested"
            d["dark_ok"] = "not tested"
        d["evidence_screenshots"] = j([d["evidence_screenshots"]] + [r["evidence"] for r in edge if r["width"] == "1440"][:3], " | ")
    return d


def uxs_mentioning(sid):
    out = []
    for s in STRENGTHS:
        txt = " ".join([s.get("title", ""), s.get("why_keep", "")] + list(s.get("evidence", [])))
        if re.search(r"\b" + re.escape(sid) + r"\b", txt):
            out.append(s["id"])
    return out


# ================================================================= 03 SCREEN INVENTORY
def build_screens():
    header = ["screen_id", "app", "console", "console_name", "route", "component_file", "scope_item", "menu_label",
              "personas_modes", "menu_personas", "maturity", "maturity_basis", "runtime_status",
              "rt_source", "rt_personas", "loaded_ok", "console_errors", "failed_calls", "axe_critical", "axe_serious",
              "overflow_390", "dark_ok", "load_ms_dev_server", "evidence_screenshots", "runtime_actions_run_confirm",
              "rt_notes", "backing_endpoints", "mock_dev_demo", "mock_live", "stand_ins", "disc_notes",
              "planned_coverage_tier", "static_reviewed_by", "runtime_checked_by", "uxf_ids", "uxf_count",
              "highest_severity", "themes", "uxr_ids", "uxs_ids_mentioning"]
    cname = {c["console_id"]: c["name"] for c in CONSOLES}
    rows = []
    for s in SCREENS:
        sid = s["screen_id"]
        rt = runtime_for_screen(sid)
        uxfs = uxf_sort(UXF_BY_SCREEN.get(sid, []))
        act = RC_ACTIONS.get(sid)
        view = RC_VIEWS.get(sid)
        if act:
            status = "Actions driven at runtime on H2 (RUN-CONFIRM); see runtime_actions_run_confirm"
        elif rt["rt_source"]:
            status = "Rendered at runtime on H2, read-only (no save, approve or submit)"
        else:
            status = "Not run: static analysis only"
        if sid == "DR-ROOM-14":
            status = "Not built: the address shows the not-available page at runtime (RUN-ROOM)"
        if sid in ("DR-ROOM-15", "AS-SCR-002"):
            status = "Not routed: no runtime target"
        if sid == "DS-SBX-04":
            status += ". As PIT (its Work persona) it redirects to staff sign-in; as OPS it loads"
        themes = j([t for u in uxfs for t in FBY[u].get("themes", [])], "; ")
        rows.append(dict(
            screen_id=sid, app=s["app"], console=s["console"], console_name=cname.get(s["console"], "Global page"),
            route=s["route"], component_file=s["component_file"], scope_item=s["scope_item"], menu_label=s["menu_label"],
            personas_modes=s["personas_modes"], menu_personas=s["menu_personas"], maturity=s["maturity"],
            maturity_basis="DISC static classification. A page that renders is not a verified feature, so runtime did not change this column.",
            runtime_status=status, **rt,
            runtime_actions_run_confirm=j([act[0] if act else "", view or ""], "; "),
            backing_endpoints=s["backing_endpoints"], mock_dev_demo=s["mock_dev_demo"], mock_live=s["mock_live"],
            stand_ins=tr(s["stand_ins"]), disc_notes=tr(s["notes"]),
            planned_coverage_tier=COV_SCREEN.get(sid, {}).get("coverage_tier", ""),
            static_reviewed_by=ws_list(STATIC_WS_SCREEN[sid]), runtime_checked_by=ws_list(RUNTIME_WS_SCREEN[sid]),
            uxf_ids=j(uxfs), uxf_count=len(uxfs), highest_severity=top_sev(uxfs), themes=themes, uxr_ids=uxr_for(uxfs),
            uxs_ids_mentioning=j(uxs_mentioning(sid)),
        ))
        if act and not rt["evidence_screenshots"]:
            rows[-1]["evidence_screenshots"] = act[1]
        elif act:
            rows[-1]["evidence_screenshots"] += " | " + act[1]
    for r in rows:
        r["rt_notes"] = tr(r["rt_notes"])
    return wcsv("03_SCREEN_INVENTORY.csv", header, rows)


# ================================================================= 05 PERSONA x SCREEN x JOURNEY
CRAWL = {k.upper(): v for k, v in REACH["crawl"].items()}
REACH_VERDICT = {(v["persona"], v["screen"]): v for v in REACH["verdict"]}


def parse_modes(pm):
    out = OrderedDict()
    for tok in pm.split():
        if ":" in tok:
            p, m = tok.split(":", 1)
            out[p] = m
    return out


def reach(persona, sid, mode):
    """Reachability by clicking. Runtime crawl (RUN-CONFIRM item 5) where the persona was crawled, else PER static."""
    s = SBY[sid]
    route = s["route"]
    pm = PMBY.get(persona)
    static = "not tested"
    if pm:
        menu = set(pm["edit_screens_work"].split()) | set(pm["review_screens"].split())
        if sid in menu:
            static = "yes (menu)"
        elif sid in pm["read_reachable_by_link"].split():
            static = "yes (link from another screen)"
        elif sid in pm["read_unreachable_no_entry_point"].split():
            static = "no (no entry point)"
    # The crawl walked the studio app only, so it decides only for studio screens.
    if persona in CRAWL and s["app"] == "Studio" and route.startswith("/"):
        seen = CRAWL[persona]["seen"]
        if route in seen:
            v = "yes"
            basis = f"RUN-CONFIRM item 5 crawl from Home on H2 (depth {seen[route]['depth']})"
        else:
            v = "no"
            basis = f"RUN-CONFIRM item 5 crawl from Home on H2: not found in {CRAWL[persona]['pagesVisited']} pages visited"
            if sid in ("DS-BID-05", "DS-BID-07"):
                basis += ". This screen is a view or action inside DS-BID-04 with no page of its own, so a route crawl cannot see it; PER static says it is reached from DS-BID-04"
        return v, basis, static
    if static != "not tested":
        return static, "PER static link graph (persona_matrix.csv), not walked at runtime", static
    return "not tested", "", static


def build_matrix():
    header = ["persona_id", "persona_name", "persona_app", "screen_id", "screen_app", "console", "menu_label", "mode",
              "mode_source", "journeys", "reachable_by_click", "reachable_basis", "reachable_static_per",
              "rc_item5_sample", "loaded_at_runtime_as_persona", "runtime_note", "uxf_ids", "uxf_count", "highest_severity",
              "uxr_ids"]
    rows = []
    vis_pairs = {(r["persona"], r["screen"]): r for r in VIS}
    room_pairs = defaultdict(list)
    for r in ROOMRT:
        room_pairs[(r["persona"], r["screen"])].append(r)

    def journeys_for(p, sid):
        out = []
        for jid, scr in JRN_SCREENS.items():
            if sid in scr and p in [x.strip() for x in JBY[jid]["personas"].split(",")]:
                out.append(jid)
        pm = PMBY.get(p)
        if pm:
            for jid in pm["documented_journeys"].split():
                if sid in JRN_SCREENS.get(jid, []) and jid not in out:
                    out.append(jid)
        return out

    def add(p, sid, mode, mode_source, note=""):
        s = SBY[sid]
        rv, basis, static = reach(p, sid, mode) if p in PBY else ("not applicable", "", "")
        if sid in ("DR-ROOM-14", "DR-ROOM-15", "AS-SCR-002"):
            rv, basis = "no", "Not routed or not built (DISC); no route to click"
        if sid in ("DS-GLB-00", "DR-GLB-00", "AS-SCR-001", "DS-GLB-12", "DS-GLB-13", "DR-GLB-12", "DR-GLB-13", "DS-HOM-01"):
            if rv in ("not tested", "") or p == "ANY":
                rv, basis = "not applicable", "Entry or system page, reached by sign-in, invite link or redirect"
        if mode == "none" and rv == "not tested":
            rv, basis = "not applicable (no grant)", "Not granted in the policy"
        if sid == "DS-SBX-04" and p == "PIT":
            rv, basis = "no", "RUN-VISUAL: as PIT the route redirects to staff sign-in. PIT is a prospect persona and cannot sign in to the studio"
        v = REACH_VERDICT.get((p, sid))
        sample = ""
        if v:
            sample = "reachable" if v["reachableByLink"] else "not reachable"
            sample += f" ({v['pagesVisited']} pages crawled)"
        loaded = ""
        if (p, sid) in vis_pairs:
            r = vis_pairs[(p, sid)]
            loaded = "yes (RUN-VISUAL)" if r["loads ok"] == "yes" else f"no (RUN-VISUAL): {r['loads ok']}"
        elif room_pairs.get((p, sid)):
            rr = room_pairs[(p, sid)]
            if any(r["what_they_can_do"].startswith("Case notgranted") for r in rr):
                loaded = "shown the not-available page (RUN-ROOM, not granted)"
            elif any(r["what_they_can_do"].startswith("Case") for r in rr):
                loaded = "edge state loaded (RUN-ROOM)"
            else:
                loaded = f"yes (RUN-ROOM, {len(rr)} loads)"
        else:
            loaded = "not tested"
        if sid in RC_ACTIONS and p in RC_PERSONAS_BY_SCREEN.get(sid, ()):
            loaded = "actions driven (RUN-CONFIRM)" if loaded == "not tested" else j([loaded, "actions driven (RUN-CONFIRM)"], "; ")
        uxfs = uxf_sort(UXF_BY_PS.get((p, sid), []))
        rows.append(dict(persona_id=p, persona_name=PBY.get(p, {}).get("name", "Any visitor" if p == "ANY" else ""),
                         persona_app=PBY.get(p, {}).get("application", ""), screen_id=sid, screen_app=s["app"],
                         console=s["console"], menu_label=s["menu_label"], mode=mode, mode_source=mode_source,
                         journeys=j(journeys_for(p, sid)) if p in PBY else "", reachable_by_click=rv,
                         reachable_basis=basis, reachable_static_per=static, rc_item5_sample=sample,
                         loaded_at_runtime_as_persona=loaded, runtime_note=note, uxf_ids=j(uxfs), uxf_count=len(uxfs),
                         highest_severity=top_sev(uxfs), uxr_ids=uxr_for(uxfs)))

    studio_personas = [p["persona_id"] for p in PERSONAS if p["application"] == "Studio"]
    room_personas = ["PBE", "PSP", "PIT", "PPR"]
    seen_pairs = set()
    for s in SCREENS:
        sid = s["screen_id"]
        modes = parse_modes(s["personas_modes"])
        for p, m in modes.items():
            add(p, sid, m, "policy grant (DISC screen_inventory.csv)")
            seen_pairs.add((p, sid))
        if sid == "DS-HOM-01":
            for p in studio_personas:
                add(p, sid, "Home (every signed-in staff role)", "DISC screen_inventory.csv")
                seen_pairs.add((p, sid))
        elif sid == "DS-GLB-00":
            for p in studio_personas:
                add(p, sid, "Sign-in (demo)", "DISC screen_inventory.csv")
                seen_pairs.add((p, sid))
        elif sid in ("DR-GLB-00", "AS-SCR-001"):
            for p in room_personas:
                add(p, sid, "Sign-in (demo)" if sid == "DR-GLB-00" else "Invite link", "DISC screen_inventory.csv")
                seen_pairs.add((p, sid))
        elif sid in ("DS-GLB-12", "DS-GLB-13", "DR-GLB-12", "DR-GLB-13"):
            add("ANY", sid, "System page (any visitor)", "DISC screen_inventory.csv")
    # Mode none: pairs exercised at runtime without a grant (RUN-ROOM not-granted checks), or reached in the crawl.
    for r in ROOMRT:
        if r["what_they_can_do"].startswith("Case notgranted") and r["width"] == "1440":
            key = (r["persona"], r["screen"])
            if key not in seen_pairs and r["screen"] in SBY:
                add(r["persona"], r["screen"], "none", "RUN-ROOM not-granted check",
                    "Typed address shows 'This page isn't available to you' (H2)")
                seen_pairs.add(key)
    for p, c in CRAWL.items():
        for route in c["seen"]:
            for s in SCREENS:
                if s["app"] == "Studio" and s["route"] == route and (p, s["screen_id"]) not in seen_pairs and s["screen_id"] not in ("DS-HOM-01",):
                    add(p, s["screen_id"], "none", "reached in RUN-CONFIRM crawl without a policy grant")
                    seen_pairs.add((p, s["screen_id"]))
    # Personas with no screen at all still get one row so the matrix lists every persona.
    for p in PERSONAS:
        if not any(r["persona_id"] == p["persona_id"] for r in rows):
            rows.append(dict(persona_id=p["persona_id"], persona_name=p["name"], persona_app=p["application"],
                             screen_id="(none)", mode="none", mode_source="no screen grants this persona in the policy",
                             journeys=j([jid for jid, x in JBY.items() if p["persona_id"] in [y.strip() for y in x["personas"].split(",")]]),
                             reachable_by_click="not applicable", loaded_at_runtime_as_persona="not tested",
                             runtime_note="SYS acts through services, not screens. No workstream set out what SYS may do without a human (CHAL)." if p["persona_id"] == "SYS" else "",
                             uxf_ids=j(uxf_sort(UXF_BY_PERSONA.get(p["persona_id"], []))),
                             uxf_count=len(set(UXF_BY_PERSONA.get(p["persona_id"], [])))))
    return wcsv("05_PERSONA_SCREEN_JOURNEY_MATRIX.csv", header, rows)


# RUN-CONFIRM personas per acted screen (from confirmations.csv and journey_timings.csv).
RC_PERSONAS_BY_SCREEN = {
    "DS-STU-01": ("SEL",), "DS-STU-02": ("SEL", "FAP"), "DS-SEL-01": ("SEL",), "DR-ROOM-01": (),
    "DS-GLB-00": ("SEL",), "DR-GLB-00": ("PBE",), "DS-BID-04": ("FNL",), "DS-BID-05": ("FNL",),
    "DS-KNW-11": ("PLA", "PLP"), "DS-KNW-02": ("PLA",), "DS-ADM-11": ("ADM", "PLA"), "DR-ROOM-11": ("PSP",),
    "DR-ROOM-05": ("PBE",), "DR-ROOM-06": ("PBE",), "DS-BID-01": ("BID",), "DS-BID-02": ("BID",),
    "DS-BID-11": ("BID", "FAP"),
}


# ================================================================= 06 JOURNEY INVENTORY
# Runtime runs mapped to the documented journeys they exercised. Sources: confirmations.csv items, journey_timings.csv.
RUN_BY_UJ = defaultdict(list)
for uj, txt in [
    ("UJ-C01", "RUN-CONFIRM item 1 / J-RC-04: room created on DS-STU-01"),
    ("UJ-C02", "RUN-CONFIRM item 1 / J-RC-04: submitted and approved; ends at a demo link"),
    ("UJ-C03", "RUN-CONFIRM item 1: invite created in the seeded room, not the new one; RUN-ROOM: expired, revoked and unknown invite links"),
    ("UJ-C04", "RUN-CONFIRM item 1: new guest landed on the seeded room home; RUN-ROOM: home loaded for all four prospect personas"),
    ("UJ-C07", "RUN-CONFIRM item 8a: stale-version conflict on Choose features; item 7: change after acceptance"),
    ("UJ-C08", "RUN-CONFIRM item 8b: validation errors on Your brand"),
    ("UJ-D02", "RUN-CONFIRM J-RC-01 context: bid set-up (28 clicks, 14 fields, not on the clock)"),
    ("UJ-D03", "RUN-CONFIRM J-RC-01: RFP import timed"),
    ("UJ-D06", "RUN-CONFIRM J-RC-01: first answer approved; item 4: bulk accept and Undo timing"),
    ("UJ-D11", "RUN-CONFIRM J-RC-02: readiness checks shown 6 of 6"),
    ("UJ-D12", "RUN-CONFIRM J-RC-02: FAP approved and locked"),
    ("UJ-B13", "RUN-CONFIRM item 6 and J-RC-03: readiness check, fix link, publish"),
    ("UJ-B03", "RUN-CONFIRM item 6: fix link to Knowledge upload (DS-KNW-02 carries the batch; UJ-B03 screens differ)"),
    ("UJ-B01", "RUN-CONFIRM item 6: registration attempted on DS-ADM-11, not completed"),
    ("UJ-E01", "RUN-CONFIRM item 7: proposal accepted as sponsor in one click"),
    ("UJ-H01", "RUN-CONFIRM item 3: BUH opened DS-LDR-01 by typed address only (view, no actions)"),
]:
    RUN_BY_UJ[uj].append(txt)
DEEP_UJ = {"UJ-C01", "UJ-C02", "UJ-C03", "UJ-C04", "UJ-C07", "UJ-C08", "UJ-D02", "UJ-D03", "UJ-D06", "UJ-D11",
           "UJ-D12", "UJ-B13", "UJ-E01", "UJ-B01"}
TIMING_BY_UJ = defaultdict(list)
JRC_UJ = {"J-RC-01": ["UJ-D03", "UJ-D06"], "J-RC-02": ["UJ-D11", "UJ-D12"], "J-RC-03": ["UJ-B13"],
          "J-RC-04": ["UJ-C01", "UJ-C02"]}
JRC_ITEM_FINDINGS = {"J-RC-04": CONFIRM[0]["finding_ids"]}
for t in TIMINGS:
    for uj in JRC_UJ.get(t["journey"], []):
        TIMING_BY_UJ[uj].append(f"{t['journey']}: {t['measured_time']}")

# Brief section 23 journeys (the brief names all 36). Mapping to documented journeys is by name only and is
# this writer's judgement; no workstream validated it. "direct", "partial" or "none".
BRIEF = [
    ("BJ-01", "Marketing or partner lead creation", "UJ-I01 UJ-H05", "partial", "Partner deal registration and campaign rooms exist; no generic lead-creation journey is documented."),
    ("BJ-02", "Prospect qualification", "UJ-D01 UJ-C13", "partial", "Bid or no bid and work the deal carry qualification; no separate qualification journey."),
    ("BJ-03", "Demo planning and DDR", "", "none", "No documented journey for demo planning or a DDR."),
    ("BJ-04", "Quick Deal Room creation", "UJ-C01", "direct", ""),
    ("BJ-05", "Room generation and preview", "UJ-C01 UJ-C02", "direct", ""),
    ("BJ-06", "Room publication and invitation", "UJ-C02 UJ-C03", "direct", ""),
    ("BJ-07", "External customer onboarding", "UJ-C03 UJ-C04", "partial", "Read as the prospect team's first access. Post-win onboarding is UJ-G02 (not built)."),
    ("BJ-08", "Customer evaluation without RFP", "UJ-C04 UJ-C05 UJ-C07", "partial", ""),
    ("BJ-09", "Customer evaluation with RFP", "UJ-C06", "direct", ""),
    ("BJ-10", "Feature selection and scope refinement", "UJ-C07", "direct", ""),
    ("BJ-11", "Spatial Graph exploration", "", "none", "No documented journey names a Spatial Graph. The room capability map (DR-ROOM-03) is not the same thing."),
    ("BJ-12", "Scope-driven demonstration", "UJ-C14", "partial", "Nearest is a guided session on the prospect's behalf."),
    ("BJ-13", "Sandbox request and evaluation", "UJ-F01 UJ-F02 UJ-C11", "direct", ""),
    ("BJ-14", "Infrastructure configuration", "UJ-C09 UJ-B09", "direct", ""),
    ("BJ-15", "RFP import", "UJ-D03", "direct", ""),
    ("BJ-16", "AI-assisted requirement mapping", "UJ-D05", "direct", ""),
    ("BJ-17", "Expert clarification and response", "UJ-D06 UJ-D13", "partial", "Ask an expert sits inside Work the lines (DS-BID-06)."),
    ("BJ-18", "Product gap assessment", "UJ-D06 UJ-C06", "partial", "Fit per line and the room fit view; no separate gap-assessment journey."),
    ("BJ-19", "Product commitment approval", "UJ-D07", "direct", ""),
    ("BJ-20", "Technical sizing", "UJ-D09 UJ-B09", "partial", ""),
    ("BJ-21", "Commercial proposal generation", "UJ-E02 UJ-E04", "direct", ""),
    ("BJ-22", "Discount and margin exception approval", "UJ-E03", "direct", ""),
    ("BJ-23", "Proposal comparison", "", "none", "No documented journey compares proposals."),
    ("BJ-24", "Customer review and change request", "UJ-E01", "direct", ""),
    ("BJ-25", "Negotiation and legal review", "UJ-E04", "partial", "Contract papers by LEG; no negotiation journey."),
    ("BJ-26", "Customer acceptance", "UJ-E01 UJ-E05", "direct", ""),
    ("BJ-27", "Won deal closure", "UJ-E06", "direct", ""),
    ("BJ-28", "Lost, deferred and no-go closure", "UJ-E06 UJ-D01", "partial", "Deferred is not a documented outcome."),
    ("BJ-29", "Delivery handover", "UJ-G01", "direct", ""),
    ("BJ-30", "Knowledge release and content approval", "UJ-B03 UJ-B13 UJ-D14", "direct", ""),
    ("BJ-31", "Configuration release and rollback", "UJ-A10", "direct", ""),
    ("BJ-32", "Invitation expiry and access recovery", "UJ-C03", "direct", ""),
    ("BJ-33", "Multi-persona collaboration", "UJ-C17 UJ-C12 UJ-E07 UJ-E08 UJ-E09", "partial", "Cross-cutting; no single documented journey."),
    ("BJ-34", "Multi-product and regional scope switching", "UJ-I02 UJ-B12", "partial", ""),
    ("BJ-35", "Existing customer expansion", "UJ-G03", "direct", ""),
    ("BJ-36", "Partner-led pursuit", "UJ-I01", "direct", ""),
]

TIER_RANK = ["full", "deep runtime", "representative visual", "static only", "not covered"]
CHAL_NO_LOOK = {"UJ-A15", "UJ-B11", "UJ-H03", "UJ-H06"}


def screens_rendered(scr):
    return [s for s in scr if s in VIS_BY or s in ROOM_MAIN]


def uj_actual_tier(jid):
    scr = JRN_SCREENS.get(jid, [])
    if jid in DEEP_UJ:
        return "deep runtime"
    if screens_rendered(scr):
        return "representative visual"
    return "static only"


def impl_status(scr):
    if not scr:
        return "No carrying screen in the policy (static only)"
    return j([f"{s}: {SBY[s]['maturity']}" for s in scr if s in SBY], "; ")


def build_journeys():
    header = ["journey_id", "id_type", "name", "group", "personas", "screens", "documented_label", "source",
              "implementation_status", "runtime_exercised", "timing_measured", "planned_coverage_tier",
              "coverage_tier_actual", "static_reviewed_by", "heuristic_score_per", "maps_to", "mapping_confidence",
              "uxf_ids", "uxf_count", "highest_severity", "uxr_ids", "notes"]
    rows = []
    for x in JOURNEYS:
        jid = x["journey_id"]
        scr = JRN_SCREENS.get(jid, [])
        uxfs = uxf_sort(UXF_BY_JRN.get(jid, []))
        pj = [f"{PJ_MAP[r['journey_key']]} ({r['name']})" for r in PJ if jid in r["seed_journeys"].split()]
        bj = [b[0] for b in BRIEF if jid in b[2].split()]
        notes = []
        if not scr:
            notes.append("No screen carries this journey (DISC).")
        if jid in CHAL_NO_LOOK:
            notes.append("Challenge: no real static look by any workstream.")
        if jid in ("UJ-G02", "UJ-G03"):
            notes.append("Carrying screen not built (DR-ROOM-14 or 15); logged as future.")
        tier = uj_actual_tier(jid)
        if tier == "representative visual":
            notes.append("Screens rendered read-only at runtime; the journey itself was not driven.")
        rows.append(dict(journey_id=jid, id_type="documented (UJ)", name=x["name"], group=x["group"],
                         personas=x["personas"], screens=j(scr), documented_label=x["maturity_label"],
                         source=x["source"], implementation_status=impl_status(scr),
                         runtime_exercised=j(RUN_BY_UJ.get(jid, []), "; ") or ("screens rendered only" if tier == "representative visual" else "not tested"),
                         timing_measured=j(TIMING_BY_UJ.get(jid, []), "; ") or "not measured",
                         planned_coverage_tier=COV_JRN.get(jid, {}).get("coverage_tier", ""),
                         coverage_tier_actual=tier, static_reviewed_by=ws_list(STATIC_WS_JRN[jid]),
                         heuristic_score_per="", maps_to=j(pj + bj, "; "), mapping_confidence="",
                         uxf_ids=j(uxfs), uxf_count=len(uxfs), highest_severity=top_sev(uxfs), uxr_ids=uxr_for(uxfs),
                         notes=" ".join(notes)))
    # Discovered journeys: PER PJ-nn renamed AS-JRN-0nn.
    for r in PJ:
        aid = PJ_MAP[r["journey_key"]]
        ujs = r["seed_journeys"].split()
        uxfs = uxf_sort([u for jn in ujs for u in UXF_BY_JRN.get(jn, [])])
        scr = SCREEN_RE.findall(r["screens_crossed"])
        tiers = [uj_actual_tier(u) for u in ujs]
        best = min(tiers, key=TIER_RANK.index) if tiers else "static only"
        rows.append(dict(journey_id=aid, id_type="discovered (AS-JRN, from PER journey_complexity.csv row " + str(int(r["journey_key"][3:])) + ")", name=r["name"],
                         group="cross-journey", personas=r["personas"], screens=j(scr),
                         documented_label="", source="work/PER/journey_complexity.csv",
                         implementation_status=r["maturity"] + " (PER)",
                         runtime_exercised=j([t for u in ujs for t in RUN_BY_UJ.get(u, [])], "; ") or "not tested",
                         timing_measured=j([t for u in ujs for t in TIMING_BY_UJ.get(u, [])], "; ") or "not measured",
                         planned_coverage_tier="", coverage_tier_actual=best + " (best of its UJ journeys; the whole chain was not run end to end)",
                         static_reviewed_by="PER", heuristic_score_per=f"{r['heuristic_score']}; coverage {r['score_coverage']}",
                         maps_to=j(ujs), mapping_confidence="PER mapping",
                         uxf_ids=j(uxfs), uxf_count=len(uxfs), highest_severity=top_sev(uxfs), uxr_ids=uxr_for(uxfs),
                         notes=tr(f"Steps {r['step_count']}; screens {r['screen_count']}; required fields {r['required_field_count']}; handoffs {r['handoff_count']}; waits {r['wait_count']}. Breaks: {r['breaks_found']}. uxf_ids are the union over the mapped UJ journeys.")))
    # Timed or exploratory runtime journeys (RUN-CONFIRM local keys J-RC-nn).
    for t in TIMINGS:
        ujs = JRC_UJ.get(t["journey"], [])
        uxfs = uxf_sort([u for jn in ujs for u in UXF_BY_JRN.get(jn, [])] +
                        re.findall(r"UXF-\d{3}", tr(JRC_ITEM_FINDINGS.get(t["journey"], ""))))
        rows.append(dict(journey_id=t["journey"], id_type="runtime run (RUN-CONFIRM local key)", name=t["name"],
                         group="runtime", personas=t["personas"], screens="", documented_label="",
                         source="work/RUN-CONFIRM/journey_timings.csv", implementation_status="",
                         runtime_exercised=f"H2, synthetic data. Record {t['record']}. Steps: {t['steps']}",
                         timing_measured=f"{t['measured_time']}. Clicks {t['clicks']}; fields {t['fields']}; screens {t['screens']}. Machine time on a dev server, no human think time; not a production figure.",
                         planned_coverage_tier="", coverage_tier_actual="deep runtime",
                         static_reviewed_by="", heuristic_score_per="", maps_to=j(ujs), mapping_confidence="RUN-CONFIRM",
                         uxf_ids=j(uxfs), uxf_count=len(uxfs), highest_severity=top_sev(uxfs), uxr_ids=uxr_for(uxfs),
                         notes=tr(t["notes"]) + f" Evidence: {t['evidence']}"))
    # Brief journeys BJ-01..36 (named in the brief, section 23).
    for bid, name, ujs, conf, note in BRIEF:
        ul = ujs.split()
        uxfs = uxf_sort([u for jn in ul for u in UXF_BY_JRN.get(jn, [])])
        tiers = [uj_actual_tier(u) for u in ul]
        best = (min(tiers, key=TIER_RANK.index) + " (best of mapped UJ journeys)") if tiers else "not covered"
        rows.append(dict(journey_id=bid, id_type="brief journey (BJ)", name=name, group="brief section 23",
                         personas=j([p.strip() for u in ul for p in JBY[u]["personas"].split(",")]),
                         screens=j([s for u in ul for s in JRN_SCREENS.get(u, [])]), documented_label="",
                         source="Brief, section 23 (Phase 19), item " + str(int(bid[3:])),
                         implementation_status="see mapped UJ journeys" if ul else "No documented journey to map to",
                         runtime_exercised=j([t for u in ul for t in RUN_BY_UJ.get(u, [])], "; ") or "not tested",
                         timing_measured=j([t for u in ul for t in TIMING_BY_UJ.get(u, [])], "; ") or "not measured",
                         planned_coverage_tier="", coverage_tier_actual=best, static_reviewed_by="",
                         heuristic_score_per="", maps_to=j(ul), mapping_confidence=conf,
                         uxf_ids=j(uxfs), uxf_count=len(uxfs), highest_severity=top_sev(uxfs), uxr_ids=uxr_for(uxfs),
                         notes=j(["Mapping by name only, by the inventory writer; no workstream validated it. uxf_ids are the union over mapped UJ journeys.", note], " ")))
    return wcsv("06_JOURNEY_INVENTORY.csv", header, rows)


# ================================================================= 02 SOURCE REQUIREMENTS TRACEABILITY
def build_trace():
    header = ["record_type", "requirement_id", "requirement", "source_document", "source_paragraph", "console", "wave",
              "personas", "journeys", "screens", "documented_label", "implementation_maturity", "maturity_evidence",
              "gap_class", "uxf_ids", "uxf_ids_on_screens", "highest_severity", "uxr_ids", "related_ids", "note", "basis"]
    rows = []
    sc_to_req = defaultdict(list)
    for r in TRACE:
        for sc in re.findall(r"\bSC-[A-Z]\d{2}\b", " ".join([r["source_paragraph"], r["note"], r["requirement"]])):
            sc_to_req[sc].append(r["requirement_id"])
    for r in TRACE:
        direct = uxf_sort(re.findall(r"UXF-\d{3}", tr(r["finding_ref"])))
        scr = SCREEN_RE.findall(r["screens"])
        on_scr = uxf_sort([u for s in scr for u in UXF_BY_SCREEN.get(SCREEN_ALIAS.get(s, s), [])])
        rows.append(dict(record_type="requirement (BIZ)", requirement_id=r["requirement_id"], requirement=r["requirement"],
                         source_document=r["source_document"], source_paragraph=r["source_paragraph"],
                         personas=r["personas"], journeys=r["journeys"], screens=r["screens"],
                         implementation_maturity=r["implementation_maturity"], maturity_evidence=r["maturity_evidence"],
                         gap_class=r["gap_class"], uxf_ids=j(direct), uxf_ids_on_screens=j(on_scr),
                         highest_severity=top_sev(direct), uxr_ids=uxr_for(direct),
                         related_ids=j(re.findall(r"\bSC-[A-Z]\d{2}\b", r["source_paragraph"] + " " + r["note"])),
                         note=tr(r["note"]), basis="Documented requirement traced by BIZ (static analysis)"))
    scr_by_sc = defaultdict(list)
    for s in SCREENS:
        if s["scope_item"]:
            scr_by_sc[s["scope_item"]].append(s["screen_id"])
    for sc in SCOPE:
        sid = sc["scope_id"]
        cite = []
        for f in FINDINGS:
            txt = " ".join(str(f.get(k, "")) for k in ("source_requirement", "expected", "actual", "remediation", "title")) + " " + " ".join(f.get("evidence", []))
            if re.search(r"\b" + sid + r"\b", txt):
                cite.append(f["id"])
        cite = uxf_sort(cite)
        scr = scr_by_sc.get(sid, [])
        on_scr = uxf_sort([u for s in scr for u in UXF_BY_SCREEN.get(s, [])])
        rows.append(dict(record_type="scope item (seed register)", requirement_id=sid, requirement=sc["title"],
                         source_document="Scope register (work/seed_scope_items.csv)", source_paragraph=f"{sc['workstream']}; {sc['l0']}; type {sc['type']}; {sc['nb']}; size {sc['size']}",
                         console=sc["console"], wave=sc["wave"], personas=sc["personas"], journeys=sc["journeys"],
                         screens=j(scr), documented_label=sc["maturity"],
                         implementation_maturity=j([SBY[s]["maturity"] for s in scr], "; ") if scr else "No screen in the inventory carries this item; not assessed per screen",
                         maturity_evidence="DISC screen_inventory.csv" if scr else "",
                         uxf_ids=j(cite), uxf_ids_on_screens=j(on_scr), highest_severity=top_sev(cite or on_scr),
                         uxr_ids=uxr_for(cite), related_ids=j(sc_to_req.get(sid, [])),
                         note="", basis="Scope item from the documented register; maturity read from its screens (DISC, static). uxf_ids cite the item; uxf_ids_on_screens name its screens."))
    return wcsv("02_SOURCE_REQUIREMENTS_TRACEABILITY.csv", header, rows)


# ================================================================= 30 ENVIRONMENT EQUIVALENCE
def build_env():
    header = ["id", "record_type", "behaviour", "h2", "oracle", "difference", "risk", "evidence", "verification_needed",
              "assessment_status", "uxf_ids", "finding_count", "note"]
    rows = [dict(id="EE-00", record_type="rule", behaviour="How to read every runtime result in this assessment",
                 h2="All runtime work ran on an isolated in-memory H2 copy with synthetic data, behind Angular dev servers.",
                 oracle="Oracle was not exercised at all. No connection was made.",
                 difference="H2 results are not extrapolated to Oracle. Load times are dev-server measures, not production figures. Only the static comparison below exists.",
                 risk="", evidence="work/TECH/environment_equivalence.csv; work/RUN-VISUAL/notes.md; work/RUN-ROOM/notes.md; work/RUN-CONFIRM/notes.md",
                 verification_needed="Each Oracle row below names its own check.", assessment_status="Rule",
                 note="METHOD.md, environment classifications")]
    for r in ENVEQ:
        rows.append(dict(id=r["id"], record_type="H2 versus Oracle behaviour (TECH)", behaviour=r["behaviour"], h2=r["h2"],
                         oracle=r["oracle"], difference=r["difference"], risk=r["risk"], evidence=r["evidence"],
                         verification_needed=r["verification_needed"],
                         assessment_status="Static comparison only; Oracle side not verified", note=""))
    envs = OrderedDict()
    for f in FINDINGS:
        envs.setdefault(f["env"], []).append(f["id"])
    meaning = {
        "H2 only": "Observed at runtime on the isolated H2 copy. Holds for H2 with synthetic data; not shown for Oracle.",
        "Static analysis": "Read from code, configuration or tests. Not reproduced at runtime on either engine.",
        "Environment-dependent": "Outcome depends on the build or engine (production build, Oracle clock or keys). Needs checking in that environment.",
        "Oracle only": "Not used: no finding was verified on Oracle.",
        "Both": "Not used: no finding was verified on both engines.",
    }
    for i, (env, ids) in enumerate(envs.items(), 1):
        ids = uxf_sort(ids)
        rows.append(dict(id=f"EE-ENV-{i:02d}", record_type="finding environment category (RECON)", behaviour=env,
                         h2="", oracle="", difference=meaning.get(env, ""), risk="", evidence="work/RECON/findings.json; work/RECON/summary.json by_env",
                         verification_needed="", assessment_status=env, uxf_ids=j(ids), finding_count=len(ids),
                         note=f"summary.json by_env gives {SUMMARY['by_env'].get(env, 'n/a')}"))
    for k, i in (("Oracle only", 90), ("Both", 91)):
        if k not in envs:
            rows.append(dict(id=f"EE-ENV-{i}", record_type="finding environment category (RECON)", behaviour=k,
                             difference=meaning[k], assessment_status=k, finding_count=0, uxf_ids="",
                             evidence="work/RECON/summary.json by_env"))
    return wcsv("30_ENVIRONMENT_EQUIVALENCE_REGISTER.csv", header, rows)


# ================================================================= 31 ASSESSMENT COVERAGE MATRIX
def build_coverage():
    header = ["kind", "id", "name", "app", "planned_tier", "tier", "static_reviewed_by", "runtime_checked",
              "runtime_detail", "evidence", "uxf_count", "uxf_ids", "not_covered_or_limits"]
    rows = []
    allw = {w for s in STATIC_WS_SCREEN.values() for w in s}
    # Applications
    apps = [
        ("APP-01", "Deal Studio (studio app, internal)", "Studio",
         "deep runtime", "DISC DSY A11Y INT PER BIZ TECH AI", "yes",
         "RUN-VISUAL loaded 73 studio routes plus DS-SBX-04 again as OPS (74 loads) at 1440 and 390; dark on 20; keyboard on 8. RUN-CONFIRM drove 8 checks and 3 timed journeys.",
         "work/RUN-VISUAL/screen_runtime.csv; work/RUN-CONFIRM/confirmations.csv",
         "Forms behind add or edit buttons not opened in the sweep. No screen reader pass. No production build."),
        ("APP-02", "Deal Room (prospect room)", "Deal Room",
         "deep runtime", "DISC ROOM A11Y PER BIZ TECH AI", "yes",
         "RUN-ROOM loaded DR-ROOM-01 to 13 for every granted prospect persona (120 loads) plus 38 edge-state loads; keyboard walk of 5 pages. RUN-CONFIRM drove items 1, 2, 7 and 8.",
         "work/RUN-ROOM/room_runtime.csv; work/RUN-CONFIRM/confirmations.csv",
         "Room accessibility got less static depth than the studio (CHAL). No screen reader pass. DR-ROOM-14 and 15 not built."),
        ("APP-03", "API service (backend)", "API",
         "static only", "DISC TECH", "yes (indirectly)",
         "Served every runtime call on in-memory H2. 240 endpoints inventoried statically (DISC api_inventory.csv).",
         "work/DISC/api_inventory.csv; work/TECH/test_assertion_review.csv",
         "Oracle not exercised; static comparison only (30_ENVIRONMENT_EQUIVALENCE_REGISTER.csv). No load test."),
        ("APP-04", "Shared UI library (wc-ui)", "Library",
         "static only", "DSY A11Y", "yes (indirectly)",
         "Rendered inside both apps during the sweeps (shell, skip link, overlays).",
         "work/DSY/consistency_register.csv; work/A11Y/a11y_checks.csv", ""),
    ]
    for a in apps:
        rows.append(dict(kind="application", id=a[0], name=a[1], app=a[2], planned_tier="", tier=a[3],
                         static_reviewed_by=a[4], runtime_checked=a[5], runtime_detail=a[6], evidence=a[7],
                         not_covered_or_limits=a[8]))
    # Modules (consoles)
    for c in CONSOLES:
        scr = [s["screen_id"] for s in SCREENS if s["console"] == c["console_id"]]
        if c["console_id"] == "C00":
            scr = []
        rendered = screens_rendered(scr)
        acted = [s for s in scr if s in RC_ACTIONS]
        tier = "deep runtime" if acted else ("representative visual" if rendered else "static only")
        uxfs = uxf_sort([u for s in scr for u in UXF_BY_SCREEN.get(s, [])])
        ws = set()
        for s in scr:
            ws |= STATIC_WS_SCREEN[s]
        lim = ""
        if c["console_id"] == "C09":
            lim = "Enablement state machine: accessibility only (CHAL)."
        if c["console_id"] == "C10":
            lim = "Partner portal: accessibility only (CHAL)."
        if c["console_id"] == "C00":
            lim = "Services and engines with no screen; covered through findings on the screens they feed."
        rows.append(dict(kind="module (console)", id=c["console_id"], name=c["name"],
                         app={"External": "Deal Room" if c["console_id"] == "C01" else "Studio", "Internal": "Studio"}.get(c["side"], ""),
                         tier=tier, static_reviewed_by=ws_list(ws), runtime_checked="yes" if rendered else "no",
                         runtime_detail=f"{len(rendered)} of {len(scr)} screens rendered; actions driven on {len(acted)} ({j(acted)})" if scr else "",
                         evidence="03_SCREEN_INVENTORY.csv", uxf_count=len(uxfs), uxf_ids=j(uxfs), not_covered_or_limits=lim))
    rows.append(dict(kind="module (console)", id="GLOBAL", name="Global pages (sign-in, home, no-access, signed-out, invite)",
                     app="Both", tier="deep runtime", static_reviewed_by="DISC TECH A11Y ROOM",
                     runtime_checked="yes", runtime_detail="All global pages loaded; session expiry driven in RUN-CONFIRM item 2.",
                     evidence="03_SCREEN_INVENTORY.csv",
                     not_covered_or_limits="Studio DS-GLB-12 and DS-GLB-13 had no static finding (CHAL); RUN-VISUAL rendered both."))
    # Screens
    for s in SCREENS:
        sid = s["screen_id"]
        rendered = sid in VIS_BY or sid in ROOM_MAIN or sid in ROOM_EDGE
        if sid in RC_ACTIONS:
            tier = "deep runtime"
        elif sid in ("DR-ROOM-14", "DR-ROOM-15", "AS-SCR-002"):
            tier = "static only"
        elif rendered:
            tier = "representative visual"
        else:
            tier = "static only"
        det = []
        if sid in VIS_BY:
            det.append("RUN-VISUAL: rendered at 1440 and 390 as " + j([r["persona"] for r in VIS_BY[sid]]))
        if sid in ROOM_MAIN:
            det.append(f"RUN-ROOM: {len(ROOM_MAIN[sid])} loads as {j([r['persona'] for r in ROOM_MAIN[sid]])}")
        if sid in ROOM_EDGE:
            det.append(f"RUN-ROOM edge states: {len(ROOM_EDGE[sid])} loads")
        if sid in RC_ACTIONS:
            det.append("RUN-CONFIRM: " + RC_ACTIONS[sid][0])
        if sid in RC_VIEWS:
            det.append("RUN-CONFIRM: " + RC_VIEWS[sid])
        lim = []
        if sid in ("DS-ADM-02", "DS-GLB-12", "DS-GLB-13"):
            lim.append("Challenge: no finding from any static workstream.")
        if sid == "DR-ROOM-14":
            lim.append("Not built; typed address shows the not-available page.")
        if sid in ("DR-ROOM-15", "AS-SCR-002"):
            lim.append("Not routed; nothing to run.")
        if sid in VIS_BY and sid not in RC_ACTIONS:
            lim.append("Read-only render: actions and forms behind buttons not exercised.")
        uxfs = uxf_sort(UXF_BY_SCREEN.get(sid, []))
        ev = VIS_BY[sid][0]["evidence"].split(" | ")[0] if sid in VIS_BY else (
            ROOM_MAIN[sid][0]["evidence"] if sid in ROOM_MAIN else (ROOM_EDGE[sid][0]["evidence"] if sid in ROOM_EDGE else ""))
        if sid in RC_ACTIONS:
            ev = j([ev, RC_ACTIONS[sid][1]], " | ")
        rows.append(dict(kind="screen", id=sid, name=s["menu_label"] or s["route"], app=s["app"],
                         planned_tier=COV_SCREEN.get(sid, {}).get("coverage_tier", ""), tier=tier,
                         static_reviewed_by=ws_list(STATIC_WS_SCREEN[sid]), runtime_checked="yes" if (rendered or sid in RC_ACTIONS or sid in RC_VIEWS) else "no",
                         runtime_detail="; ".join(det), evidence=ev, uxf_count=len(uxfs), uxf_ids=j(uxfs),
                         not_covered_or_limits=" ".join(lim)))
    # Personas
    rt_personas = defaultdict(list)
    for r in VIS:
        if r["persona"] in PBY:
            rt_personas[r["persona"]].append("RUN-VISUAL")
    for r in ROOMRT:
        if r["persona"] in PBY:
            rt_personas[r["persona"]].append("RUN-ROOM")
    rc_drove = {"SEL": "items 1, 2, 5; J-RC-04", "FAP": "item 1; J-RC-02; J-RC-04", "BUH": "items 3, 5",
                "FNL": "items 4, 5; J-RC-01", "TEC": "item 4 (tab close), item 5", "BID": "J-RC-01; J-RC-02",
                "PLA": "items 5, 6; J-RC-03", "PLP": "item 6; J-RC-03", "ADM": "item 6 (registration not completed)",
                "OPS": "item 5", "PBE": "items 2, 7, 8a, 8b", "PSP": "item 7"}
    for p in PERSONAS:
        pid = p["persona_id"]
        rcs = rc_drove.get(pid, "")
        # BUH and OPS were only navigated (typed address, crawl); the rest drove actions.
        acted = pid in rc_drove and pid not in ("BUH", "OPS")
        tier = "deep runtime" if acted else ("representative visual" if (rt_personas.get(pid) or rcs) else "static only")
        lim = ""
        if pid == "SYS":
            tier = "not covered"
            lim = "No finding treats SYS as a persona; nobody set out what SYS may do without a human (CHAL). AI covered the behaviour."
        if pid == "EXC":
            lim = "Existing client screens DR-ROOM-14 and 15 not built; logged as future (CHAL)."
        uxfs = uxf_sort(UXF_BY_PERSONA.get(pid, []))
        rows.append(dict(kind="persona", id=pid, name=p["name"], app=p["application"], tier=tier,
                         static_reviewed_by=j(["PER"] + [w for w in WS_ORDER if w not in RUNTIME_WS and any(FBY[u].get("workstream") == w for u in uxfs)]),
                         runtime_checked="yes" if (rt_personas.get(pid) or rcs) else "no",
                         runtime_detail=j([("pages loaded: " + j(sorted(set(rt_personas[pid])))) if rt_personas.get(pid) else "",
                                           ("RUN-CONFIRM " + rcs) if rcs else ""], "; "),
                         evidence="work/PER/persona_matrix.csv" + ("; evidence/runtime/i5_reachability.json" if pid in CRAWL else ""),
                         uxf_count=len(uxfs), uxf_ids=j(uxfs), not_covered_or_limits=lim))
    # Journeys (documented, discovered, brief): read back from the journey inventory logic.
    for x in JOURNEYS:
        jid = x["journey_id"]
        tier = uj_actual_tier(jid)
        uxfs = uxf_sort(UXF_BY_JRN.get(jid, []))
        lim = []
        if jid in CHAL_NO_LOOK:
            lim.append("Challenge: no real static look by any workstream.")
        if not JRN_SCREENS.get(jid):
            lim.append("No carrying screen; assessed from documents and code only.")
        if tier == "representative visual":
            lim.append("Screens rendered only; the journey was not driven.")
        if JBY[jid]["group"] == "E" and jid in ("UJ-E07", "UJ-E08", "UJ-E09"):
            lim.append("Meetings and actions read through only (INT), per the challenge.")
        rows.append(dict(kind="journey", id=jid, name=x["name"], app="", planned_tier=COV_JRN.get(jid, {}).get("coverage_tier", ""),
                         tier=tier, static_reviewed_by=ws_list(STATIC_WS_JRN[jid]),
                         runtime_checked="yes" if tier != "static only" else "no",
                         runtime_detail=j(RUN_BY_UJ.get(jid, []) + TIMING_BY_UJ.get(jid, []), "; "),
                         evidence="06_JOURNEY_INVENTORY.csv", uxf_count=len(uxfs), uxf_ids=j(uxfs),
                         not_covered_or_limits=" ".join(lim)))
    for r in PJ:
        aid = PJ_MAP[r["journey_key"]]
        ujs = r["seed_journeys"].split()
        tiers = [uj_actual_tier(u) for u in ujs]
        rows.append(dict(kind="journey (discovered)", id=aid, name=r["name"], tier=min(tiers, key=TIER_RANK.index),
                         static_reviewed_by="PER", runtime_checked="partly",
                         runtime_detail="Parts run through its UJ journeys; never run end to end as one chain.",
                         evidence="work/PER/journey_complexity.csv", not_covered_or_limits="Heuristic score only, no user testing; visual hierarchy, accessibility and performance not scored (coverage 70 of 100)."))
    for bid, name, ujs, conf, note in BRIEF:
        ul = ujs.split()
        tiers = [uj_actual_tier(u) for u in ul]
        rows.append(dict(kind="journey (brief)", id=bid, name=name,
                         tier=min(tiers, key=TIER_RANK.index) if tiers else "not covered",
                         static_reviewed_by="", runtime_checked="see mapped UJ" if ul else "no",
                         runtime_detail=f"Mapped by name to {ujs} ({conf})" if ul else "",
                         evidence="06_JOURNEY_INVENTORY.csv",
                         not_covered_or_limits=j(["No workstream assessed brief journeys as such (CHAL); mapping is by name only.", note], " ")))
    # State machines (DISC state_machines.md)
    sms = [
        ("SM-00", "Objects kept twice (duplicates table)", "deep runtime", "DISC CHAL; theme TH-01", "yes", "RUN-CONFIRM item 1 showed the room pair unlinked; item 6 showed three product-line lists; item 7 the proposal pair.", ""),
        ("SM-01", "Bid (formal track)", "deep runtime", "DISC PER TECH", "yes", "J-RC-01 created lines; J-RC-02 moved OPEN to SUBMITTED and locked.", "Bid submission and kit: PER only (CHAL). Security-pack sub-sheets and LEG and SIZ four-eyes flows not traced beyond DISC's placeholder note."),
        ("SM-02", "Pursuit and deal room (quick track)", "deep runtime", "DISC ROOM BIZ AI PER", "yes", "RUN-CONFIRM item 1: draft to in review to published.", ""),
        ("SM-03", "Opportunity (P0 to P5)", "static only", "DISC BIZ PER", "no", "", "Stage moves not driven at runtime."),
        ("SM-04", "Commercial (desk document)", "representative visual", "DISC BIZ ROOM INT", "yes", "Desk screens rendered read-only; room proposal accepted in item 7.", "Desk approval chain not driven."),
        ("SM-05", "Sandbox (studio request)", "representative visual", "DISC BIZ AI ROOM", "yes", "Sandbox screens rendered read-only; room sandbox shows ready.", "Request and fulfil not driven."),
        ("SM-06", "Knowledge", "deep runtime", "DISC AI PER", "yes", "Item 6 and J-RC-03: readiness, fix, publish.", "Registration of a new line not completed."),
        ("SM-07", "Approvals and access (admin)", "representative visual", "DISC TECH A11Y", "yes", "Admin screens rendered read-only.", "Grant approve and revoke not driven."),
        ("SM-08", "Meetings and actions", "representative visual", "DISC INT", "yes", "Screens rendered read-only.", "Read through only (INT), per the challenge; transitions not driven."),
        ("SM-09", "Enablement and partner", "representative visual", "DISC A11Y", "yes", "Screens rendered read-only.", "Accessibility only (CHAL); key and partner-deal transitions not driven."),
        ("SM-10", "Identity and session", "deep runtime", "DISC TECH ROOM", "yes", "Item 2: invalid stored session; RUN-ROOM: expired, revoked and unknown invite tokens.", "Single sign-on is a placeholder; not testable."),
    ]
    for sm in sms:
        rows.append(dict(kind="state machine", id=sm[0], name=sm[1], tier=sm[2], static_reviewed_by=sm[3],
                         runtime_checked=sm[4], runtime_detail=sm[5], evidence="work/DISC/state_machines.md",
                         not_covered_or_limits=sm[6]))
    # Cross-cutting areas and the challenge's not-covered list.
    cross = [
        ("XC-01", "Oracle database path", "not covered", "TECH (static comparison)", "no", "", "Never connected. 20 behaviours compared statically; see 30_ENVIRONMENT_EQUIVALENCE_REGISTER.csv."),
        ("XC-02", "Production build performance", "not covered", "", "no", "Dev-server loads only (studio median 4,638 ms, room median 4,588 ms to network idle).", "Not production figures; no production build was run."),
        ("XC-03", "Screen reader behaviour", "not covered", "A11Y (static ARIA)", "no", "", "No NVDA or VoiceOver pass."),
        ("XC-04", "Keyboard", "representative visual", "A11Y", "yes", "Studio: first 25 Tab stops on 8 screens plus 4 overlays. Room: 5 pages, 70 Tab presses each.", "Not every screen walked."),
        ("XC-05", "Tablet widths", "not covered", "", "no", "", "Only 1440 and 390 px were rendered."),
        ("XC-06", "Right-to-left and languages", "static only", "A11Y DSY", "no", "", "No dir=rtl run."),
        ("XC-07", "Forms behind add or edit buttons", "not covered", "", "no", "", "Not opened in the read-only sweeps; their labels and contrast not measured."),
        ("XC-08", "Real user testing", "not covered", "", "no", "", "All persona and journey scores are heuristic."),
        ("XC-09", "AI at scale and real AI calls", "static only", "AI", "no", "", "No AI calls made, per METHOD."),
        ("XC-10", "Real invitations, email and notifications", "not covered", "", "no", "", "Not sent, per METHOD; the invite link was opened directly."),
        ("XC-11", "Brief journeys BJ-01 to 36", "static only", "", "partly", "", "No workstream assessed them; mapped by name in 06_JOURNEY_INVENTORY.csv (CHAL)."),
        ("XC-12", "Seed journeys with no real look (CHAL): UJ-A15, UJ-B11, UJ-H03, UJ-H06", "representative visual", "", "screens only", "Carrying screens rendered by RUN-VISUAL.", "Journeys themselves not assessed."),
        ("XC-13", "Persona SYS as an actor", "not covered", "AI (behaviour only)", "no", "", "CHAL."),
        ("XC-14", "Room accessibility depth", "representative visual", "A11Y ROOM", "yes", "RUN-ROOM axe on 120 loads, keyboard walk of 5 pages.", "Static A11Y focused on 34 legacy studio screens (CHAL)."),
    ]
    for x in cross:
        rows.append(dict(kind="cross-cutting", id=x[0], name=x[1], tier=x[2], static_reviewed_by=x[3],
                         runtime_checked=x[4], runtime_detail=x[5], evidence="work/CHAL/challenge.md; runtime notes",
                         not_covered_or_limits=x[6]))
    return wcsv("31_ASSESSMENT_COVERAGE_MATRIX.csv", header, rows)


if __name__ == "__main__":
    results = [build_trace(), build_screens(), build_matrix(), build_journeys(), build_env(), build_coverage()]
    for p, n in results:
        print(f"{p.name}: {n} rows")
    if UNMAPPED:
        print("Unmapped draft ids left in text:", sorted(UNMAPPED))
    print("Backlog present:", BACKLOG.exists(), "UXF with UXR:", len(UXR_BY_UXF))
