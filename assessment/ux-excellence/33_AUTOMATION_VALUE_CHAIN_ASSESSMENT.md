# 33 Automation value chain assessment

Assessment only. Baseline master at commit 6c2a495, read on 10-Dec-2026. Source: the AI workstream's owned register `work/AI/value_chain.csv` (14 links), with runtime checks from RUN-CONFIRM, RUN-ROOM and RUN-VISUAL on an isolated in-memory H2 copy with synthetic data.

## Summary

- There is no AI in the product today. No code calls a model. The only outbound call is the brand preview fetch of the prospect's website (UXF-057). "Written by AI" appears on demo seed lines only (UXF-056).
- What is automated is deterministic. In the formal bid track it is also well governed: RFP import, the library matcher, the approval rules, the room publisher and the submission check form a clean, audited chain. That chain is the strongest part of the product and the right base for any future AI drafter.
- The quick-room chain, which the brief puts first, is mostly stand-in. It breaks in four places: the room never reaches the prospect (UXF-001), the accepted proposal is not the approved one and is not frozen (UXF-009), the room's sandbox always says ready (UXF-002), and the handover baselines a checklist, not the accepted scope (UXF-058).
- No link reaches level 4 (fully automated). Two reach level 3, both with a named human gate. Two are at level 0.
- Capture of audit is strong; presentation of it to managers is weak.

## How we score automation

One level per link, from `work/AI/value_chain.csv`. We score what the code does for a real deal, not what the demo shows.

| Level | Meaning |
|---|---|
| 0 | Not present. Documented or planned only |
| 1 | Manual capture. A person types or ticks; the system stores, validates and audits |
| 2 | Rules-assisted. Deterministic rules compute, check or propose; a person decides |
| 3 | Automated with a human gate. The system produces the result from upstream data; a named person approves |
| 4 | Fully automated. No human step |

The levels are the AI workstream's heuristic judgement. The evidence behind each is code, cited in the CSV.

## The 14 links

| # | Link | Level | Automated today | Stand-in or simulated | Hand-off to next | Findings | Runtime status |
|---|---|---|---|---|---|---|---|
| 1 | Prospect intent (intake) | 1 | URL check, hash colour palette, best-effort site fetch for the preview, four guard items | Colours from a hash; brand guard set to pass with "AA contrast" never computed; RFP is a file name; four fixed templates; placeholder share link | None. The room never becomes a guest room | UXF-001, UXF-003, UXF-057 | UXF-001 confirmed on H2 |
| 2 | MSOCK (product knowledge) | 0 | Readiness worked out live with a fix screen per gap and a publish gate | No MSOCK adapter; upload records typed counts | Weak. Readiness counts a different answer table from the matcher; it does not gate room creation | UXF-018, UXF-110, UXF-061, UXF-062 | UXF-018 partly confirmed; UXF-061 and UXF-062 observed on H2 |
| 3 | Requirement mapping | 2 | Formal bid: sheet read, column mapping, sections, merge and split, counts reconciled, lines created and matched in one step | Quick room: no requirement capture | Strong (formal), none (quick room) | UXF-059, UXF-056 | Formal import observed on H2 with a synthetic three-line file (J-RC-01) |
| 4 | Fitment | 3 | Matcher proposes a band from approved library answers with release, review date, ambiguity and coverage checks; approval rules route four eyes and sign-off | "Written by AI" on seed lines only | Strong to the room; none to commercials | UXF-056 | First approved answer observed on H2 (J-RC-01); bulk accept undo confirmed (UXF-037) |
| 5 | Spatial Graph | 0 | Nothing | Not built (W3) | None | UXF-110 | Nothing to run |
| 6 | Scope (feature selection) | 2 | Dependency rule, catalogue check, versioned save, scope board; assisted mode audited | Catalogue from seeded room parts, not the line's catalogue | Partial. Not frozen on acceptance | UXF-009 | Selection change after acceptance observed on H2 |
| 7 | Demo (journeys) | 1 | Journeys filtered to shared requirements at publish | Room journeys from seeded parts; studio-curated journeys do not feed rooms | Weak | UXF-018 (the AI draft named here merged into it) | Room journey page loaded on H2; curation link static |
| 8 | Sandbox | 1 | Request validation and an operations lifecycle with a Day 0 checklist | Request page tied to the demo room; room view always ready at 100 percent | Weak. Request status never reaches the room | UXF-002, UXF-005 | UXF-002 observed on H2; operations lifecycle not driven |
| 9 | Sizing | 2 | Room live estimate; bid sizing tier | Both formulas are constants; UK residency claim hard-coded | Partial. Room estimate feeds the room proposal; bid sizing feeds nothing | UXF-055 | Hosting page loaded on H2 (UK only); formulas static |
| 10 | Commercials | 2 | Proposal with price check, discount bands, margin floor, versioned discount decisions, redlines | Margin a constant; bands and floor constants; first price book used; builder tied to the demo room | Weak. The approved proposal never reaches the room | UXF-009, UXF-005, UXF-055 | Static; pages loaded read-only |
| 11 | Proposal (room) | 2 | Recomputed from the live selection and hosting estimate; sponsor may accept or request a change | Acceptance stores who and when, not the figures; version 2 overwritten | None | UXF-009 | Observed on H2 |
| 12 | Delivery baseline (handover) | 1 | Lists P3, P4 and won deals; refuses without a delivery lead or with an unticked item; read-only once baselined | Two checklist items pre-ticked for won deals without checking | None. No selection, proposal version or sandbox carried | UXF-058 | Static; the empty-checklist case was not run |
| 13 | Analytics for managers | 1 | Pipeline by stage and value; alerts; room visit events recorded | Scores are constants for the two demo rooms, otherwise a simple formula; triggers keyed on a demo account name | Weak | UXF-017 | Pages loaded on H2; scoring logic static |
| 14 | Audit visibility | 3 | Insert-only audit of every change and every refusal, with actor kind | Export is a browser-side file of the rows on screen, not audited | Partial | UXF-093 | Static; audit screen loaded read-only |

