"""Reconcile workstream drafts into the final register (read-only on the app; writes work/RECON/).

Re-runnable. Inputs: work/<WS>/findings.json and strengths.json for every workstream,
work/CHAL/verdicts.json and merges.json, and (when present) work/RUN-CONFIRM/confirmations.csv.
Outputs: work/RECON/findings.json, strengths.json, refuted.json, id_map.json, summary.json.
"""
import csv, json, re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "work"
OUT = WORK / "RECON"
OUT.mkdir(exist_ok=True)

SEV_ORDER = ["UX-BLOCKER", "UX-HIGH", "UX-MEDIUM", "UX-LOW", "UX-FUTURE"]
WS_ORDER = ["DISC", "BIZ", "PER", "ROOM", "INT", "DSY", "A11Y", "TECH", "AI", "RUN-CONFIRM", "RUN-VISUAL", "RUN-ROOM"]
RUNTIME_WS = {"RUN-CONFIRM", "RUN-VISUAL", "RUN-ROOM"}

# Challenge section 5: over-reach. Disposition set by the challenge, not by the authoring workstream.
OVERREACH = {
    "F-AI-013": "Valuable enhancement", "F-BIZ-007": "Valuable enhancement", "F-BIZ-013": "Future evolution",
    "F-ROOM-014": "Valuable enhancement", "F-INT-008": "Valuable enhancement", "F-PER-010": "Valuable enhancement",
    "F-AI-006": "Partially satisfied", "F-TECH-009": "Not applicable", "F-BIZ-006": "Genuine current-release gap",
}
OVERREACH_NOTE = {
    "F-TECH-009": "Engineering backlog item, not a UX finding (challenge).",
    "F-BIZ-006": "Configurable ladder is the current-release gap; stage-based page unlocking is split out as an enhancement (challenge).",
}
# Coordinator severity overrides, applied after the challenge, each with its evidence-based reason.
COORD_SEVERITY = {
    "F-ROOM-002": ("UX-HIGH", "Runtime (F-RUNC-001) reached the exposure today: Manage access from a newly published room opens another client's seeded room and an invite there shows it to the new guest. The challenge's latent downgrade no longer applies."),
    "F-DISC-002": ("UX-MEDIUM", "Runtime: the Knowledge fix link opens the upload screen with the line chosen and the fix cleared the check (5 of 6 to 6 of 6). The registration mismatch between line lists still holds."),
}
# Coordinator title corrections (challenge: the studio labels the link honestly as a demo link).
TITLE_FIX = {"F-DISC-001": "A room approved in the studio never becomes a room a prospect can open; the studio labels the result a demo link, so the quick-room journey stops there"}
# Challenge themes: one data decision and one remediation programme.
THEMES = {
    "TH-01 Two stores per object": ["F-DISC-001", "F-ROOM-001", "F-DISC-002", "F-BIZ-005", "F-DISC-003", "F-BIZ-012", "F-ROOM-002", "F-DISC-007", "F-DISC-014"],
    "TH-02 Legacy page kits bypass shared components": ["F-DSY-001", "F-A11Y-001", "F-A11Y-002", "F-A11Y-003", "F-DSY-002", "F-DSY-004", "F-INT-012"],
}
TERMS = [(re.compile(r"\bsellers\b", re.I), "sales leads"), (re.compile(r"\bseller\b", re.I), "sales lead"),
         (re.compile(r"\bbuyers\b", re.I), "prospects"), (re.compile(r"\bbuyer\b", re.I), "prospect"),
         (re.compile(r"\bbuying team\b", re.I), "prospect team")]


def fix_terms(v):
    if isinstance(v, str):
        for rx, rep in TERMS:
            v = rx.sub(rep, v)
        return v
    if isinstance(v, list):
        return [fix_terms(x) for x in v]
    if isinstance(v, dict):
        return {k: fix_terms(x) for k, x in v.items()}
    return v


def load(path):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else []


def as_list(v):
    if v is None:
        return []
    return v if isinstance(v, list) else [v]


drafts, strengths = {}, []
for ws in WS_ORDER:
    for f in load(WORK / ws / "findings.json"):
        f = fix_terms(f)
        f["workstream"] = ws
        drafts[f["id"]] = f
    for s in load(WORK / ws / "strengths.json"):
        s = fix_terms(s)
        s["workstream"] = ws
        strengths.append(s)

verdicts = {v["finding_id"]: v for v in load(WORK / "CHAL" / "verdicts.json")}
merges = load(WORK / "CHAL" / "merges.json")
# Coordinator merges after runtime: a runtime finding that reproduces a static one becomes its runtime corroboration.
merges += [
    {"keep": "F-ROOM-002", "merge": ["F-RUNC-001"], "reason": "Runtime: from a just-published room, Manage access opens the seeded demo room of another client. The latent exposure the challenge flagged is reachable by staff today, so the finding returns to UX-HIGH."},
    {"keep": "F-ROOM-001", "merge": ["F-RUNC-002"], "reason": "Runtime: Year 1 total moved from 578,600 to 610,600 after acceptance, still marked accepted."},
    {"keep": "F-TECH-003", "merge": ["F-RUNC-007"], "reason": "Runtime: 412 conflict drops the person's own change and reports it only in a toast."},
    {"keep": "F-PER-001", "merge": ["F-RUN-VISUAL-009"], "reason": "Runtime: no Leadership entry in the BU head rail; typed addresses open the pages."},
    {"keep": "F-DISC-003", "merge": ["F-RUN-ROOM-002"], "reason": "Runtime: proposal and sandbox show ready while the room plan says still to come."},
    {"keep": "F-ROOM-010", "merge": ["F-RUNC-009"], "reason": "Runtime: binding acts confirmed inconsistently; accept is one click."},
    {"keep": "F-INT-011", "merge": ["F-RUNC-006"], "reason": "Runtime: one product line carries three names on three screens."},
    {"keep": "F-RUN-VISUAL-007", "merge": ["F-RUN-ROOM-006"], "reason": "Same landmark defect in both apps (shared shell)."},
    {"keep": "F-RUN-VISUAL-011", "merge": ["F-RUN-ROOM-009"], "reason": "Same dev-server load-time limitation in both apps."},
]

