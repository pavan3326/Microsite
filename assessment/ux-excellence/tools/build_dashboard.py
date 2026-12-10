"""Build the self-contained HTML assessment dashboard (writer W9-dashboard).

Run from anywhere with:   python -I tools/build_dashboard.py
Reads:   assessment-index.json (every figure on the page)
         22_RELEASE_READINESS_SCORECARD.md (verdict wording only: release dimensions, gates,
         persona and critical-journey verdicts; no figure on the page is taken from it)
Writes:  dashboard/index.html

The page is one file: inline CSS, inline JS, the data embedded as JSON. No external fetch, no CDN,
no web font download (Lato is used if installed, with system fallbacks). Every count on the page is
computed in the browser from the embedded index, and counts that mirror the index "counts" block
carry a data-count-key attribute so the verification script can compare them to the JSON.
Evidence paths are shown as links only when the file exists under the assessment folder.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "dashboard" / "index.html"

ID_LIST_FIELDS = {
    "uxf_ids", "uxr_ids", "uxs_ids_mentioning", "personas_modes", "menu_personas",
    "static_reviewed_by", "runtime_checked_by", "documented_journeys", "finding_ids",
    "screens", "journeys", "personas", "maps_to", "corroborated_by", "merged_from",
    "related_screens", "uxf_ids_citing", "uxs_ids_citing", "uxf_ids_on_related_screens",
    "screen_grants", "themes",
}
PATH_LIST_FIELDS = {"evidence_screenshots", "backing_endpoints", "evidence", "runtime_evidence", "code_refs"}


def norm_list(field, v):
    if not isinstance(v, list):
        return v
    out = []
    for item in v:
        if not isinstance(item, str):
            out.append(item)
            continue
        if field in ID_LIST_FIELDS and field != "themes":
            parts = re.split(r"[\s|;,]+", item)
        elif field in PATH_LIST_FIELDS or field == "themes":
            parts = [p for p in re.split(r"\s+\|\s+|;\s+", item)]
        else:
            parts = [item]
        out.extend(p.strip() for p in parts if p.strip())
    return out


def norm_rows(rows):
    for r in rows:
        for k, v in list(r.items()):
            if isinstance(v, list):
                r[k] = norm_list(k, v)
    return rows


def linkable(path):
    """Return the relative path to link to if the file exists under ROOT, else ''."""
    if not isinstance(path, str):
        return ""
    p = path.split("#")[0].strip()
    p = re.sub(r":\d+(-\d+)?$", "", p)
    if not p or p.startswith("app/") or ".." in p:
        return ""
    try:
        f = ROOT / p
        if f.exists() and f.is_file():
            return p.replace("\\", "/")
    except OSError:
        return ""
    return ""


def md_table(text, heading_prefix):
    """Parse the first markdown table under the heading that starts with heading_prefix."""
    lines = text.splitlines()
    start = None
    for i, ln in enumerate(lines):
        if ln.startswith("## ") and ln[3:].startswith(heading_prefix):
            start = i
            break
    if start is None:
        return []
    rows = []
    header = None
    for ln in lines[start + 1:]:
        if ln.startswith("## "):
            break
        if not ln.startswith("|"):
            if rows or header:
                if header and rows:
                    break
            continue
        cells = [c.strip() for c in ln.strip().strip("|").split("|")]
        if header is None:
            header = cells
            continue
        if all(set(c) <= set("-: ") for c in cells):
            continue
        rows.append(dict(zip(header, [c.replace("**", "") for c in cells])))
    return rows


def first_clause(v):
    """Verdict wording only: the bold lead of a scorecard verdict cell."""
    return v.strip()


def main():
    idx = json.loads((ROOT / "assessment-index.json").read_text(encoding="utf-8"))
    sc_text = (ROOT / "22_RELEASE_READINESS_SCORECARD.md").read_text(encoding="utf-8")

    for key in ["applications", "modules", "personas", "screens", "journeys", "findings",
                "strengths", "recommendations", "evidence", "scores", "limitations", "themes"]:
        norm_rows(idx[key])
    norm_rows(idx["coverage"]["rows"])

    # Link targets: only files that exist under the assessment folder.
    links = {}

    def reg(p):
        lp = linkable(p)
        if lp:
            links[p] = lp

    for f in idx["findings"]:
        for p in f.get("evidence", []) + f.get("runtime_evidence", []):
            reg(p)
    for s in idx["screens"]:
        for p in s.get("evidence_screenshots", []):
            reg(p)
    for e in idx["evidence"]:
        reg(e["path"])
    for s in idx["strengths"]:
        for p in s.get("evidence", []):
            reg(p)

    deliverables = []
    for d in idx["deliverables"]:
        path = d["path"]
        exists = bool(linkable(path))
        if not exists and d.get("number"):
            # The index was written before some deliverables; look for the numbered file on disk now.
            hits = sorted(ROOT.glob(d["number"] + "_*"))
            if hits:
                path = hits[0].name
                exists = True
        if "dashboard" in path.lower():
            path, exists = "dashboard/index.html", True
        deliverables.append({"number": d.get("number", ""), "path": path, "exists": exists,
                             "purpose": d.get("purpose", "")})

    scorecard = {
        "release": [{"dimension": r.get("Dimension", ""), "verdict": first_clause(r.get("Verdict", ""))}
                    for r in md_table(sc_text, "7. Release verdicts")],
        "gates": [{"gate": r.get("Gate", ""), "target": r.get("Target", ""),
                   "status": r.get("Status today", ""), "closes": r.get("Closes with", "")}
                  for r in md_table(sc_text, "8. Release gates")],
        "journeys": [{"journey": r.get("Journey", ""), "runtime": r.get("Runtime", ""),
                      "verdict": r.get("Verdict", ""), "gate": r.get("Gate finding", "")}
                     for r in md_table(sc_text, "5. Critical journey readiness")],
        "personas": [],
    }
    for r in md_table(sc_text, "4. Persona readiness"):
        codes = re.findall(r"\b[A-Z]{3}\b", r.get("Persona", "").split(" prospect")[0])
        for c in codes:
            scorecard["personas"].append({"code": c, "verdict": r.get("Verdict", "")})

    data = {
        "title": idx["title"],
        "repository": idx["repository"],
        "applications": idx["applications"],
        "modules": idx["modules"],
        "personas": idx["personas"],
        "screens": idx["screens"],
        "journeys": idx["journeys"],
        "findings": [{k: v for k, v in f.items() if k not in ("draft_id", "merged_from")} for f in idx["findings"]],
        "strengths": [{"id": s["id"], "title": s["title"], "why_keep": s.get("why_keep", ""),
                       "workstream": s.get("workstream", ""), "evidence": s.get("evidence", [])}
                      for s in idx["strengths"]],
        "recommendations": idx["recommendations"],
        "evidence": idx["evidence"],
        "scores": idx["scores"],
        "limitations": idx["limitations"],
        "themes": idx["themes"],
        "coverage": {"tier_meaning": idx["coverage"]["tier_meaning"],
                     "by_kind_and_tier": idx["coverage"]["by_kind_and_tier"],
                     "rows": [{"kind": r["kind"], "id": r["id"], "tier": r["tier"]}
                              for r in idx["coverage"]["rows"]]},
        "dimensions": [u for u in idx["ux_principles"] if u.get("type") == "scoring dimension"],
        "counts": idx["counts"],
        "reconciliation_checks": [{"check": c["check"], "ok": c["ok"]} for c in idx["reconciliation_checks"]],
        "open_decisions_count": len(idx["open_decisions"]),
        "deliverables": deliverables,
        "scorecard": scorecard,
        "links": links,
    }
    blob = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    blob = blob.replace("</", "<\\/").replace("<!--", "<\\!--")

    html = TEMPLATE.replace("/*__DATA__*/", blob)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html, encoding="utf-8")
    print("wrote", OUT, len(html), "bytes;", len(links), "linkable evidence paths;",
          len(scorecard["release"]), "release rows;", len(scorecard["gates"]), "gates;",
          len(scorecard["journeys"]), "critical journeys;", len(scorecard["personas"]), "persona verdicts")
    if not scorecard["release"] or not scorecard["gates"]:
        sys.exit("scorecard tables not parsed")


TEMPLATE = r"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Deal Studio and Deal Room: UX assessment dashboard</title>
<style>
:root{
  --forest-950:#08261b;--forest-900:#0b3324;--forest-800:#104530;--forest-700:#14532d;--forest-600:#1d6b47;
  --aurum-300:#f0cf73;--aurum-400:#e3b341;--aurum-500:#c9971c;--aurum-600:#a67c12;--aurum-700:#7a5a0c;
  --slate-50:#f6f7f9;--slate-100:#eef1f4;--slate-200:#dde2e8;--slate-300:#c4ccd6;--slate-400:#94a1b2;
  --slate-500:#64748b;--slate-600:#475569;--slate-700:#334155;--slate-800:#1e293b;--slate-900:#0f172a;
  --radius:8px;--control:38px;--fs:14px;--fs-sm:12.5px;--fs-lg:16px;--fs-xl:20px;--fs-2xl:28px;
  --font:"Lato","Segoe UI",system-ui,-apple-system,"Helvetica Neue",Arial,sans-serif;
  --mono:ui-monospace,"Cascadia Mono",Consolas,"Liberation Mono",monospace;
  --s1:4px;--s2:8px;--s3:12px;--s4:16px;--s5:24px;--s6:32px;

  --bg:var(--slate-50);--surface:#fff;--surface-2:var(--slate-100);--text:var(--slate-800);
  --muted:var(--slate-600);--border:var(--slate-200);--border-strong:var(--slate-300);
  --link:var(--aurum-700);--focus:var(--aurum-500);--accent-bg:#fbf3dc;--accent-text:#5e4508;
  --header:linear-gradient(120deg,var(--forest-950) 0%,var(--forest-800) 48%,var(--forest-600) 100%);
  --shadow:0 1px 2px rgba(15,23,42,.06),0 4px 14px rgba(15,23,42,.06);
  --sev-blocker:#b42318;--sev-high:#c4430c;--sev-medium:#a77d00;--sev-low:#3f6488;--sev-future:#7a8797;
  --chip-blocker-bg:#fde4e2;--chip-blocker-fg:#86140f;--chip-high-bg:#fde9da;--chip-high-fg:#83310a;
  --chip-medium-bg:#fbf0c8;--chip-medium-fg:#5c4400;--chip-low-bg:#e1eaf4;--chip-low-fg:#1d3a58;
  --chip-future-bg:#e9edf1;--chip-future-fg:#36414f;--ok:#17703f;--ok-bg:#ddf2e4;--warn-bg:#fbf0c8;--warn-fg:#5c4400;
  --bad-bg:#fde4e2;--bad-fg:#86140f;--neutral-bg:#e9edf1;--neutral-fg:#36414f;
  --t-deep:#1d6b47;--t-visual:#6f9c84;--t-static:#c4ccd6;--t-none:#e8a39b;
}
[data-theme="dark"]{
  --bg:#0d141b;--surface:#151f29;--surface-2:#1b2733;--text:#e6ebf1;--muted:#a7b4c3;--border:#273644;
  --border-strong:#3a4b5c;--link:var(--aurum-300);--focus:var(--aurum-400);--accent-bg:#3a2e0f;--accent-text:#f6dc93;
  --header:linear-gradient(120deg,#051a12 0%,#0b3324 50%,#145035 100%);
  --shadow:0 1px 2px rgba(0,0,0,.4),0 4px 14px rgba(0,0,0,.3);
  --sev-blocker:#f0776b;--sev-high:#f29a5c;--sev-medium:#e3b341;--sev-low:#86aed4;--sev-future:#9aa7b6;
  --chip-blocker-bg:#4a1814;--chip-blocker-fg:#ffd2cc;--chip-high-bg:#4a2610;--chip-high-fg:#ffd9bd;
  --chip-medium-bg:#43360c;--chip-medium-fg:#f9e4a6;--chip-low-bg:#1c3348;--chip-low-fg:#cfe2f4;
  --chip-future-bg:#2a3542;--chip-future-fg:#d6dde5;--ok:#6fd39a;--ok-bg:#163b27;--warn-bg:#43360c;--warn-fg:#f9e4a6;
  --bad-bg:#4a1814;--bad-fg:#ffd2cc;--neutral-bg:#2a3542;--neutral-fg:#d6dde5;
  --t-deep:#3fa173;--t-visual:#2f6b4f;--t-static:#4b5b6c;--t-none:#a3524a;
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;font-family:var(--font);font-size:var(--fs);line-height:1.5;color:var(--text);background:var(--bg)}
a{color:var(--link)}
:focus-visible{outline:3px solid var(--focus);outline-offset:2px;border-radius:4px}
.skip{position:absolute;left:-999px;top:0;background:var(--surface);color:var(--text);padding:8px 12px;z-index:100}
.skip:focus{left:8px;top:8px}
header.top{background:var(--header);color:#fff}
.top-inner{max-width:1360px;margin:0 auto;padding:var(--s4) var(--s5) 0;display:flex;flex-wrap:wrap;gap:var(--s3) var(--s4);align-items:flex-start;justify-content:space-between}
.brand h1{margin:0;font-size:var(--fs-xl);font-weight:700;letter-spacing:.1px}
.brand p{margin:2px 0 0;color:#d5e6dc;font-size:var(--fs-sm)}
.top-actions{display:flex;gap:var(--s2);align-items:center}
.btn{height:var(--control);padding:0 14px;border-radius:var(--radius);border:1px solid var(--border-strong);background:var(--surface);color:var(--text);font:inherit;cursor:pointer;display:inline-flex;align-items:center;gap:6px}
.btn:hover{border-color:var(--aurum-500)}
.btn-ghost-light{background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.35);color:#fff}
.btn-ghost-light:hover{background:rgba(255,255,255,.16);border-color:var(--aurum-300)}
.btn-ghost-light:focus-visible{outline-color:var(--aurum-300)}
nav.tabs{max-width:1360px;margin:0 auto;padding:0 var(--s5);display:flex;gap:2px;overflow-x:auto;scrollbar-width:thin}
nav.tabs [role=tab]{flex:0 0 auto;height:42px;padding:0 14px;border:0;background:transparent;color:#d5e6dc;font:inherit;font-weight:700;cursor:pointer;border-bottom:3px solid transparent;border-radius:6px 6px 0 0}
nav.tabs [role=tab]:hover{color:#fff;background:rgba(255,255,255,.07)}
nav.tabs [role=tab][aria-selected=true]{color:#fff;border-bottom-color:var(--aurum-400);background:rgba(255,255,255,.1)}
nav.tabs [role=tab]:focus-visible{outline-color:var(--aurum-300);outline-offset:-3px}
main{max-width:1360px;margin:0 auto;padding:var(--s5)}
section[role=tabpanel]{display:none}
section[role=tabpanel].active{display:block}
h2{font-size:var(--fs-xl);margin:0 0 var(--s1)}
h3{font-size:var(--fs-lg);margin:0 0 var(--s3)}
.lede{color:var(--muted);margin:0 0 var(--s5);max-width:90ch}
.grid{display:grid;gap:var(--s4)}
.kpis{grid-template-columns:repeat(auto-fit,minmax(150px,1fr))}
.cols-2{grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))}
.cols-3{grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))}
.card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:var(--s4);box-shadow:var(--shadow);min-width:0}
.kpi .v{font-size:var(--fs-2xl);font-weight:700;line-height:1.1}
.kpi .l{color:var(--muted);font-size:var(--fs-sm)}
.kpi.accent{border-top:3px solid var(--aurum-500)}
.mt{margin-top:var(--s5)}
.muted{color:var(--muted)}
.small{font-size:var(--fs-sm)}
.chip{display:inline-flex;align-items:center;min-height:22px;padding:2px 8px;line-height:1.3;border-radius:11px;font-size:12px;font-weight:700;max-width:100%;overflow-wrap:anywhere;background:var(--neutral-bg);color:var(--neutral-fg)}
.sev-UX-BLOCKER{background:var(--chip-blocker-bg);color:var(--chip-blocker-fg)}
.sev-UX-HIGH{background:var(--chip-high-bg);color:var(--chip-high-fg)}
.sev-UX-MEDIUM{background:var(--chip-medium-bg);color:var(--chip-medium-fg)}
.sev-UX-LOW{background:var(--chip-low-bg);color:var(--chip-low-fg)}
.sev-UX-FUTURE{background:var(--chip-future-bg);color:var(--chip-future-fg)}
.chip.ok{background:var(--ok-bg);color:var(--ok)}
.chip.warn{background:var(--warn-bg);color:var(--warn-fg)}
.chip.bad{background:var(--bad-bg);color:var(--bad-fg)}
.chip.theme{background:var(--accent-bg);color:var(--accent-text)}
.bars{display:flex;flex-direction:column;gap:8px}
.bar{display:grid;grid-template-columns:minmax(90px,170px) 1fr 44px;gap:10px;align-items:center}
.bar .lab{font-size:var(--fs-sm);overflow-wrap:anywhere}
.bar .track{height:12px;background:var(--surface-2);border-radius:999px;overflow:hidden}
.bar .fill{display:block;height:100%;border-radius:999px;background:var(--forest-600)}
[data-theme="dark"] .bar .fill{background:var(--t-deep)}
.bar .num{text-align:right;font-variant-numeric:tabular-nums;font-weight:700}
.sevbar{display:flex;height:18px;border-radius:999px;overflow:hidden;margin:var(--s3) 0}
.sevbar span{display:block;height:100%}
.legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:var(--fs-sm)}
.legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}
.stack{display:flex;height:14px;border-radius:999px;overflow:hidden;background:var(--surface-2)}
.stack span{height:100%}
.covrow{display:grid;grid-template-columns:minmax(110px,180px) 1fr 40px;gap:10px;align-items:center;margin:6px 0}
.verdict{display:grid;grid-template-columns:minmax(120px,210px) 1fr;gap:10px;padding:10px 0;border-top:1px solid var(--border)}
.verdict:first-of-type{border-top:0}
.verdict .d{font-weight:700}
.toolbar{display:flex;flex-wrap:wrap;gap:var(--s2);align-items:center;margin-bottom:var(--s4)}
.toolbar input[type=search],.toolbar select{height:var(--control);border:1px solid var(--border-strong);border-radius:var(--radius);background:var(--surface);color:var(--text);font:inherit;padding:0 10px;min-width:0}
.toolbar input[type=search]{flex:1 1 240px}
.toolbar select{flex:0 1 170px}
.toolbar label.vh,.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.count-line{color:var(--muted);font-size:var(--fs-sm);margin:0 0 var(--s2)}
.list{display:flex;flex-direction:column;border:1px solid var(--border);border-radius:var(--radius);overflow:hidden;background:var(--surface)}
.list .head,.list .row{display:grid;gap:12px;align-items:center;padding:10px 14px}
.list .head{background:var(--surface-2);font-size:var(--fs-sm);font-weight:700;color:var(--muted)}
.list .row{border:0;border-top:1px solid var(--border);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;width:100%}
.list .row:hover{background:var(--accent-bg)}
.list .row:focus-visible{outline-offset:-3px}
.g-top{grid-template-columns:70px minmax(0,1fr) auto;padding:7px 12px!important}
.g-find{grid-template-columns:86px 110px minmax(0,1fr) 170px 110px 90px}
.g-scr{grid-template-columns:110px minmax(0,1fr) 80px 170px 70px 80px 100px 70px}
.g-jrn{grid-template-columns:90px minmax(0,1fr) 150px 170px 60px}
.g-ev{grid-template-columns:minmax(0,1.3fr) 130px minmax(0,1fr) 90px}
.title{font-weight:700;overflow-wrap:anywhere}
.mono{font-family:var(--mono);font-size:12.5px;overflow-wrap:anywhere}
.cell-sub{display:block;color:var(--muted);font-size:var(--fs-sm);font-weight:400}
.more{margin-top:var(--s3)}
.pcards{grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr))}
.pcard{text-align:left;cursor:pointer;font:inherit;color:inherit}
.pcard:hover{border-color:var(--aurum-500)}
.pcard .code{font-family:var(--mono);font-weight:700;color:var(--muted)}
.pcard .nm{font-weight:700;font-size:var(--fs-lg);margin:2px 0 6px}
.pcard .meta{display:flex;flex-wrap:wrap;gap:6px}
.prio{grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));align-items:start}
.prio-col h3{display:flex;justify-content:space-between;align-items:center}
.rcard{display:block;width:100%;text-align:left;font:inherit;color:inherit;cursor:pointer;margin-bottom:10px}
.rcard:hover{border-color:var(--aurum-500)}
.rcard .rid{font-family:var(--mono);font-size:12px;color:var(--muted)}
.rcard .meta{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
table.t{width:100%;border-collapse:collapse;font-size:var(--fs-sm)}
table.t th,table.t td{text-align:left;padding:8px;border-top:1px solid var(--border);vertical-align:top}
table.t th{color:var(--muted);font-weight:700;border-top:0}
.tablewrap{overflow-x:auto}
.score{font-weight:700;font-variant-numeric:tabular-nums}
.band-good{background:var(--ok-bg);color:var(--ok)}
.band-needs-work{background:var(--warn-bg);color:var(--warn-fg)}
.band-poor,.band-blocked{background:var(--bad-bg);color:var(--bad-fg)}
.band-not-assessed{background:var(--neutral-bg);color:var(--neutral-fg)}
.note{border-left:3px solid var(--aurum-500);background:var(--accent-bg);color:var(--accent-text);padding:10px 14px;border-radius:0 var(--radius) var(--radius) 0;margin:0 0 var(--s4)}
/* drill-down panel */
.scrim{position:fixed;inset:0;background:rgba(8,20,15,.45);z-index:40;display:none}
.scrim.open{display:block}
aside.panel{position:fixed;top:0;right:0;bottom:0;width:min(720px,100%);background:var(--surface);color:var(--text);z-index:50;box-shadow:-8px 0 30px rgba(0,0,0,.25);transform:translateX(100%);transition:transform .18s ease;display:flex;flex-direction:column;visibility:hidden}
aside.panel.open{transform:none;visibility:visible}
.panel-head{padding:var(--s4) var(--s5);border-bottom:1px solid var(--border);display:flex;gap:var(--s3);align-items:flex-start;justify-content:space-between;background:var(--surface-2)}
.panel-head h2{font-size:var(--fs-lg);margin:4px 0 0;overflow-wrap:anywhere}
.panel-body{padding:var(--s4) var(--s5) var(--s6);overflow-y:auto}
.kv{display:grid;grid-template-columns:150px 1fr;gap:6px 14px;margin:0 0 var(--s4)}
.kv dt{color:var(--muted);font-size:var(--fs-sm)}
.kv dd{margin:0;overflow-wrap:anywhere}
.blk{margin:0 0 var(--s4)}
.blk h4{margin:0 0 4px;font-size:var(--fs-sm);text-transform:uppercase;letter-spacing:.5px;color:var(--muted)}
.blk p{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
.idlinks{display:flex;flex-wrap:wrap;gap:6px}
.idbtn{height:28px;padding:0 9px;border-radius:6px;border:1px solid var(--border-strong);background:var(--surface);color:var(--link);font:inherit;font-size:12.5px;font-family:var(--mono);cursor:pointer}
.idbtn:hover{border-color:var(--aurum-500)}
.idplain{height:28px;display:inline-flex;align-items:center;padding:0 9px;border-radius:6px;background:var(--surface-2);font-family:var(--mono);font-size:12.5px}
ul.paths{margin:0;padding-left:18px}
ul.paths li{margin:2px 0;overflow-wrap:anywhere}
.critbar{display:grid;grid-template-columns:minmax(120px,210px) 1fr 34px;gap:10px;align-items:center;margin:5px 0;font-size:var(--fs-sm)}
.dots{display:flex;gap:4px}
.dots i{width:18px;height:10px;border-radius:3px;background:var(--surface-2);border:1px solid var(--border)}
.dots i.on{background:var(--forest-600);border-color:var(--forest-600)}
[data-theme="dark"] .dots i.on{background:var(--t-deep);border-color:var(--t-deep)}
footer{max-width:1360px;margin:0 auto;padding:0 var(--s5) var(--s6);color:var(--muted);font-size:var(--fs-sm)}
@media (max-width:900px){
  .g-top{grid-template-columns:70px minmax(0,1fr) auto;padding:7px 12px!important}
.g-find{grid-template-columns:80px 1fr;}
  .g-find .c-class,.g-find .c-env,.g-find .c-app{display:none}
  .g-find .c-sev{grid-column:2;grid-row:1;justify-self:start}
  .g-find .c-title{grid-column:1 / -1}
  .g-scr{grid-template-columns:100px 1fr 64px}
  .g-scr .c-app,.g-scr .c-mat,.g-scr .c-cov,.g-scr .c-n,.g-scr .c-sev{display:none}
  .g-jrn{grid-template-columns:84px 1fr}
  .g-jrn .c-tier,.g-jrn .c-run,.g-jrn .c-n{display:none}
  .g-ev{grid-template-columns:1fr}
  .g-ev .c-type,.g-ev .c-n{display:none}
  .list .head{display:none}
}
@media (max-width:600px){
  .top-inner{padding:var(--s3) var(--s4) 0}
  nav.tabs{padding:0 var(--s2)}
  main{padding:var(--s4)}
  .kv{grid-template-columns:1fr}
  .kv dt{margin-top:6px}
  .verdict{grid-template-columns:1fr;gap:2px}
  .panel-head,.panel-body{padding-left:var(--s4);padding-right:var(--s4)}
  .bar{grid-template-columns:minmax(80px,120px) 1fr 36px}
  .covrow{grid-template-columns:96px 1fr 32px}
  .critbar{grid-template-columns:1fr 90px 26px}
  .brand h1{font-size:var(--fs-lg)}
  footer{padding:0 var(--s4) var(--s5)}
}
@media (prefers-reduced-motion:reduce){aside.panel{transition:none}}
@media print{nav.tabs,.top-actions,.toolbar{display:none}section[role=tabpanel]{display:block}}
</style>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <div class="top-inner">
    <div class="brand">
      <h1>Deal Studio and Deal Room: UX assessment</h1>
      <p id="sub"></p>
    </div>
    <div class="top-actions">
      <button class="btn btn-ghost-light" id="themeBtn" type="button" aria-pressed="false">Dark theme</button>
    </div>
  </div>
  <nav class="tabs" role="tablist" aria-label="Dashboard sections" id="tablist"></nav>
</header>
<main id="main" tabindex="-1">
  <section role="tabpanel" id="p-overview" aria-labelledby="t-overview"></section>
  <section role="tabpanel" id="p-findings" aria-labelledby="t-findings"></section>
  <section role="tabpanel" id="p-remediation" aria-labelledby="t-remediation"></section>
  <section role="tabpanel" id="p-screens" aria-labelledby="t-screens"></section>
  <section role="tabpanel" id="p-personas" aria-labelledby="t-personas"></section>
  <section role="tabpanel" id="p-journeys" aria-labelledby="t-journeys"></section>
  <section role="tabpanel" id="p-evidence" aria-labelledby="t-evidence"></section>
  <section role="tabpanel" id="p-method" aria-labelledby="t-method"></section>
</main>
<footer id="foot"></footer>
<div class="scrim" id="scrim"></div>
<aside class="panel" id="panel" role="dialog" aria-modal="true" aria-labelledby="panelTitle" aria-hidden="true">
  <div class="panel-head">
    <div><div id="panelKicker" class="small muted"></div><h2 id="panelTitle"></h2></div>
    <button class="btn" type="button" id="panelClose">Close</button>
  </div>
  <div class="panel-body" id="panelBody"></div>
</aside>
<script type="application/json" id="data">/*__DATA__*/</script>
<script>
(function(){
"use strict";
var D = JSON.parse(document.getElementById("data").textContent);
var SEV = ["UX-BLOCKER","UX-HIGH","UX-MEDIUM","UX-LOW","UX-FUTURE"];
var SEVNAME = {"UX-BLOCKER":"Blocker","UX-HIGH":"High","UX-MEDIUM":"Medium","UX-LOW":"Low","UX-FUTURE":"Future"};
var SEVVAR = {"UX-BLOCKER":"--sev-blocker","UX-HIGH":"--sev-high","UX-MEDIUM":"--sev-medium","UX-LOW":"--sev-low","UX-FUTURE":"--sev-future"};
var TABS = [["overview","Overview"],["findings","Findings"],["remediation","Remediation"],["screens","Screens"],["personas","Personas"],["journeys","Journeys"],["evidence","Evidence"],["method","Method and limits"]];
var C = D.counts;

function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c];});}
function by(arr,key){var m={};arr.forEach(function(x){m[x[key]]=x;});return m;}
function cnt(arr,fn){var m={};arr.forEach(function(x){var k=fn(x);m[k]=(m[k]||0)+1;});return m;}
function sevRank(s){var i=SEV.indexOf(s);return i<0?9:i;}
function chipSev(s){return s?'<span class="chip sev-'+esc(s)+'">'+esc(SEVNAME[s]||s)+'</span>':'<span class="chip">None</span>';}
function bandCls(b){return "band-"+String(b||"not assessed").replace(/\s+/g,"-");}
function num(v){var n=parseFloat(v);return isNaN(n)?null:n;}
function mean(a){return a.length?a.reduce(function(x,y){return x+y;},0)/a.length:null;}
function conName(s){return (s.console&&s.console!=="none"?s.console+" ":"")+(s.console_name||"");}
function themeShort(t){return String(t).slice(0,5);}

var F = by(D.findings,"id"), R = by(D.recommendations,"id"), S = by(D.screens,"id"), P = by(D.personas,"id"),
    J = by(D.journeys,"id"), SC = by(D.scores,"screen"), ST = by(D.strengths,"id"), EVP = by(D.evidence,"path");
var personaTier = {}; D.coverage.rows.forEach(function(r){ if(r.kind==="persona") personaTier[r.id]=r.tier; });
var personaVerdict = {}; D.scorecard.personas.forEach(function(r){ personaVerdict[r.code]=r.verdict; });

function idBtn(id){
  var kind = /^UXF-/.test(id)?"finding":/^UXR-/.test(id)?"rec":/^UXS-/.test(id)?"strength":S[id]?"screen":P[id]?"persona":J[id]?"journey":null;
  if(!kind) return '<span class="idplain">'+esc(id)+'</span>';
  return '<button type="button" class="idbtn" data-open="'+kind+':'+esc(id)+'">'+esc(id)+'</button>';
}
function idList(ids){ ids=(ids||[]).filter(Boolean); return ids.length?'<div class="idlinks">'+ids.map(idBtn).join("")+'</div>':'<span class="muted">None recorded</span>'; }
function pathList(paths){
  paths=(paths||[]).filter(Boolean);
  if(!paths.length) return '<span class="muted">None recorded</span>';
  return '<ul class="paths">'+paths.map(function(p){
    var l=D.links[p];
    return '<li class="mono">'+(l?'<a href="../'+encodeURI(l)+'">'+esc(p)+'</a>':esc(p))+'</li>';
  }).join("")+'</ul>';
}
function blk(h,t){ return t?'<div class="blk"><h4>'+esc(h)+'</h4><p>'+esc(t)+'</p></div>':""; }
function kv(rows){ return '<dl class="kv">'+rows.filter(function(r){return r[1]!==""&&r[1]!=null;}).map(function(r){return '<dt>'+esc(r[0])+'</dt><dd>'+(r[2]?r[1]:esc(r[1]))+'</dd>';}).join("")+'</dl>'; }
function bars(obj,order,colorFn,keyPrefix,labelFn){
  var keys = order||Object.keys(obj).sort(function(a,b){return obj[b]-obj[a];});
  var max = Math.max.apply(null,keys.map(function(k){return obj[k]||0;}).concat([1]));
  return '<div class="bars">'+keys.map(function(k){
    var v=obj[k]||0, col=colorFn?colorFn(k):null;
    return '<div class="bar"><span class="lab">'+esc(labelFn?labelFn(k):k)+'</span><span class="track"><span class="fill" style="width:'+(v/max*100).toFixed(1)+'%'+(col?';background:var('+col+')':'')+'"></span></span><span class="num"'+(keyPrefix?' data-count-key="'+esc(keyPrefix+"."+k)+'"':'')+'>'+v+'</span></div>';
  }).join("")+'</div>';
}

/* ---------- tabs ---------- */
var tl = document.getElementById("tablist");
tl.innerHTML = TABS.map(function(t,i){return '<button role="tab" type="button" id="t-'+t[0]+'" aria-controls="p-'+t[0]+'" aria-selected="false" tabindex="-1">'+esc(t[1])+'</button>';}).join("");
var rendered = {};
function selectTab(name, focus){
  if(!TABS.some(function(t){return t[0]===name;})) name="overview";
  TABS.forEach(function(t){
    var b=document.getElementById("t-"+t[0]), p=document.getElementById("p-"+t[0]), on=t[0]===name;
    b.setAttribute("aria-selected",on?"true":"false"); b.tabIndex=on?0:-1; p.classList.toggle("active",on);
    if(on){ p.tabIndex=0; } else { p.removeAttribute("tabindex"); }
  });
  if(!rendered[name]){ RENDER[name](document.getElementById("p-"+name)); rendered[name]=true; }
  if(focus) document.getElementById("t-"+name).focus();
  if(location.hash!=="#"+name) history.replaceState(null,"","#"+name);
}
tl.addEventListener("click",function(e){var b=e.target.closest("[role=tab]"); if(b) selectTab(b.id.slice(2));});
tl.addEventListener("keydown",function(e){
  var i=TABS.findIndex(function(t){return document.getElementById("t-"+t[0])===document.activeElement;}); if(i<0) return;
  var n=null;
  if(e.key==="ArrowRight") n=(i+1)%TABS.length; else if(e.key==="ArrowLeft") n=(i-1+TABS.length)%TABS.length;
  else if(e.key==="Home") n=0; else if(e.key==="End") n=TABS.length-1;
  if(n!==null){ e.preventDefault(); selectTab(TABS[n][0],true); }
});

/* ---------- theme ---------- */
var root=document.documentElement, tb=document.getElementById("themeBtn");
function applyTheme(t){ root.setAttribute("data-theme",t); tb.setAttribute("aria-pressed",t==="dark"?"true":"false"); tb.textContent=t==="dark"?"Light theme":"Dark theme"; }
var saved=null; try{saved=localStorage.getItem("uxdash-theme");}catch(e){}
applyTheme(saved || (window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"));
tb.addEventListener("click",function(){var t=root.getAttribute("data-theme")==="dark"?"light":"dark"; applyTheme(t); try{localStorage.setItem("uxdash-theme",t);}catch(e){}});

/* ---------- header and footer ---------- */
var repo=D.repository;
document.getElementById("sub").textContent = "Assessment only. Baseline "+repo.branch+" at "+String(repo.baseline_commit).slice(0,7)+", assessed "+repo.assessed_date+". Runtime on an isolated H2 copy with synthetic data.";
document.getElementById("foot").innerHTML = "Built from assessment-index.json. Every figure on this page is computed from that file. Verdict wording comes from the release readiness scorecard. This dashboard does not replace the detailed deliverables.";

/* ---------- drill-down panel ---------- */
var panel=document.getElementById("panel"), scrim=document.getElementById("scrim"), lastFocus=null;
function openPanel(kicker,title,body){
  if(!panel.classList.contains("open")) lastFocus=document.activeElement;
  document.getElementById("panelKicker").textContent=kicker;
  document.getElementById("panelTitle").textContent=title;
  document.getElementById("panelBody").innerHTML=body;
  document.getElementById("panelBody").scrollTop=0;
  panel.classList.add("open"); scrim.classList.add("open"); panel.setAttribute("aria-hidden","false");
  document.getElementById("panelClose").focus();
}
function closePanel(){
  panel.classList.remove("open"); scrim.classList.remove("open"); panel.setAttribute("aria-hidden","true");
  if(lastFocus && document.body.contains(lastFocus)) lastFocus.focus();
}
document.getElementById("panelClose").addEventListener("click",closePanel);
scrim.addEventListener("click",closePanel);
document.addEventListener("keydown",function(e){
  if(!panel.classList.contains("open")) return;
  if(e.key==="Escape"){ e.preventDefault(); closePanel(); return; }
  if(e.key==="Tab"){
    var f=panel.querySelectorAll("button,a[href],input,select,[tabindex]:not([tabindex='-1'])"); if(!f.length) return;
    var first=f[0], last=f[f.length-1];
    if(e.shiftKey && document.activeElement===first){ e.preventDefault(); last.focus(); }
    else if(!e.shiftKey && document.activeElement===last){ e.preventDefault(); first.focus(); }
  }
});
document.addEventListener("click",function(e){
  var b=e.target.closest("[data-open]"); if(!b) return;
  var v=b.getAttribute("data-open"), i=v.indexOf(":"), kind=v.slice(0,i), id=v.slice(i+1);
  OPEN[kind] && OPEN[kind](id);
});

var OPEN = {
  finding:function(id){
    var f=F[id]; if(!f) return;
    var body = '<div class="idlinks" style="margin-bottom:12px">'+chipSev(f.severity)+'<span class="chip">'+esc(f["class"])+'</span><span class="chip">'+esc(f.env)+'</span><span class="chip">'+esc(f.application)+'</span>'+(f.themes||[]).map(function(t){return '<span class="chip theme">'+esc(t)+'</span>';}).join("")+'</div>'+
      kv([["Confidence",f.confidence],["Module",f.module],["Draft severity",f.draft_severity!==f.severity?f.draft_severity:""],["Workstream",f.workstream],["Corroborated by",(f.corroborated_by||[]).join(", ")],["Challenge",f.challenge_verdict],["Runtime",f.runtime_verdict||"not runtime checked"],["Priority",f.uxr_priority],["Complexity",f.complexity],["Regression risk",f.regression_risk],["Disposition",f.disposition],["Action",f.action]])+
      blk("Actual behaviour",f.actual)+blk("Expected behaviour",f.expected)+blk("Source requirement",f.source_requirement)+blk("UX principle",f.ux_principle)+
      blk("User impact",f.user_impact)+blk("Business impact",f.business_impact)+blk("How to reproduce",f.repro)+blk("Root cause",f.root_cause)+
      blk("Remediation",f.remediation)+blk("Alternatives",f.alternatives)+blk("Shared component",f.shared_component)+blk("Acceptance criteria",f.acceptance_criteria)+
      blk("Dependencies",f.dependencies)+blk("Challenge reason",f.challenge_reason)+blk("Challenge disposition note",f.challenge_disposition_note)+
      blk("Runtime note",f.runtime_note_from_run_workstreams)+blk("Merge note",f.merge_note)+blk("Coordinator note",f.coordinator_note)+
      '<div class="blk"><h4>Backlog items</h4>'+idList(f.uxr_ids)+'</div>'+
      '<div class="blk"><h4>Screens</h4>'+idList(f.screens)+'</div>'+
      '<div class="blk"><h4>Personas</h4>'+idList(f.personas)+'</div>'+
      '<div class="blk"><h4>Journeys</h4>'+idList(f.journeys)+'</div>'+
      '<div class="blk"><h4>Evidence</h4>'+pathList(f.evidence)+'</div>'+
      ((f.runtime_evidence||[]).length?'<div class="blk"><h4>Runtime evidence (H2, synthetic data)</h4>'+pathList(f.runtime_evidence)+'</div>':"")+
      '<div class="blk"><h4>Code references</h4>'+pathList(f.code_refs)+'</div>';
    openPanel("Finding "+f.id, f.title, body);
  },
  rec:function(id){
    var r=R[id]; if(!r) return;
    var body='<div class="idlinks" style="margin-bottom:12px"><span class="chip warn">'+esc(r.priority)+'</span>'+chipSev(r.highest_finding_severity)+(r.themes||[]).map(function(t){return '<span class="chip theme">'+esc(t)+'</span>';}).join("")+'</div>'+
      kv([["Complexity",r.complexity],["Regression risk",r.regression_risk],["Disposition",r.disposition],["Action",r.action]])+
      blk("Root cause",r.root_cause)+blk("Remediation",r.remediation)+blk("Shared component",r.shared_component)+blk("Acceptance criteria",r.acceptance_criteria)+blk("Dependencies",r.dependencies)+
      '<div class="blk"><h4>Findings</h4>'+idList(r.finding_ids)+'</div><div class="blk"><h4>Screens</h4>'+idList(r.screens)+'</div><div class="blk"><h4>Journeys</h4>'+idList(r.journeys)+'</div>';
    openPanel("Backlog item "+r.id, r.title, body);
  },
  strength:function(id){
    var s=ST[id]; if(!s) return;
    openPanel("Strength "+s.id, s.title, kv([["Workstream",s.workstream]])+blk("Why keep it",s.why_keep)+'<div class="blk"><h4>Evidence</h4>'+pathList(s.evidence)+'</div>');
  },
  screen:function(id){
    var s=S[id]; if(!s) return; var sc=SC[id]||{};
    var crit=D.dimensions.map(function(d){
      var v=sc[d.score_column], n=num(v), dots="";
      for(var k=1;k<=5;k++) dots+='<i class="'+(n!==null&&k<=n?"on":"")+'"></i>';
      return '<div class="critbar"><span>'+esc(d.name)+' <span class="muted">('+esc(d.weight)+')</span></span><span class="dots" aria-hidden="true">'+dots+'</span><span class="score">'+(n===null?'<span class="muted">NA</span>':n)+'</span></div>';
    }).join("");
    var body='<div class="idlinks" style="margin-bottom:12px"><span class="chip '+bandCls(sc.band)+'">'+esc(sc.band||"not scored")+'</span>'+chipSev(s.highest_severity)+'<span class="chip">'+esc(s.app)+'</span></div>'+
      kv([["Menu label",s.menu_label],["Console",conName(s)],["Route",s.route],["Maturity",s.maturity],["Weighted score",sc.weighted_score?sc.weighted_score+" at "+sc.coverage_percent+"% coverage":"Not scored"],["Scored as",sc.persona],["Runtime",s.runtime_status],["Runtime source",s.rt_source],["Loaded",s.loaded_ok],["Console errors",s.console_errors],["Failed calls",s.failed_calls],["Axe critical / serious",(s.axe_critical||"")+(s.axe_serious?" / "+s.axe_serious:"")],["Overflow at 390",s.overflow_390],["Dark theme ok",s.dark_ok],["Load (dev server, ms)",s.load_ms_dev_server?s.load_ms_dev_server+" (development build on synthetic data, not a production figure)":""]])+
      '<div class="blk"><h4>Scores by criterion (1 to 5, weight in brackets)</h4>'+crit+'</div>'+
      blk("Score rationale",sc.rationale)+blk("Score note",sc.note)+blk("Maturity basis",s.maturity_basis)+blk("Runtime notes",s.rt_notes)+blk("Runtime actions",s.runtime_actions_run_confirm)+blk("Mock or simulated data",[s.mock_dev_demo&&("Dev/demo build: "+s.mock_dev_demo),s.mock_live&&("Live build: "+s.mock_live),s.stand_ins&&("Stand-ins: "+s.stand_ins)].filter(Boolean).join("\n"))+blk("Discovery notes",s.disc_notes)+
      '<div class="blk"><h4>Findings</h4>'+idList(s.uxf_ids)+'</div><div class="blk"><h4>Backlog items</h4>'+idList(s.uxr_ids)+'</div>'+
      ((s.uxs_ids_mentioning||[]).length?'<div class="blk"><h4>Strengths</h4>'+idList(s.uxs_ids_mentioning)+'</div>':"")+
      '<div class="blk"><h4>Screenshots (H2 runtime)</h4>'+pathList(s.evidence_screenshots)+'</div>'+
      '<div class="blk"><h4>Component file</h4>'+pathList([s.component_file])+'</div>';
    openPanel("Screen "+s.id, s.menu_label||s.id, body);
  },
  persona:function(id){
    var p=P[id]; if(!p) return;
    var body='<div class="idlinks" style="margin-bottom:12px"><span class="chip">'+esc(p.application)+'</span><span class="chip">'+esc(p.group)+'</span>'+(personaTier[id]?'<span class="chip">'+esc(personaTier[id])+'</span>':"")+'</div>'+
      kv([["Responsibility",p.responsibility],["Sign-in path",p.sign_in_path],["Rail consoles",p.rail_consoles],["Landing (actual)",p.landing_actual],["Landing (documented)",p.landing_documented],["Readiness verdict",personaVerdict[id]||""],["Screen grants",String((p.screen_grants||[]).length)]])+
      blk("Needs but cannot reach",p.needs_but_cannot_reach)+blk("Reachable but should not",p.reachable_but_should_not)+
      '<div class="blk"><h4>Findings</h4>'+idList(p.uxf_ids)+'</div><div class="blk"><h4>Documented journeys</h4>'+idList(p.documented_journeys)+'</div><div class="blk"><h4>Screen grants</h4>'+idList(p.screen_grants)+'</div>';
    openPanel("Persona "+p.id, p.name, body);
  },
  journey:function(id){
    var j=J[id]; if(!j) return;
    var body='<div class="idlinks" style="margin-bottom:12px"><span class="chip">'+esc(j.id_type)+'</span>'+chipSev(j.highest_severity)+'</div>'+
      kv([["Group",j.group],["Documented label",j.documented_label],["Implementation",j.implementation_status],["Coverage (actual)",j.coverage_tier_actual],["Coverage (planned)",j.planned_coverage_tier],["Runtime exercised",j.runtime_exercised],["Timing",j.timing_measured],["Heuristic score (PER)",j.heuristic_score_per],["Mapping confidence",j.mapping_confidence],["Source",j.source]])+
      blk("Notes",j.notes)+
      '<div class="blk"><h4>Personas</h4>'+idList(j.personas)+'</div><div class="blk"><h4>Screens</h4>'+idList(j.screens)+'</div><div class="blk"><h4>Maps to</h4>'+idList(j.maps_to)+'</div><div class="blk"><h4>Findings</h4>'+idList(j.uxf_ids)+'</div><div class="blk"><h4>Backlog items</h4>'+idList(j.uxr_ids)+'</div>';
    openPanel("Journey "+j.id, j.name, body);
  },
  evidence:function(path){
    var e=EVP[path]; if(!e) return;
    var body=kv([["Type",e.type],["Area",e.area],["Produced by",e.produced_by],["Size (bytes)",String(e.bytes)]])+
      '<div class="blk"><h4>Path</h4>'+pathList([e.path])+'</div>'+blk("What it shows",e.what_it_shows)+blk("Screen basis",e.screen_basis)+
      '<div class="blk"><h4>Related screens</h4>'+idList(e.related_screens)+'</div><div class="blk"><h4>Cited by findings</h4>'+idList(e.uxf_ids_citing)+'</div><div class="blk"><h4>Cited by strengths</h4>'+idList(e.uxs_ids_citing)+'</div>';
    openPanel("Evidence", e.path, body);
  }
};

/* ---------- renderers ---------- */
var RENDER = {};

RENDER.overview = function(el){
  var sev=C.findings_by_severity, total=C.findings;
  var sevbar=SEV.map(function(s){return '<span title="'+esc(SEVNAME[s]+": "+(sev[s]||0))+'" style="width:'+((sev[s]||0)/total*100)+'%;background:var('+SEVVAR[s]+')"></span>';}).join("");
  var scored=D.scores.filter(function(s){return num(s.weighted_score)!==null;});
  var meanScore=mean(scored.map(function(s){return num(s.weighted_score);})), meanCov=mean(scored.map(function(s){return num(s.coverage_percent);}));
  var bands=cnt(D.scores,function(s){return s.band||"not assessed";});
  var kp=[["findings","Findings",C.findings,true],["strengths","Strengths",C.strengths],["recommendations","Backlog items",C.recommendations],["screens","Screens",C.screens],["personas","Personas",C.personas],["journeys","Journeys",C.journeys],["evidence_files","Evidence files",C.evidence_files],["findings_runtime_checked","Findings checked at runtime",C.findings_runtime_checked]];
  var themes=D.themes.map(function(t){
    var fs=t.uxf_ids.map(function(id){return F[id];}).filter(Boolean).sort(function(a,b){return sevRank(a.severity)-sevRank(b.severity);});
    return '<div class="card"><div class="idlinks"><span class="chip theme">'+esc(t.id)+'</span><span class="small muted"><span data-count-key="theme_members.'+esc(t.id)+'">'+t.uxf_ids.length+'</span> findings, '+t.uxr_ids.length+' backlog items</span></div><h3 style="margin:8px 0 4px">'+esc(t.name)+'</h3><p class="muted small" style="margin:0 0 10px">'+esc(t.description)+'</p>'+
      '<div class="idlinks">'+fs.map(function(f){return '<button type="button" class="idbtn" data-open="finding:'+esc(f.id)+'" title="'+esc(SEVNAME[f.severity]+": "+f.title)+'">'+esc(f.id)+'</button>';}).join("")+'</div></div>';
  }).join("");
  var rel=D.scorecard.release.map(function(r){
    var v=r.verdict.toLowerCase(), cls=/^not ready|not assessable/.test(v)?"bad":/conditions|needs work/.test(v)?"warn":/^ready/.test(v)?"ok":"";
    var head=r.verdict.split(/(?<=\.)\s/)[0];
    return '<div class="verdict"><span class="d">'+esc(r.dimension)+'</span><span><span class="chip '+cls+'">'+esc(head.replace(/\.$/,""))+'</span> <span class="small muted">'+esc(r.verdict.slice(head.length).trim())+'</span></span></div>';
  }).join("");
  var tiers=["deep runtime","representative visual","static only","not covered"], tcol={"deep runtime":"--t-deep","representative visual":"--t-visual","static only":"--t-static","not covered":"--t-none"};
  var kinds={}; Object.keys(D.coverage.by_kind_and_tier).forEach(function(k){var p=k.split(" | "); (kinds[p[0]]=kinds[p[0]]||{})[p[1]]=D.coverage.by_kind_and_tier[k];});
  var cov=Object.keys(kinds).map(function(k){
    var t=kinds[k], n=tiers.reduce(function(a,x){return a+(t[x]||0);},0);
    return '<div class="covrow"><span class="small">'+esc(k)+'</span><span class="stack" role="img" aria-label="'+esc(k+": "+tiers.map(function(x){return (t[x]||0)+" "+x;}).join(", "))+'">'+tiers.map(function(x){return t[x]?'<span style="width:'+(t[x]/n*100)+'%;background:var('+tcol[x]+')"></span>':"";}).join("")+'</span><span class="num small">'+n+'</span></div>';
  }).join("");
  var rv=C.findings_by_runtime_verdict, cv=C.findings_by_challenge_verdict;
  el.innerHTML='<h2>Overview</h2><p class="lede">One blocker and a short list of high findings decide this release. Two themes explain most of them. Runtime evidence comes from an isolated H2 copy with synthetic data only.</p>'+
    '<div class="grid kpis">'+kp.map(function(k){return '<div class="card kpi'+(k[3]?" accent":"")+'"><div class="v" data-count-key="'+k[0]+'">'+k[2]+'</div><div class="l">'+esc(k[1])+'</div></div>';}).join("")+'</div>'+
    '<div class="grid cols-2 mt"><div class="card"><h3>Findings by severity</h3><div class="sevbar" role="img" aria-label="'+esc(SEV.map(function(s){return (sev[s]||0)+" "+SEVNAME[s];}).join(", "))+'">'+sevbar+'</div>'+
      bars(sev,SEV,function(k){return SEVVAR[k];},"findings_by_severity",function(k){return SEVNAME[k];})+'<h3 class="mt">Blocker and high findings</h3><div class="list">'+D.findings.filter(function(f){return f.severity==="UX-BLOCKER"||f.severity==="UX-HIGH";}).sort(function(a,b){return sevRank(a.severity)-sevRank(b.severity)||a.id.localeCompare(b.id);}).map(function(f){return '<button type="button" class="row g-top" data-open="finding:'+esc(f.id)+'"><span class="mono">'+esc(f.id)+'</span><span class="small">'+esc(f.title)+'</span>'+chipSev(f.severity)+'</button>';}).join("")+'</div></div>'+
    '<div class="card"><h3>Release verdicts</h3>'+rel+'</div></div>'+
    '<h3 class="mt">Two themes behind the serious findings</h3><div class="grid cols-2">'+themes+'</div>'+
    '<div class="grid cols-3 mt"><div class="card"><h3>Findings by class</h3>'+bars(C.findings_by_class,null,null,"findings_by_class")+'</div>'+
      '<div class="card"><h3>Where each finding was seen</h3>'+bars(C.findings_by_env,null,null,"findings_by_env")+'<h3 class="mt">Runtime verdict</h3>'+bars(rv,null,null,"findings_by_runtime_verdict")+'</div>'+
      '<div class="card"><h3>Independent challenge</h3>'+bars(cv,null,null,"findings_by_challenge_verdict")+'<h3 class="mt">Backlog by priority</h3>'+bars(C.recommendations_by_priority,Object.keys(C.recommendations_by_priority).sort(),null,"recommendations_by_priority")+'</div></div>'+
    '<div class="grid cols-2 mt"><div class="card"><h3>Coverage by kind</h3><div class="legend" style="margin-bottom:8px">'+tiers.map(function(x){return '<span><i style="background:var('+tcol[x]+')"></i>'+esc(x)+'</span>';}).join("")+'</div>'+cov+'</div>'+
      '<div class="card"><h3>Screen scores</h3><div class="grid kpis" style="grid-template-columns:repeat(auto-fit,minmax(110px,1fr))"><div class="kpi"><div class="v">'+(meanScore===null?"NA":meanScore.toFixed(1))+'</div><div class="l">Mean weighted score</div></div><div class="kpi"><div class="v">'+(meanCov===null?"NA":meanCov.toFixed(1)+"%")+'</div><div class="l">Mean coverage</div></div><div class="kpi"><div class="v" data-count-key="scores">'+D.scores.length+'</div><div class="l">Screens in the score sheet</div></div><div class="kpi"><div class="v">'+scored.length+'</div><div class="l">Screens with a score</div></div></div>'+
      '<div class="mt">'+bars(bands,["good","needs work","poor","blocked","not assessed"])+'</div><p class="small muted" style="margin:10px 0 0">A score never offsets a blocker. Performance was not scored on any screen, because every timing is a development-server measure.</p></div></div>';
};

function fillSelect(sel,label,vals){ sel.innerHTML='<option value="">'+esc(label)+'</option>'+vals.map(function(v){return '<option value="'+esc(v)+'">'+esc(v)+'</option>';}).join(""); }
function uniq(a){var s={},o=[];a.forEach(function(x){if(x&&!s[x]){s[x]=1;o.push(x);}});return o.sort();}

RENDER.findings = function(el){
  el.innerHTML='<h2>Findings</h2><p class="lede">The register of record. Search or filter, then open a finding for its full detail and evidence paths.</p>'+
   '<div class="toolbar" role="search"><label class="vh" for="fq">Search findings</label><input type="search" id="fq" placeholder="Search id, title, screen or text">'+
   ['sev','cls','env','app','per','thm','rt'].map(function(k){return '<label class="vh" for="f-'+k+'">'+k+'</label><select id="f-'+k+'"></select>';}).join("")+
   '<button class="btn" type="button" id="fclear">Clear</button></div><p class="count-line" id="fcount" aria-live="polite"></p>'+
   '<div class="list" id="flist"></div>';
  fillSelect(el.querySelector("#f-sev"),"All severities",SEV.filter(function(s){return C.findings_by_severity[s];}));
  el.querySelector("#f-sev").querySelectorAll("option").forEach(function(o){if(SEVNAME[o.value]) o.textContent=SEVNAME[o.value];});
  fillSelect(el.querySelector("#f-cls"),"All classes",uniq(D.findings.map(function(f){return f["class"];})));
  fillSelect(el.querySelector("#f-env"),"All environments",uniq(D.findings.map(function(f){return f.env;})));
  fillSelect(el.querySelector("#f-app"),"All applications",uniq(D.findings.map(function(f){return f.application;})));
  fillSelect(el.querySelector("#f-per"),"All personas",uniq([].concat.apply([],D.findings.map(function(f){return f.personas||[];}))));
  fillSelect(el.querySelector("#f-thm"),"All themes",D.themes.map(function(t){return t.id+" "+t.name;}));
  fillSelect(el.querySelector("#f-rt"),"Any runtime verdict",uniq(D.findings.map(function(f){return f.runtime_verdict||"not runtime checked";})));
  var labels={sev:"Severity",cls:"Class",env:"Environment",app:"Application",per:"Persona",thm:"Theme",rt:"Runtime verdict"};
  Object.keys(labels).forEach(function(k){el.querySelector('label[for="f-'+k+'"]').textContent=labels[k];});
  var sorted=D.findings.slice().sort(function(a,b){return sevRank(a.severity)-sevRank(b.severity)||a.id.localeCompare(b.id);});
  function draw(){
    var q=el.querySelector("#fq").value.trim().toLowerCase(), v=function(k){return el.querySelector("#f-"+k).value;};
    var rows=sorted.filter(function(f){
      if(v("sev")&&f.severity!==v("sev")) return false;
      if(v("cls")&&f["class"]!==v("cls")) return false;
      if(v("env")&&f.env!==v("env")) return false;
      if(v("app")&&f.application!==v("app")) return false;
      if(v("per")&&(f.personas||[]).indexOf(v("per"))<0) return false;
      if(v("thm")&&!(f.themes||[]).some(function(t){return v("thm").indexOf(themeShort(t))===0;})) return false;
      if(v("rt")&&(f.runtime_verdict||"not runtime checked")!==v("rt")) return false;
      if(q){ var hay=[f.id,f.title,f.actual,f.expected,f.module,(f.screens||[]).join(" ")].join(" ").toLowerCase(); if(hay.indexOf(q)<0) return false; }
      return true;
    });
    el.querySelector("#fcount").textContent=rows.length+" of "+D.findings.length+" findings shown";
    el.querySelector("#flist").innerHTML='<div class="head g-find"><span>Id</span><span>Severity</span><span>Title</span><span>Class</span><span>Seen in</span><span>App</span></div>'+
      rows.map(function(f){return '<button type="button" class="row g-find" data-open="finding:'+esc(f.id)+'"><span class="mono c-id">'+esc(f.id)+'</span><span class="c-sev">'+chipSev(f.severity)+'</span><span class="title c-title">'+esc(f.title)+((f.themes||[]).length?' <span class="chip theme">'+esc(themeShort(f.themes[0]))+'</span>':"")+'</span><span class="small c-class">'+esc(f["class"])+'</span><span class="small c-env">'+esc(f.env)+'</span><span class="small c-app">'+esc(f.application)+'</span></button>';}).join("")+
      (rows.length?"":'<p style="padding:14px" class="muted">No findings match these filters.</p>');
  }
  el.querySelector("#fq").addEventListener("input",draw);
  el.querySelectorAll("select").forEach(function(s){s.addEventListener("change",draw);});
  el.querySelector("#fclear").addEventListener("click",function(){el.querySelector("#fq").value="";el.querySelectorAll("select").forEach(function(s){s.value="";});draw();});
  draw();
};

RENDER.remediation = function(el){
  var pr=uniq(D.recommendations.map(function(r){return r.priority;}));
  el.innerHTML='<h2>Remediation backlog</h2><p class="lede">Backlog items grouped by priority. Each item names the findings it closes. Open one for the remediation, acceptance criteria and dependencies.</p>'+
    '<p class="note">Theme TH-01 starts with one product-owner data decision: one record per object. Theme TH-02 is one programme: move legacy page kits onto the shared components.</p>'+
    '<div class="grid prio">'+pr.map(function(p){
      var items=D.recommendations.filter(function(r){return r.priority===p;}).sort(function(a,b){return sevRank(a.highest_finding_severity)-sevRank(b.highest_finding_severity)||a.id.localeCompare(b.id);});
      return '<div class="prio-col"><h3><span>'+esc(p)+'</span><span class="chip" data-count-key="recommendations_by_priority.'+esc(p)+'">'+items.length+'</span></h3>'+
        items.map(function(r){return '<button type="button" class="card rcard" data-open="rec:'+esc(r.id)+'"><span class="rid">'+esc(r.id)+'</span><div class="title">'+esc(r.title)+'</div><div class="meta">'+chipSev(r.highest_finding_severity)+'<span class="chip">'+esc((r.finding_ids||[]).length)+' findings</span><span class="chip">Size '+esc(r.complexity)+'</span><span class="chip">Risk '+esc(r.regression_risk)+'</span>'+(r.themes||[]).map(function(t){return '<span class="chip theme">'+esc(themeShort(t))+'</span>';}).join("")+'</div></button>';}).join("")+'</div>';
    }).join("")+'</div>';
};

RENDER.screens = function(el){
  el.innerHTML='<h2>Screens</h2><p class="lede">Every inventoried screen with its maturity, weighted score and coverage. Coverage is the share of the scoring weight that was assessed. Not assessed is never a pass or a fail.</p>'+
   '<div class="toolbar" role="search"><label class="vh" for="sq">Search screens</label><input type="search" id="sq" placeholder="Search id, label or route">'+
   '<label class="vh" for="s-app">Application</label><select id="s-app"></select><label class="vh" for="s-con">Console</label><select id="s-con"></select><label class="vh" for="s-band">Band</label><select id="s-band"></select><label class="vh" for="s-mat">Maturity</label><select id="s-mat"></select>'+
   '<label class="vh" for="s-sort">Sort</label><select id="s-sort"><option value="id">Sort by id</option><option value="score">Lowest score first</option><option value="cov">Lowest coverage first</option><option value="sev">Most severe first</option></select></div>'+
   '<p class="count-line" id="scount" aria-live="polite"></p><div class="list" id="slist"></div>';
  fillSelect(el.querySelector("#s-app"),"All applications",uniq(D.screens.map(function(s){return s.app;})));
  fillSelect(el.querySelector("#s-con"),"All consoles",uniq(D.screens.map(function(s){return (s.console||"")+" "+(s.console_name||"");})));
  fillSelect(el.querySelector("#s-band"),"All bands",uniq(D.scores.map(function(s){return s.band;})));
  fillSelect(el.querySelector("#s-mat"),"All maturity levels",uniq(D.screens.map(function(s){return s.maturity;})));
  function draw(){
    var q=el.querySelector("#sq").value.trim().toLowerCase(), g=function(k){return el.querySelector("#s-"+k).value;};
    var rows=D.screens.filter(function(s){
      var sc=SC[s.id]||{};
      if(g("app")&&s.app!==g("app")) return false;
      if(g("con")&&((s.console||"")+" "+(s.console_name||""))!==g("con")) return false;
      if(g("band")&&sc.band!==g("band")) return false;
      if(g("mat")&&s.maturity!==g("mat")) return false;
      if(q&&[s.id,s.menu_label,s.route,s.console_name].join(" ").toLowerCase().indexOf(q)<0) return false;
      return true;
    });
    var so=g("sort");
    rows.sort(function(a,b){var A=SC[a.id]||{},B=SC[b.id]||{};
      if(so==="score") return (num(A.weighted_score)==null?999:num(A.weighted_score))-(num(B.weighted_score)==null?999:num(B.weighted_score));
      if(so==="cov") return (num(A.coverage_percent)==null?999:num(A.coverage_percent))-(num(B.coverage_percent)==null?999:num(B.coverage_percent));
      if(so==="sev") return sevRank(a.highest_severity)-sevRank(b.highest_severity)||(+b.uxf_count||0)-(+a.uxf_count||0);
      return a.id.localeCompare(b.id);});
    el.querySelector("#scount").textContent=rows.length+" of "+D.screens.length+" screens shown";
    el.querySelector("#slist").innerHTML='<div class="head g-scr"><span>Screen</span><span>Label</span><span>App</span><span>Maturity</span><span>Score</span><span>Coverage</span><span>Band</span><span>Findings</span></div>'+
      rows.map(function(s){var sc=SC[s.id]||{};return '<button type="button" class="row g-scr" data-open="screen:'+esc(s.id)+'"><span class="mono">'+esc(s.id)+'</span><span class="title">'+esc(s.menu_label||"(no menu label)")+'<span class="cell-sub">'+esc(conName(s))+'</span></span><span class="small c-app">'+esc(s.app)+'</span><span class="small c-mat">'+esc(s.maturity)+'</span><span class="score">'+esc(sc.weighted_score||"NA")+'</span><span class="small c-cov">'+esc(sc.coverage_percent?sc.coverage_percent+"%":"NA")+'</span><span class="c-band"><span class="chip '+bandCls(sc.band)+'">'+esc(sc.band||"not scored")+'</span></span><span class="small c-n">'+esc(s.uxf_count||"0")+'</span></button>';}).join("")+
      (rows.length?"":'<p style="padding:14px" class="muted">No screens match these filters.</p>');
  }
  el.querySelector("#sq").addEventListener("input",draw);
  el.querySelectorAll("select").forEach(function(s){s.addEventListener("change",draw);});
  draw();
};

RENDER.personas = function(el){
  var groups=uniq(D.personas.map(function(p){return p.application;}));
  el.innerHTML='<h2>Personas</h2><p class="lede">Each role, how deeply we covered it, its readiness verdict and the findings that touch it. Open a card for landing, reach and grants.</p>'+
    groups.map(function(g){
      var ps=D.personas.filter(function(p){return p.application===g;});
      return '<h3 class="mt">'+esc(g)+' <span class="small muted">('+ps.length+')</span></h3><div class="grid pcards">'+ps.map(function(p){
        var fs=(p.uxf_ids||[]).map(function(id){return F[id];}).filter(Boolean);
        var top=fs.map(function(f){return f.severity;}).sort(function(a,b){return sevRank(a)-sevRank(b);})[0];
        var nb=fs.filter(function(f){return f.severity==="UX-BLOCKER";}).length, nh=fs.filter(function(f){return f.severity==="UX-HIGH";}).length;
        var v=personaVerdict[p.id]||"", vc=/^not ready/i.test(v)?"bad":/^ready/i.test(v)?(/conditions|only|not for/i.test(v)?"warn":"ok"):"";
        return '<button type="button" class="card pcard" data-open="persona:'+esc(p.id)+'"><span class="code">'+esc(p.id)+'</span><div class="nm">'+esc(p.name)+'</div><div class="small muted" style="margin-bottom:8px">'+esc(p.group)+(personaTier[p.id]?" · "+esc(personaTier[p.id]):"")+'</div>'+
          '<div class="meta">'+(v?'<span class="chip '+vc+'">'+esc(v)+'</span>':"")+'<span class="chip">'+fs.length+' findings</span>'+(nb?'<span class="chip sev-UX-BLOCKER">'+nb+' blocker</span>':"")+(nh?'<span class="chip sev-UX-HIGH">'+nh+' high</span>':"")+(!nb&&!nh&&top?chipSev(top):"")+'</div></button>';
      }).join("")+'</div>';
    }).join("");
};

RENDER.journeys = function(el){
  var crit=D.scorecard.journeys;
  el.innerHTML='<h2>Journeys</h2><p class="lede">Critical journeys first, then every documented, brief and discovered journey with its coverage and runtime status.</p>'+
    '<div class="card"><h3>Critical journey readiness</h3><div class="tablewrap"><table class="t"><thead><tr><th scope="col">Journey</th><th scope="col">Runtime</th><th scope="col">Verdict</th><th scope="col">Gate finding</th></tr></thead><tbody>'+
    crit.map(function(r){var ids=(r.gate.match(/UX[FRS]-\d+/g)||[]);var jid=(r.journey.match(/^[A-Z]{2}-[A-Z]+-?\d+|^[A-Z]{2}-[A-Z]\d+/)||[])[0];
      return '<tr><td>'+(jid&&J[jid]?idBtn(jid)+' ':"")+esc(jid?r.journey.slice(jid.length).trim():r.journey)+'</td><td>'+esc(r.runtime)+'</td><td>'+esc(r.verdict)+'</td><td>'+idList(ids)+'</td></tr>';}).join("")+
    '</tbody></table></div></div>'+
    '<div class="toolbar mt" role="search"><label class="vh" for="jq">Search journeys</label><input type="search" id="jq" placeholder="Search id or name"><label class="vh" for="j-type">Journey type</label><select id="j-type"></select><label class="vh" for="j-tier">Coverage</label><select id="j-tier"></select><label class="vh" for="j-sev">Highest severity</label><select id="j-sev"></select></div>'+
    '<p class="count-line" id="jcount" aria-live="polite"></p><div class="list" id="jlist"></div>';
  function jtype(j){return /^documented/.test(j.id_type)?"Documented (UJ)":/^brief/.test(j.id_type)?"Brief journey (BJ)":/^discovered/.test(j.id_type)?"Discovered (AS-JRN)":"Runtime run";}
  function jtier(j){return String(j.coverage_tier_actual||"").split(" (")[0]||"not recorded";}
  fillSelect(el.querySelector("#j-type"),"All journey types",uniq(D.journeys.map(jtype)));
  fillSelect(el.querySelector("#j-tier"),"All coverage tiers",uniq(D.journeys.map(jtier)));
  fillSelect(el.querySelector("#j-sev"),"Any severity",SEV);
  function draw(){
    var q=el.querySelector("#jq").value.trim().toLowerCase(),t=el.querySelector("#j-type").value,ti=el.querySelector("#j-tier").value,sv=el.querySelector("#j-sev").value;
    var rows=D.journeys.filter(function(j){ if(t&&jtype(j)!==t) return false; if(ti&&jtier(j)!==ti) return false; if(sv&&j.highest_severity!==sv) return false; if(q&&(j.id+" "+j.name).toLowerCase().indexOf(q)<0) return false; return true;});
    el.querySelector("#jcount").textContent=rows.length+" of "+D.journeys.length+" journeys shown";
    el.querySelector("#jlist").innerHTML='<div class="head g-jrn"><span>Id</span><span>Journey</span><span>Coverage</span><span>Runtime</span><span>Findings</span></div>'+
      rows.map(function(j){return '<button type="button" class="row g-jrn" data-open="journey:'+esc(j.id)+'"><span class="mono">'+esc(j.id)+'</span><span class="title">'+esc(j.name)+'<span class="cell-sub">'+esc(jtype(j))+(j.highest_severity?" · highest "+esc(SEVNAME[j.highest_severity]||j.highest_severity):"")+'</span></span><span class="small c-tier">'+esc(jtier(j))+'</span><span class="small c-run">'+esc(/^RUN-CONFIRM|^H2/.test(j.runtime_exercised)?"driven on H2":j.runtime_exercised)+'</span><span class="small c-n">'+esc(j.uxf_count||"0")+'</span></button>';}).join("")+
      (rows.length?"":'<p style="padding:14px" class="muted">No journeys match these filters.</p>');
  }
  el.querySelector("#jq").addEventListener("input",draw);
  el.querySelectorAll("select").forEach(function(s){s.addEventListener("change",draw);});
  draw();
};

RENDER.evidence = function(el){
  var PAGE=80, shown=PAGE;
  el.innerHTML='<h2>Evidence</h2><p class="lede">Every evidence file, what it shows and which findings cite it. Screenshots and runtime results come from the isolated H2 copy with synthetic data.</p>'+
    '<div class="grid kpis" style="margin-bottom:16px">'+Object.keys(C.evidence_by_type).map(function(k){return '<div class="card kpi"><div class="v" data-count-key="evidence_by_type.'+esc(k)+'">'+C.evidence_by_type[k]+'</div><div class="l">'+esc(k)+'</div></div>';}).join("")+'</div>'+
    '<div class="toolbar" role="search"><label class="vh" for="eq">Search evidence</label><input type="search" id="eq" placeholder="Search path, screen or finding id"><label class="vh" for="e-type">Type</label><select id="e-type"></select><label class="vh" for="e-dir">Folder</label><select id="e-dir"></select><label class="vh" for="e-cited">Citation</label><select id="e-cited"><option value="">Cited or not</option><option value="y">Cited by a finding</option><option value="n">Not cited by a finding</option></select></div>'+
    '<p class="count-line" id="ecount" aria-live="polite"></p><div class="list" id="elist"></div><div class="more"><button class="btn" type="button" id="emore">Show more</button></div>';
  fillSelect(el.querySelector("#e-type"),"All types",uniq(D.evidence.map(function(e){return e.type;})));
  fillSelect(el.querySelector("#e-dir"),"All folders",uniq(D.evidence.map(function(e){return e.directory;})));
  function filtered(){
    var q=el.querySelector("#eq").value.trim().toLowerCase(),t=el.querySelector("#e-type").value,d=el.querySelector("#e-dir").value,c=el.querySelector("#e-cited").value;
    return D.evidence.filter(function(e){ if(t&&e.type!==t) return false; if(d&&e.directory!==d) return false;
      var cited=(e.uxf_ids_citing||[]).length>0; if(c==="y"&&!cited) return false; if(c==="n"&&cited) return false;
      if(q&&[e.path,e.what_it_shows,(e.related_screens||[]).join(" "),(e.uxf_ids_citing||[]).join(" ")].join(" ").toLowerCase().indexOf(q)<0) return false; return true;});
  }
  function draw(){
    var rows=filtered(), vis=rows.slice(0,shown);
    el.querySelector("#ecount").textContent=rows.length+" of "+D.evidence.length+" evidence files match; "+vis.length+" listed";
    el.querySelector("#elist").innerHTML='<div class="head g-ev"><span>Path</span><span>Type</span><span>What it shows</span><span>Cited by</span></div>'+
      vis.map(function(e){return '<button type="button" class="row g-ev" data-open="evidence:'+esc(e.path)+'"><span class="mono">'+esc(e.path)+'</span><span class="small c-type">'+esc(e.type)+'</span><span class="small">'+esc(e.what_it_shows)+'</span><span class="small c-n">'+esc((e.uxf_ids_citing||[]).length)+' findings</span></button>';}).join("")+
      (rows.length?"":'<p style="padding:14px" class="muted">No evidence matches these filters.</p>');
    el.querySelector("#emore").hidden = rows.length<=shown;
  }
  el.querySelector("#emore").addEventListener("click",function(){shown+=PAGE;draw();});
  el.querySelector("#eq").addEventListener("input",function(){shown=PAGE;draw();});
  el.querySelectorAll("select").forEach(function(s){s.addEventListener("change",function(){shown=PAGE;draw();});});
  draw();
};

RENDER.method = function(el){
  var lim={}; D.limitations.forEach(function(l){(lim[l.area]=lim[l.area]||[]).push(l);});
  var tm=D.coverage.tier_meaning;
  var rc=D.reconciliation_checks, rcok=rc.filter(function(c){return c.ok;}).length;
  el.innerHTML='<h2>Method and limitations</h2><p class="lede">How we assessed, what the evidence can and cannot support, and what we did not test.</p>'+
    '<div class="grid cols-2"><div class="card"><h3>Basis</h3>'+kv([["Product",repo.repo],["Branch",repo.branch],["Baseline",repo.baseline_commit],["Assessed",repo.assessed_date],["Type",repo.assessment_type]])+
      '<ul class="paths" style="list-style:disc">'+repo.environment_notes.map(function(n){return '<li>'+esc(n)+'</li>';}).join("")+'</ul></div>'+
    '<div class="card"><h3>Release gates</h3><div class="tablewrap"><table class="t"><thead><tr><th scope="col">Gate</th><th scope="col">Target</th><th scope="col">Status today</th><th scope="col">Closes with</th></tr></thead><tbody>'+
      D.scorecard.gates.map(function(g){return '<tr><td><strong>'+esc(g.gate)+'</strong></td><td>'+esc(g.target)+'</td><td>'+esc(g.status)+'</td><td>'+esc(g.closes)+'</td></tr>';}).join("")+'</tbody></table></div></div></div>'+
    '<div class="grid cols-3 mt"><div class="card"><h3>Coverage tiers</h3>'+kv(Object.keys(tm).map(function(k){return [k,tm[k]];}))+'</div>'+
      '<div class="card"><h3>Scoring weights</h3>'+bars(D.dimensions.reduce(function(o,d){o[d.name]=d.weight;return o;},{}),D.dimensions.map(function(d){return d.name;}))+'<p class="small muted" style="margin:10px 0 0">Scale 1 to 5. Weighted score is the sum of weight times score over the assessed weight, times 20. Coverage is the assessed weight out of 100.</p></div>'+
      '<div class="card"><h3>Reconciliation</h3><p style="margin:0 0 8px"><span class="chip '+(rcok===rc.length?"ok":"bad")+'">'+rcok+' of '+rc.length+' checks pass</span></p><ul class="paths">'+rc.map(function(c){return '<li>'+esc(c.check)+': '+(c.ok?"ok":"failed")+'</li>';}).join("")+'</ul><p class="small muted">Open product-owner questions gathered from the workstreams: '+D.open_decisions_count+'. The curated list is deliverable 24.</p></div></div>'+
    '<h3 class="mt">What we did not test, and other limits</h3><div class="grid cols-3">'+Object.keys(lim).map(function(a){return '<div class="card"><h3>'+esc(a)+'</h3><ul class="paths" style="list-style:disc">'+lim[a].map(function(l){return '<li>'+esc(l.limitation)+'</li>';}).join("")+'</ul></div>';}).join("")+'</div>'+
    '<div class="card mt"><h3>Deliverables</h3><div class="tablewrap"><table class="t"><thead><tr><th scope="col">No.</th><th scope="col">File</th><th scope="col">Present</th></tr></thead><tbody>'+
      D.deliverables.map(function(d){return '<tr><td>'+esc(d.number)+'</td><td class="mono">'+(d.exists&&d.path!=="dashboard/index.html"?'<a href="../'+encodeURI(d.path)+'">'+esc(d.path)+'</a>':esc(d.path))+'</td><td>'+(d.exists?'<span class="chip ok">yes</span>':'<span class="chip bad">no</span>')+'</td></tr>';}).join("")+'</tbody></table></div></div>';
};

selectTab((location.hash||"#overview").slice(1),false);
window.addEventListener("hashchange",function(){selectTab(location.hash.slice(1),false);});
window.__DASH__ = {counts:C, render:function(n){selectTab(n,false);}};
})();
</script>
</body>
</html>
"""

if __name__ == "__main__":
    main()
