# 08 P0 to P5 business alignment

Assessment only. Baseline master at commit 6c2a495, read on 10-Dec-2026. Source workstream: BIZ, with state-machine evidence from DISC and runtime context from RUN-CONFIRM.

## Summary

- The studio follows the company's six stages. P2 qualification and the P3 win-probability rule match the corporate deck exactly, and closing a deal asks for the facts the company needs (UXS-011, UXS-012).
- Ownership is narrower than the corporate definition. Only the sales lead can create or move a lead, so marketing, partners and product heads have no part at P0 and P1 (UXF-023).
- The stage model drives nothing downstream. The lead on the ladder, the formal bid and the room are three unlinked records (UXF-004, UX-HIGH). This is part of theme TH-01, two stores per object.
- One stage action is wrong: "Advance to P5" at P4 moves a deal to P5 with no outcome, close date, revenue or reason (UXF-024).
- The ladder, its gates and the lost reasons are constants in code. The admin outcome list has different values from the ones the close action checks (UXF-022).
- Everything in this document is static analysis. Nobody drove the stage ladder at runtime. Oracle was not exercised.

## Sources and method

| Source | What it gives | Authority |
|---|---|---|
| P0 to P5 stage definitions deck, slides 1 to 7 (7-Dec briefing pack) | Owner, mandatory fields and exit rule per stage | Corporate business rule |
| The Functional page (9-Dec) and its stage strip | What the team says the studio does per stage | Team documentation |
| Scope register items SC-A20, SC-A05, SC-C26, SC-D01, SC-D02 | Configurable ladder, lead capture, bid decision, bid set-up | Approved scope |
| Studio code: pursuit, bid set-up and commercial services and their migrations | Actual behaviour | As built |

BIZ read these with read-only scripts. It traced 41 requirements in its owned register (`work/BIZ/requirement_traceability.csv`, 41 data rows); rows AS-REQ-019 to AS-REQ-027 cover the stage model. We treat the corporate deck as the business requirement, subject to any later approved change. Where the code differs, we record the conflict and do not pick a winner.

## Stage by stage

| Stage | Company definition (owner, what it needs) | What the studio lets people do | Verdict | Findings |
|---|---|---|---|---|
| P0 Discovery | Marketing, partner or sales originate. Account, contact, topic, lead source, business unit, lead category, line of business | Only the sales lead can create a lead (DS-SEL-04). Marketing runs campaign rooms but cannot raise a lead. A partner registration (DS-PTR-01) does not create one. Line of business is fixed to Private Banking. Business unit and lead source are free text, not lists | Partial | UXF-023, UXF-069 |
| P1 Demo | Product heads drive. Category and pillar, scheduled and actual demo dates, demo type, pain points, how we are better, DDR report | Only the sales lead edits. One demo date, pillar, pain points. The DDR is a tick box with no report. No product category and no "how we are better". No product-head role | Partial | UXF-023, UXF-069 |
| P2 RFI and qualify | Sales owns. Deal type, close date, revenue, competitor before qualifying | Matches. A "Qualify" label at P2. The bid decision is recommended by the sales lead and confirmed by the BU head | Good | UXS-014 |
| P3 Proposal and RFP | A deal may start here. Deal win probability from four factors scored 10, 20, 30 or 40 | Matches the rule exactly and allows entry at P3. Leaving P3 needs a bid verdict. But the formal bid (DS-BID-01) cannot be set up from this lead, because it reads a different opportunity record | Good rule, broken link | UXS-011, UXF-004, UXF-025 |
| P4 Negotiate | References, SOW, contract, legal. Close date in proportion to the stage | SOW and legal status are free text. Discounts (DS-DSK-03) and contract papers (DS-DSK-04) exist but are not tied to the stage. No close-date rule | Partial | UXF-069 |
| P5 Close | Won or lost with actual close date, actual revenue and description. Lost reasons: deferred, customer no-go, deal lost, our no-go, qualified out | Won or lost (DS-SEL-06) asks for the right facts. But "Advance to P5" at P4 skips it and leaves the deal open at P5 | Defect | UXS-012, UXF-024 |
| After the win | Day 0, onboard and grow on the same link | Handover baseline (DS-SEL-08) lists P3, P4 and won deals. It baselines a checklist, not the accepted scope, and the checklist can be emptied. Room pages for the existing client (DR-ROOM-14, DR-ROOM-15) are not built, as planned for Wave 5 | Partial, as planned for the client pages | UXF-058, UXF-071 |