confirm = {}
cpath = WORK / "RUN-CONFIRM" / "confirmations.csv"
if cpath.exists():
    for row in csv.DictReader(cpath.open(encoding="utf-8")):
        for fid in re.findall(r"F-[A-Z0-9-]+?-\d{3}", " ".join(row.values())):
            confirm.setdefault(fid, []).append(row)

# merges
absorbed = {}
for m in merges:
    keep = m["keep"]
    if keep not in drafts:
        continue
    k = drafts[keep]
    k.setdefault("merged_from", [])
    k.setdefault("corroborated_by", [k["workstream"]])
    for mid in m["merge"]:
        if mid not in drafts or mid == keep:
            continue
        d = drafts[mid]
        absorbed[mid] = keep
        k["merged_from"].append(mid)
        if d["workstream"] not in k["corroborated_by"]:
            k["corroborated_by"].append(d["workstream"])
        for fld in ("screens", "personas", "journeys", "evidence", "code_refs"):
            k[fld] = list(dict.fromkeys(as_list(k.get(fld)) + as_list(d.get(fld))))
        # the most severe of the merged set stands, unless the challenge proposed otherwise
        if SEV_ORDER.index(d.get("severity", "UX-LOW")) < SEV_ORDER.index(k.get("severity", "UX-LOW")):
            k["severity"] = d["severity"]
    k["merge_note"] = m.get("reason", "")

final, refuted = [], []
for fid, f in drafts.items():
    if fid in absorbed:
        continue
    f["draft_severity"] = f.get("severity")
    v = verdicts.get(fid)
    if v:
        f["challenge_verdict"] = v["verdict"]
        f["challenge_reason"] = v["reason"]
        if v.get("proposed_severity") in SEV_ORDER:
            f["severity"] = v["proposed_severity"]
        if v["verdict"] == "refuted":
            refuted.append(f)
            continue
    else:
        f["challenge_verdict"] = "not sampled"
    if fid in TITLE_FIX:
        f["title"] = TITLE_FIX[fid]
    if fid in COORD_SEVERITY:
        f["severity"], f["coordinator_note"] = COORD_SEVERITY[fid]
    if fid in OVERREACH:
        f["disposition"] = OVERREACH[fid]
        f["challenge_disposition_note"] = OVERREACH_NOTE.get(fid, "Remediation goes past the UX fix; dispositioned as enhancement (challenge).")
    f["themes"] = [t for t, ids in THEMES.items() if fid in ids or any(m in ids for m in f.get("merged_from", []))]
    rows = [r for x in [fid] + f.get("merged_from", []) for r in confirm.get(x, [])]
    if rows:
        verdict = " / ".join(sorted({(r.get("verdict") or "").strip() for r in rows}))
        f["runtime_verdict"] = verdict
        f["runtime_evidence"] = [r.get("evidence", "") for r in rows]
        if "refuted" in verdict and "confirmed" not in verdict:
            f["challenge_verdict"] = "refuted at runtime"
            refuted.append(f)
            continue
        if "confirmed" in verdict:
            f["confidence"] = "High"
            f["env"] = "H2 only" if f.get("env") in (None, "", "Static analysis", "Not verified") else f["env"]
    if f["workstream"] in RUNTIME_WS or any(m.startswith("F-RUN") for m in f.get("merged_from", [])):
        f["runtime_verdict"] = f.get("runtime_verdict") or "observed at runtime"
        f["env"] = "H2 only"
        f["confidence"] = "High"
    final.append(f)

final.sort(key=lambda f: (SEV_ORDER.index(f.get("severity", "UX-LOW")) if f.get("severity") in SEV_ORDER else 9,
                          WS_ORDER.index(f["workstream"]), f["id"]))
id_map = {}
for i, f in enumerate(final, 1):
    f["draft_id"] = f["id"]
    f["id"] = f"UXF-{i:03d}"
    id_map[f["draft_id"]] = f["id"]
for mid, keep in absorbed.items():
    id_map[mid] = id_map.get(keep, keep)
for i, s in enumerate(strengths, 1):
    s["draft_id"] = s.get("id")
    s["id"] = f"UXS-{i:03d}"

from collections import Counter
summary = {
    "drafts": len(drafts), "absorbed_by_merge": len(absorbed), "refuted": len(refuted), "final": len(final),
    "by_severity": dict(Counter(f.get("severity") for f in final)),
    "by_class": dict(Counter(f.get("class") for f in final)),
    "by_env": dict(Counter(f.get("env") for f in final)),
    "by_workstream": dict(Counter(f["workstream"] for f in final)),
    "runtime_checked": sum(1 for f in final if f.get("runtime_verdict")),
    "strengths": len(strengths),
    "themes": {t: list(dict.fromkeys(id_map[x] for x in ids if x in id_map)) for t, ids in THEMES.items()},
}
for name, data in [("findings", final), ("strengths", strengths), ("refuted", refuted), ("id_map", id_map), ("summary", summary)]:
    (OUT / f"{name}.json").write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
print(json.dumps(summary, indent=2))