### Distribution (computed from `work/AI/value_chain.csv`)

| Level | Links | Count |
|---|---|---|
| 0 | 2, 5 | 2 |
| 1 | 1, 7, 8, 12, 13 | 5 |
| 2 | 3, 6, 9, 10, 11 | 5 |
| 3 | 4, 14 | 2 |
| 4 | none | 0 |

| Hand-off quality | Links | Count |
|---|---|---|
| None | 1, 5, 11, 12 | 4 |
| Weak | 2, 7, 8, 10, 13 | 5 |
| Partial | 6, 9, 14 | 3 |
| Mixed (strong on one track or path, none on the other) | 3, 4 | 2 |

| Maturity | Links | Count |
|---|---|---|
| Implemented using mock or simulated data | 1, 8, 9, 10, 11, 13 | 6 |
| Partially implemented | 2, 3, 7, 12 | 4 |
| Implemented in code but not runtime verified | 4, 6, 14 | 3 |
| Documented but not implemented | 5 | 1 |

Correction to the CSV: link 5 says the Spatial Graph page DR-ROOM-03 is "not routed". The method corrections after the challenge (METHOD.md) show that DR-ROOM-02 to DR-ROOM-13 are routed. DR-ROOM-03 is a routed capability map page on room document data. The Spatial Graph itself is still not built, so the level 0 stands.

## Where the chain breaks

Read left to right, the chain should carry one prospect's intent through to delivery. It breaks here:

| Break | Between | What happens | Finding | Runtime |
|---|---|---|---|---|
| 1 | Intake and the prospect room | The studio room never becomes a room a prospect can open | UXF-001 | Confirmed on H2 |
| 2 | Product knowledge and room creation | Readiness counts a table its fix links cannot change and never gates room creation | UXF-018 | Partly confirmed |
| 3 | Fitment and commercials | Costed days in the workbench never reach pricing, though DS-DSK-02 says "price from the selection or bid" | UXF-056 (link 4 notes), UXF-055 | Static |
| 4 | Selection and proposal | Acceptance does not freeze the selection; accepted figures move | UXF-009 | Observed on H2 |
| 5 | Studio proposal and room proposal | The approved desk proposal is never read by the room | UXF-009 | Observed on H2 (room side) |
| 6 | Sandbox request and room sandbox | The room says ready whatever the request state | UXF-002 | Observed on H2 |
| 7 | Accepted scope and handover | The baseline stores a checklist, which can be emptied | UXF-058 | Static |
| 8 | Two pages on the commercial and sandbox links | Sandbox request and proposal builder work for the demo room only | UXF-005 | Static |

Breaks 1, 2, 4, 5 and 6 are the same root cause: two stores per object (theme TH-01). One data decision, a single deal record that the room, proposal and sandbox share, would let them close together.

## Explainability

| Where | What the person is shown | Read |
|---|---|---|
| Fitment band (link 4) | Band chip, a one-line basis, the cited passage, its release and the library reference | Good. Follows the design rationale's advice to show basis, not a level (UXS-071) |
| Fitment "Check" | One generic sentence starting "Written by AI". The matcher knows which test failed but stores neither reason nor score | Weak (UXF-056) |
| "No source" | Says we searched the release notes; the matcher reads only library answers | Over-claims (UXF-056) |
| Readiness (link 2) | Each check states what passed or is missing and names its fix screen | Good pattern (UXS-076). But the status line says "Ready to publish" at 3 of 6 (UXF-061) |
| RFP import (link 3) | Count differences named per section | Good (UXS-077) |
| Scope (link 6) | Covers and weeks per feature; refusal names the missing dependency | Good |
| Sizing (link 9) | RTO and RPO shown; no basis or assumptions for cost lines | Weak |
| Room proposal (link 11) | Figures with no "estimate" or approval marker on the proposal page | Weak; the hosting page does say "Live estimate" |
| Room sandbox (link 8) | A progress bar and stages driven by nothing | Misleading (UXF-002) |
| Engagement (link 13) | Leadership page: "Signals use room activity and are a prompt for a conversation, not a forecast." Prospect brief: "82/100" with no basis | Mixed. The leadership sentence is the right model for every stand-in figure (UXF-017) |
| Handover (link 12) | Checklist labels claim checks the system never made | Misleading (UXF-058) |
| Minutes reader | Labelled "Drafted automatically", tied to source lines, behind an interface | Honest (UXS-074) |