### Points the brief asked us to check

- **MQL versus demo-scheduled progression.** The brief asks whether P0 moves on an MQL rule or on a scheduled demo. We did not trace that ambiguity in the corporate deck. In the studio, a stage advances when that stage's fields are complete; there is no MQL concept. This stays an open question for the product owner.
- **Direct entry at P3.** Supported and correct (UXS-011).
- **Solution architect, product manager and geo manager at P2.** No such roles act on the ladder. Only the sales lead writes to it (UXF-023).
- **DSC, SWOT, storyboard, committee feedback, MSA.** Not captured as stage fields. We found no field or screen for them on the ladder; we did not search beyond the pursuit and commercial code.
- **Win and loss analysis.** A leadership screen exists (DS-LDR-02), but the BU head has no menu entry to reach it (UXF-006, runtime confirmed on H2 that the page opens only by typed address).

## Ownership

| Stage | Corporate owner | Who can act in the studio | Gap |
|---|---|---|---|
| P0 | Marketing, partner, sales | Sales lead only | Marketing and partners cannot raise a lead (UXF-023) |
| P1 | Product heads | Sales lead only | No product-head role (UXF-023) |
| P2 | Sales | Sales lead; BU head confirms the bid decision | None |
| P3 | Sales, with presales and commercial | Sales lead on the ladder; presales on a separate bid record | Two records, no link (UXF-004) |
| P4 | Sales, commercial, legal | Sales lead on the ladder; commercial and legal on their own screens, not tied to the stage | Stage does not see discounts or contract status (UXF-069) |
| P5 | Sales | Sales lead | Bypass through "Advance to P5" (UXF-024) |

The register classes UXF-023 as a valuable enhancement, not a current-release gap, because the challenge judged new Work rights for marketing, partners and product heads to be a product decision. If the sales-lead-only ladder is an approved pilot simplification, the fix is wording on the Functional page, not code.

## Gates and governance

| Brief question | What we found | Evidence |
|---|---|---|
| Configurable where policy permits? | No. Stages, gate fields, lost reasons and room templates are constants in code. SC-A20 (Wave 1) says the ladder lives in configuration owned by sales operations | UXF-022 |
| Settings that look live but are not read | The admin Lists table holds an outcome list (Won, Deferred, Lost, Our no-go, Qualified out) that differs from the set the close action checks (Deferred, Customer No-Go, Deal Lost, Intellect No-Go, Qualified Out). "Deal Lost" is preselected | UXF-022 (static); UXF-041 covers the same pattern, observed on H2 for the product line names, not for the outcome list |
| Explains unmet prerequisites? | The ladder refuses to advance until the stage's fields are complete. We did not see the refusal wording at runtime | Static only |
| Authorised exceptions with justification? | None found on the ladder | Static only |
| Forces irrelevant historical stages? | No. Entry at P3 is allowed | UXS-011 |
| Continue work while waiting for an unrelated approval? | Yes in practice, because the ladder, the bid, the room and the proposal do not depend on each other. That is a side effect of TH-01, not a design choice | UXF-004 |
| Stage unlocks room pages (SC-A20)? | Nothing does. The room does not know its stage | UXF-022 |
| Bid or no-bid gate | Recorded well (sales lead recommends, BU head confirms) but it does not gate bid set-up, which reads a different opportunity record | UXS-014, UXF-004, UXF-025 |

## Separate state models

The brief asks us to check that the internal stages, the prospect's evaluation, room publication, RFP completion, proposal approval, proposal acceptance, sandbox readiness, closure and handover are not wrongly coupled into one state machine. They are not coupled. The opposite problem holds: objects that should share a key are held twice and never linked. DISC mapped this in `work/DISC/state_machines.md`; it is theme TH-01 (eight findings in RECON/summary.json).

