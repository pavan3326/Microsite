# Assessment method (shared by every workstream)

Assessment only. Baseline: branch `master`, commit `6c2a495d8147ffeef5604aa2cfb749295dcd426f`, working tree clean at start (10-Dec-2026). The assessment folder is excluded locally (`.git/info/exclude`), never committed until the product owner approves.

## Hard boundaries

- Do not change application code, components, schemas, migrations, business rules, configuration or Git state. Read-only Git commands only.
- Never open `D:\WealthForce-Local\runtime\secrets\local.env`, never connect to Oracle, never print credentials.
- Do not start, stop or call the demo stack (ports 4240, 4241, 4310, 4311, 8420). Runtime work uses the disposable H2 stack the coordinator names, nothing else.
- No real invitations, emails, notifications, sandbox provisioning or AI calls at scale.
- Confidential: never copy content from `D:\Microsite\_local_demo_pack`, the RFP files in `D:\Microsite\Artifacts`, or `D:\Microsite\DB Details.txt` into any output. Refer to real-bank pursuits generically ("a GCC Islamic bank pursuit"). Seeded demo names in the repo's own demo migrations are synthetic and may be quoted.
- Untrusted documents (docx, pptx, html exports) are read with `python -I`.
- Write only under `assessment/ux-excellence/work/<WORKSTREAM>/` (and `evidence/<area>/` for evidence files). Never overwrite another workstream's files.

## Common IDs (use exactly these)

| Thing | ID | Source of truth |
|---|---|---|
| Screen | `DS-XXX-nn` / `DR-ROOM-nn` from the policy; global pages `DS-GLB-nn`, `DR-GLB-nn`, `DS-HOM-01`; anything else found gets `AS-SCR-nnn` | `work/seed_policy_screens.csv`, `work/seed_summary.json` |
| Persona | role code (`SEL`, `FNL`, ... `PBE`, `PIT`, `PSP`, `PPR`) | `work/seed_personas.csv` |
| Console | `C01`..`C12` | `work/seed_consoles.csv` |
| Journey | `UJ-Xnn` (documented); brief's 36 journeys `BJ-01`..`BJ-36`; discovered `AS-JRN-nnn` | `work/seed_journeys.csv` |
| Event | `EV-XXX-nn` | `work/seed_events.csv` |
| Scope item | `SC-Xnn` | `work/seed_scope_items.csv` |
| Finding (draft) | `F-<WS>-nnn` (e.g. `F-ROOM-004`); reconciliation assigns final `UXF-nnn` | each workstream |
| Recommendation | `R-<WS>-nnn` -> final `UXR-nnn` | |
| Evidence | path relative to `assessment/ux-excellence/` | |

Workstream codes: DISC, BIZ, PER, ROOM, INT, DSY, A11Y, TECH, AI, RUN (runtime), CHAL (challenge).

## Classifications

Implementation maturity (one of): Fully implemented and runtime verified · Implemented in code but not runtime verified · Partially implemented · Implemented using mock or simulated data · UI implemented but backend integration missing · Backend implemented but UI missing · Feature-flagged or disabled · Placeholder or concept only · Documented but not implemented · Not applicable · Unable to assess (blocker named).

Finding class: Confirmed defect · Confirmed usability friction · Business requirement gap · Implementation inconsistency · Design system debt · Accessibility issue · Performance issue · Security or privacy concern · Documentation discrepancy · Enhancement opportunity · Future capability · Existing strength · Unable to verify.

Confidence: High (reproduced at runtime or conclusive in code) · Medium (code, config or tests, not reproduced) · Low (inferred).

Environment verified: H2 only · Oracle only · Both · Static analysis · Environment-dependent · Not verified.

Severity proposal: UX-BLOCKER · UX-HIGH · UX-MEDIUM · UX-LOW · UX-FUTURE.

Recommendation disposition: Already satisfied · Satisfied by an alternative approach · Partially satisfied · Genuine current-release gap · Valuable enhancement · Optional or configurable · Not justified · Not applicable · Future evolution. Action: Retain · Refine · Consolidate · Extend shared component · Introduce missing capability · Redesign interaction · Defer · Remove complexity (needs approval).

Known placeholders (assess, don't auto-exempt): single sign-on; IT evaluator sandbox access keys (DS-SBX-04 in the room); demo-clock "N days old" against the pinned business date 2027-01-11; outstanding items from the 10-Dec write sweep (SEL-07 past requests, SBX-02 failure note, SEL-03 opens newest room, ADM-03 restored order, MTG-01 201 vs 200, LEG/SIZ approve message, KNW-07 read-only SEL can pick proof, knowledge save testids). For each: original requirement, current behaviour, approved or not, current-release vs future, does the UI say so honestly, critical-journey impact, misleading expectations, production readiness, alternative path.

## Scoring (screens and journeys)

Weights: persona relevance 10, navigation 10, task completion and efficiency 15, interaction consistency 10, visual hierarchy 10, error prevention and recovery 10, accessibility and responsiveness 10, performance 10, trust and governance clarity 10, contextual assistance 5. Scale 1-5, or NA / Not assessed. Weighted score = sum(w*score)/sum(w over assessed) * 20. Always report coverage (assessed weight / 100). Not assessed is never a pass or a fail. A score never offsets a blocker.

## Evidence rules

Every finding states: actual behaviour, expected behaviour (with the source paragraph: which document says so), evidence path or `file:line`, confidence, environment. Separate observed fact, documented requirement, heuristic observation, assumption, recommendation. No fabricated screenshots, timings or scores. A test passing is evidence of what its assertions check, nothing more.

## Workstream output contract

Each workstream writes to `work/<WS>/`:
- `notes.md` — the analysis in full (plain English, short sentences, "we"; no long dashes, no section symbol).
- `findings.json` — array of findings: `{id, title, class, severity, confidence, env, application, module, screens[], personas[], journeys[], actual, expected, source_requirement, ux_principle, user_impact, business_impact, repro, evidence[], code_refs[], root_cause, remediation, alternatives, shared_component, complexity (S/M/L), regression_risk (L/M/H), acceptance_criteria, disposition, action}`.
- `strengths.json` — `{id, title, evidence[], why_keep}`.
- `questions.json` — genuinely open product-owner decisions only.
- Any CSV the workstream owns (named in its brief).
And returns a short structured summary to the coordinator.

## Corrections after the challenge (10-Dec)

- `work/DISC/screen_inventory.csv` (93 rows) supersedes the seed for screens. DR-ROOM-02..13 are routed as `/<area>/dr-room-nn` via BUILT_SCREENS; only DR-ROOM-14 and 15 are unbuilt.
- The room invite page is `AS-SCR-001`. The boot shell / app frame is `DS-GLB-00` / `DR-GLB-00` (no GLB-01 exists).
- PER journey keys PJ-nn become `AS-JRN-nnn`. BIZ `AS-REQ-nnn` and INT `SIM-INT-nn` are local row keys in owned registers.