## Override and audit

| Area | Human in charge? | Audit |
|---|---|---|
| Fitment and lines | Always. Bulk accept only under a stated policy and never for costed or dated lines; approval lost on change (UXS-073) | Every line change audited |
| Room publish | Final approver approves or returns with a note | Audited. But guard checks are self-attested by the sales lead (UXF-003) |
| Readiness and line publish | Separate roles to run the check and to publish | Audited |
| Discounts | BU head decides; refusals name the rule | Audited with the approver. Routing uses constants (UXF-014) |
| Feature selection | Prospect or sales lead in assisted mode | Audited with feature ids and version |
| Room proposal accept | Sponsor, one click | Audited with no figures in the detail (UXF-009) |
| Handover | Sales lead ticks and baselines | Audited with the delivery lead only (UXF-058) |
| Audit itself | Insert-only, refuses update and delete; actor kind STAFF, GUEST or SYSTEM (UXS-068, UXS-075) | Export is not itself audited; no per-deal decision trail for managers (UXF-093) |

The system agent persona (SYS) has no stated limits in the build. The strategy says the system "never publishes alone"; in practice nothing automated publishes at all today. The challenge noted that nobody set out what SYS may do without a human.

## Proportionate next steps

These are our recommendations, not documented requirements. We split them by what the current release needs and what can wait.

### Current release, whichever track is chosen

1. **Make every stand-in say what it is.** Room sandbox (UXF-002), launch and downloads (UXF-011), room proposal figures as indicative (UXF-009), engagement scores as samples (UXF-017), handover labels (UXF-058), "Written by AI" and "release notes" wording (UXF-056), the do-not-crawl notice (UXF-057), MSOCK as a selectable source (UXF-110). Wording only; small.
2. **Fix the readiness status line** so it never says "Ready to publish" with failing checks (UXF-061).
3. **Store the matcher's reason and score** with the band, and show them in place of the generic sentence (UXF-056).
4. **Audit the audit export** with an evidence-exported event (UXF-093).

### If the quick room is the current release

5. **One deal record shared by the ladder, room, proposal and sandbox** (TH-01). This unblocks breaks 1, 2, 4, 5 and 6. Ship the demo-content fix (UXF-010) inside it.
6. **Freeze on accept.** Accept stores the figures, selection and version, and later changes create a new version that needs approval (UXF-009). Whether the room shows only approved versions or a labelled indicative estimate is a product decision.
7. **Room sandbox reads the request state** (UXF-002).
8. **Readiness gates room creation**, or warns per line for the pilot (UXF-018).
9. **A real RFP file upload with honest wording** in the quick room. Running it through the matcher into a light bid is an enhancement, not a current-release gap (UXF-059, per the challenge).

### Later

10. MSOCK adapter and the Spatial Graph (W3, UXF-110).
11. One estimate service across the three cost models (UXF-055); the current-release fix is labelling.
12. An AI drafter behind the existing library-lookup seam, inside the existing approval rules. Do not rebuild the formal bid chain.

## Decisions for the product owner

1. Is a prospect's accept in the room binding, or agreement in principle until commercial and the final approver approve a priced version?
2. Which cost model is the source of truth for hosting and sizing: the price book, a sizing template, or the sizing engineer's figures?
3. Should engagement be a number at all, or bands with a stated basis by topic and role, and what consent rule applies before tracking named guests?
4. For the pilot, must readiness block room creation, given only four fixed templates exist?
5. May the brand preview contact the prospect's public website during a pursuit?

## What was not tested

- The AI workstream was static. Runtime status in the table comes from the RUN workstreams on H2 with synthetic data. Links 10, 12 and 14 had no write exercised at runtime.
- Matcher quality on real RFP text. Precision of the strong band is unmeasured; confidential packs were out of bounds. Only a three-line synthetic file was imported.
- The empty-checklist handover case (UXF-058) was not run.
- No model was called; none exists to call.
- Oracle was not exercised; only a static comparison exists (`work/TECH/environment_equivalence.csv`). Load times seen on H2 are dev-server measures, not production figures.