| Lifecycle | Where it lives | Linked to the next? | Misleading transition |
|---|---|---|---|
| P0 to P5 opportunity | Pursuit opportunity record | No link to the bid opportunity | "Advance to P5" with no outcome (UXF-024) |
| Formal bid opportunity | Bid opportunity record | No link to the lead or the bid decision | Bid set-up re-asks known facts (UXF-025) |
| Studio room (draft, in review, published) | Pursuit room record | Never becomes the guest room | "Published" ends at a demo link (UXF-001, UX-BLOCKER, confirmed on H2) |
| Guest room the prospect opens | Guest room record | Only the seeded demo room exists | Every new room inherits demo content (UXF-010, confirmed on H2) |
| Desk proposal (draft, awaiting approval) | Commercial document | Nothing sets it to shared; the room never reads it | None visible to the prospect |
| Room proposal (change requested, accepted) | Room document | Acceptance freezes nothing and reaches nobody | Accepted figures change afterwards (UXF-009, observed on H2) |
| Studio sandbox request | Sandbox document | The room never reads it | Room says ready at 100 percent (UXF-002, observed on H2) |
| Handover baseline | Opportunity handover | Carries no selection, proposal version or sandbox | Pre-ticked checklist items claim checks never made (UXF-058) |

So the stage model cannot unlock, gate or report on anything outside the ladder. One data decision, a single deal record that the ladder, the bid and the room all point to, would unblock UXF-004 and lets UXF-001, UXF-009 and UXF-002 close on a shared key. This is a recommendation, not a documented requirement; SC-C26 does say "every room belongs to an opportunity".

## Discrepancies

| # | Discrepancy | Corporate or documented position | As built | Finding | Severity |
|---|---|---|---|---|---|
| 1 | Lead, bid and room are separate records | SC-C26: every room belongs to an opportunity. SC-D02: bid set-up from an open opportunity | Three unlinked records | UXF-004 | UX-HIGH |
| 2 | P0 and P1 owners | Deck slides 1 to 3: marketing, partner, sales at P0; product heads at P1. The Functional page says the same | Sales lead only | UXF-023 | UX-MEDIUM |
| 3 | P5 bypass | Deck slide 7: close with date, revenue, description and reason | Advance to P5 sets P5 with outcome open | UXF-024 | UX-MEDIUM |
| 4 | Ladder in code | SC-A20 and SC-A05 ("no list lives in code") | Constants; admin outcome list ignored | UXF-022 | UX-MEDIUM |
| 5 | Stage fields | Deck slides 2 to 6 | Partial capture per gate (fixed line of business, one demo date, DDR tick box, free-text SOW and legal) | UXF-069 | UX-LOW |
| 6 | Bid set-up ignores the bid decision | SC-D01, SC-D02 | Re-asks due date and other known facts | UXF-025 | UX-MEDIUM |
| 7 | Handover | Scope: delivery starts from the accepted scope | Checklist only, can be emptied | UXF-058 | UX-MEDIUM |
| 8 | Leadership view of the pipeline | Brief item 4; slice 1 journey B1 | BU head has no menu entry; pages open only by typed address | UXF-006 | UX-HIGH |
| 9 | Status documents | The Functional page and the scope register | Disagree with the code in both directions | UXF-070 | UX-LOW |

## Known placeholders touching the lifecycle

| Placeholder | Current behaviour | Approved? | Release | Honest in the UI? |
|---|---|---|---|---|
| Single sign-on | Demo sign-in page, to be removed at integration | Yes, listed as a dependency with a fallback | Current-release dependency | Yes |
| Demo clock against 11 Jan 2027 | Business date pinned in configuration and also hard-coded in the room service and some studio pages | A stated demo choice, not a scope item | Demo only | Internally yes; decision stamps use the real clock (UXF-060, observed on H2) |
| SEL-03 opens the newest room | Assisted mode opens the newest pursuit room, often a draft no prospect has seen | No | Current | Silent (folded into UXF-005) |

## Decisions for the product owner

1. Is "sales lead only" on the ladder an approved pilot simplification, or must marketing, partners and product heads act at P0 and P1?
2. May one opportunity have several rooms (for example a discovery room, then an RFP room), or exactly one room that follows the bank to renewal? This shapes the single deal record.
3. Should room pages unlock by stage (SC-A20), and if so which pages at which stage?
4. Which progression rule applies at P0: MQL qualification or a scheduled demo?

## What was not tested

- No runtime check of any stage transition, gate refusal message or the P5 bypass. All stage findings here are static, Medium confidence, from code.
- The Oracle profile. Only a static comparison exists (`work/TECH/environment_equivalence.csv`).
- Whether the leadership pipeline counts match the ladder. RUN-VISUAL loaded the pages read-only on synthetic data; it did not reconcile figures.
- CRM or campaign lead sources. None are wired, and none were in scope for this release.
