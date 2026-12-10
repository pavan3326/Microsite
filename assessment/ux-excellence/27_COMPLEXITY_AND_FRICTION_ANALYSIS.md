# 27 Complexity and friction analysis

Deal Studio and Deal Room. Baseline master at 6c2a495, assessed 10-Dec-2026.

## Summary

- We profiled the seven critical internal journeys PER identified. Together they cross 47 screen visits, 68 steps, 82 required inputs, 28 handoffs and 18 waits (summed from `work/PER/journey_complexity.csv`; screens repeat across journeys, so 47 is visits, not distinct screens).
- **Most complexity is between screens, not on them.** Every journey loses its record context at least once, and every wait is discovered by the next person opening a screen.
- **Room set-up and invite is the least complex journey that matters most.** Only 8 required fields, 4 of them prefilled, yet it does not close (UXF-001).
- **The bid lifecycle is the heaviest:** 11 screens, 20 steps, 36 required fields with 9 prefilled, 6 handoffs, 5 waits. At runtime bid set-up alone took 28 clicks and 14 fields.
- The simplification breakdown is modest by design. Of the proposals, most are **links, prefills and removal of dead paths**, plus shared components: PER names four (bid context, room context, a Home approvals strip, kit as a submission check), and INT, DSY and A11Y add one approval pattern and shared form fields. No new modules.
- What we **retain** is substantial: the set-up wizard, import stepper, Needs you lane, bulk accept policy, readiness fix links and room home hub are already the right design.

## How to read this

| Measure | Definition | Source |
|---|---|---|
| Screens | Distinct screen visits on the documented path | PER, static |
| Steps | Numbered actions on the documented path | PER, static |
| Required inputs | Fields or choices the journey cannot finish without; prefilled is the part the product fills | PER, static |
| Decisions | Judgement points listed by PER | PER, static |
| Handoffs | Changes of person | PER, static |
| Waits | Points where one person waits for another | PER, static |
| Context re-entries | Places the person re-picks or retypes what the product already knew | PER, static |
| Runtime clicks and fields | What a Playwright script used on the in-memory H2 copy, synthetic data | RUN-CONFIRM `journey_timings.csv`, item notes |

All complexity counts are from templates and code, not from people. Machine timings are in 07. Heuristic scores are PER's, on 70 of 100 weight; a score never offsets a blocker.

Journey keys: PER's PJ-01 to PJ-07 are AS-JRN-001 to AS-JRN-007 in the same order.

## 1. Complexity profile per journey

| Journey | Screens | Steps | Required inputs (prefilled) | Handoffs | Waits | Runtime clicks / fields | Heuristic score |
|---|---|---|---|---|---|---|---|
| AS-JRN-001 Bid lifecycle | 11 | 20 | 36 (9) | 6 | 5 | Set-up 28 / 14; FAP sign-off 2 / 0 | 62.9 |
| AS-JRN-002 RFP import and answer | 5 | 9 | 10 (2) | 3 | 2 | Upload to first approved 5 / 1 | 77.1 |
| AS-JRN-003 Approvals and commercial | 9 | 8 | 6 (1) | 5 | 2 | Accept 1 click (sponsor) | 55.7 |
| AS-JRN-004 Room set-up and invite | 5 | 10 | 8 (4) | 3 | 1 | Intake 4 / 2; to approved link SEL 6, FAP 1 / 2 | 45.7, blocker |
| AS-JRN-005 Sandbox request | 4 | 5 | 4 (3) | 3 | 2 | Not run | 47.1 |
| AS-JRN-006 Knowledge readiness | 8 | 9 | 8 (checks derived from data) | 5 | 4 | Check to publish 2 / 1 | 70.0 |
| AS-JRN-007 Proposal and submission kit | 5 | 7 | 10 (0) | 3 | 2 | FAP sign-off 2 / 0 | 62.9 |
| **Total** | **47 visits** | **68** | **82** | **28** | **18** | | |

Totals are summed from `work/PER/journey_complexity.csv`. We do not total the prefilled column because AS-JRN-006 records its inputs as derived rather than as a count.

Why runtime counts are lower than static counts. The scripts drove a slice of each journey from a stated starting state. For example J-RC-01 started with the upload screen ready and stopped at the first approved line; the static count includes scale mapping and per-line work across the whole bid.

## 2. Decisions, handoffs, waits and re-entries per journey

### AS-JRN-001 Bid lifecycle

| Dimension | Detail |
|---|---|
| Decisions | Bid or no bid; agree; template; scale; 6 section owners; 3 signers; per-line fit and approval (412 lines in the demo bid); FAP approve or return |
| Handoffs | SEL to BUH; BUH to BID (no signal, BID cannot see the decision); BID to FNL, TEC, SIZ, LEG; FNL and TEC to CED (expert); FNL and TEC to PRV and COM; BID to FAP |
| Waits | BUH agreement; expert answer; PRV and COM sign-off; deliverables; FAP decision |
| Context re-entries | RFP due date typed twice; bid re-picked on seven presales screens; workbench and submission silently default to the demo bid |
| Breaks | A bid can be created with no recorded decision; kit outside the submission check; no shared bid header |
| Findings | UXF-025, UXF-004, UXF-008, UXF-027, UXF-040, UXF-034 |

### AS-JRN-002 RFP import and answer

| Dimension | Detail |
|---|---|
| Decisions | Merge or split per flagged row; fit per line; bulk accept scope; who is the expert; sign off or return |
| Handoffs | BID to FNL and TEC; FNL and TEC to CED; FNL and TEC to PRV and COM |
| Waits | Expert answer; sign-off |
| Context re-entries | Import keeps the bid on its forward links; reaching the workbench from the menu loses it |
| Breaks | FNL has no menu path to a second bid's workbench except through Scale |
| Findings | UXF-008, UXF-037, UXF-038, UXF-039 |

### AS-JRN-003 Approvals and commercial

| Dimension | Detail |
|---|---|
| Decisions | Discount within guidance or request; BUH approve or reject; FAP approve or return room; PRV and COM sign off lines; sponsor accept or request a change |
| Handoffs | CMO to COM; COM to BUH; COM to LEG; COM to PSP; SEL to FAP |
| Waits | BUH decision; executive tier waits indefinitely |
| Context re-entries | Pricing and sandbox request fixed to one seeded room |
| Breaks | Executive-level discount has no approver; SEL cannot reach price or decision; BUH and FAP reviews spread across consoles with no queue |
| Findings | UXF-035, UXF-014, UXF-036, UXF-013, UXF-005, UXF-009, UXF-033 |

### AS-JRN-004 Room set-up and invite

| Dimension | Detail |
|---|---|
| Decisions | Template; engagement type; resolve each guard; FAP approve or return; guest role |
| Handoffs | SEL to FAP; FAP to SEL; SEL to prospect team |
| Waits | FAP approval |
| Context re-entries | Check and send links to Room access without the room; Room access opens the first room in its list (observed at runtime) |
| Breaks | Studio-made room never becomes a prospect room (observed at runtime); region not captured; RFP is a filename; product line free text; no link to the opportunity; guards fixed and cleared by one click |
| Findings | UXF-001, UXF-010, UXF-003, UXF-028 |

### AS-JRN-005 Sandbox request

| Dimension | Detail |
|---|---|
| Decisions | Lifetime; which entities; OPS pass or gap per check |
| Handoffs | SEL to OPS; OPS to SEL (no signal); SEL to prospect |
| Waits | Queue; provisioning |
| Context re-entries | Room fixed to the demo room; entities prefilled with the demo bank |
| Breaks | SEL is never told the sandbox is ready |
| Findings | UXF-005, UXF-026, UXF-002 |

### AS-JRN-006 Knowledge readiness

| Dimension | Detail |
|---|---|
| Decisions | Which journeys and features; publish |
| Handoffs | ADM to PLA; PLA to CED; CED to CMO; CED to SBO; PLA to PLP |
| Waits | Each owner completing their area |
| Context re-entries | Fix links carry the product line; otherwise the line is re-selected on each screen |
| Breaks | Readiness promises rooms wait for the minimum set, but room creation never checks it; status says "Ready to publish" at 3 of 6 (runtime); three product-line lists (runtime) |
| Findings | UXF-018, UXF-061, UXF-062, UXF-041, UXF-042 |

### AS-JRN-007 Proposal and submission kit

| Dimension | Detail |
|---|---|
| Decisions | Part ready; FAP approve or return |
| Handoffs | BID to TEC, SIZ, LEG; back to BID; BID to FAP |
| Waits | Deliverables; FAP decision |
| Context re-entries | Kit, Proposal writing and Pre-bid each re-pick the bid; Submission defaults to the demo bid |
| Breaks | Kit readiness not in the submission check; FAP cannot reach the kit; annexures typed though already held |
| Findings | UXF-027, UXF-008 |

## 3. Where the friction concentrates

Counted across the seven profiles above.

| Friction type | Journeys where it appears | Root cause | Theme |
|---|---|---|---|
| Record context lost or defaulted | 7 of 7 (in AS-JRN-006 only away from the fix links, which carry the line) | Context lives only in the address; menu links drop it; some screens fall back to demo records | Shared component gap |
| Handoff with no signal | 7 of 7 | Notifications off; Home has no queue (UXF-013) | |
| Fact asked again | 3 of 7 (bid lifecycle, room set-up, kit) | Upstream record not linked (UXF-004) | TH-01 |
| Two stores disagree | 5 of 7 (bid lifecycle, room set-up, sandbox, readiness, approvals and acceptance) | Two stores per object | TH-01 |
| Thin generic forms | 1 of 7 directly (readiness), plus admin | Legacy page kits | TH-02 |

## 4. Simplification breakdown

From the eliminated, automated, prepopulated, deferred, shared component and retained columns of `work/PER/journey_complexity.csv`, cross-referenced to INT's `work/INT/simplification_register.csv` (local row keys SIM-INT-nn). These are recommendations.

### Eliminated

| Journey | What goes | Findings | INT row |
|---|---|---|---|
| AS-JRN-001 | Second entry of the RFP due date | UXF-025 | |
| AS-JRN-003 | The indefinite pending state for executive-level discounts: stop at request time or route to a configured approver | UXF-035 | |
| AS-JRN-007 | Typed filenames for annexures already held in Company documents | UXF-027 | |
| AS-JRN-006 | The redundant "Run readiness check" button, after checking audit needs | | SIM-INT-07 |
| Expert queries | The "promote to library" box that sets a flag nothing reads | UXF-038 | SIM-INT-03 |
| Close deal | The preselected "Deal Lost" reason | UXF-041 | SIM-INT-11 |
| Code | Unreachable duplicate admin and knowledge forms (needs approval) | | SIM-INT-12 |

### Automated

| Journey | What the product does instead | Findings | INT row |
|---|---|---|---|
| AS-JRN-001 | Propose section owners from the template's owner role | UXF-025 | |
| AS-JRN-002 | Return the expert answer to the line as a draft the lead still approves | UXF-038 | SIM-INT-02 |
| AS-JRN-005 | Push sandbox ready status to My day | UXF-026 | |
| AS-JRN-006 | Enforce readiness at room creation | UXF-018 | |
| AS-JRN-007 | Derive kit part status from deliverables | UXF-027 | |
| Approvals | A "Waiting for you" list on Home from server actions already on each record | UXF-013 | SIM-INT-05 |
| Cockpit | "Chase all sections behind" with a prefilled note, delivered once notifications exist | UXF-034 | SIM-INT-09 |

### Prepopulated

| Journey | What is filled in | Findings | INT row |
|---|---|---|---|
| AS-JRN-001 | Opportunity from the agreed decision; scale from the bank last used; signers from the opportunity team | UXF-025 | |
| AS-JRN-002 | Expert query opened from the line with reference and a suggested expert | UXF-038 | SIM-INT-01 |
| AS-JRN-003 | Proposal from the room the person is on, not a fixed room | UXF-005 | |
| AS-JRN-004 | Opportunity, region and product line from the lead; product line as a pick list of lines that passed readiness | UXF-028 | |
| AS-JRN-005 | Room and selection from the room the request starts from | UXF-005 | |
| AS-JRN-007 | Annexure picks from Company documents | UXF-027 | |
| Knowledge | Product line kept in the address across all knowledge screens | UXF-042 | SIM-INT-13 |

### Deferred

| Journey | What moves later | Why |
|---|---|---|
| AS-JRN-005 | Day 0 target from sandbox request to handover | Day 0 is after the win, per the persona journeys |
| AS-JRN-006 | Content insight and health after opening | Already separate |
| AS-JRN-001 | Competitive edge and commercial notes stay optional | Already so |
| Knowledge upload | Real file parsing; keep the record-only stand-in but label it honestly (SIM-INT-14) | Future evolution; misleading if unlabelled (UXF-062) |

### Shared component

| Component | Replaces | Journeys | Findings |
|---|---|---|---|
| One bid context for the presales console: remembered bid and a header switcher | Picker, demo-default dropdown and silent demo default | AS-JRN-001, 002, 007 | UXF-008 |
| One room context carried on every cross-screen link | First-record defaults and fixed demo room | AS-JRN-003, 004, 005 | UXF-008, UXF-005 |
| My work and approvals strip on Home | Opening each approval screen to look | AS-JRN-003 and all handoffs | UXF-013 |
| Kit readiness as a seventh submission check | Kit outside the check | AS-JRN-007 | UXF-027 |
| One approval pattern from the shared decision panel | At least five patterns | AS-JRN-003 | UXF-036 |
| Shared form fields and status components on the legacy pages | Page-level style kits | AS-JRN-006 and admin | UXF-015, UXF-042, UXF-043 (TH-02) |

### Retained

| Journey | Keep as is | Strength |
|---|---|---|
| AS-JRN-001 | Set-up wizard with gaps under Next; Needs you lane; approval lost on change; bulk accept under policy | UXS-021, UXS-019, UXS-073, UXS-035 |
| AS-JRN-002 | Four-step import that follows the import status; lanes; keyboard verdicts; bulk accept that never touches costed or dated lines | UXS-077, UXS-082, UXS-083 |
| AS-JRN-003 | Decision notes required; margin hidden from the sales lead | |
| AS-JRN-004 | Three-step intake; preview as each prospect role; FAP return needs a note | UXS-043, UXS-081 |
| AS-JRN-005 | Readiness checklist; honest no-cloud note | UXS-008 |
| AS-JRN-006 | Derived checks with fix links that respect access | UXS-020, UXS-039, UXS-086 |
| AS-JRN-007 | Read as the bank; blockers grouped by holder with links to the line | UXS-078 |
| Room | Hub home listing every page the guest may open | UXS-018 |

## 5. Expected effect, stated carefully

We have not measured any of this with people, so we do not claim time savings. What we can say from the counts:

- **Fewer re-entries.** One bid context removes the re-pick on seven presales screens for the bid manager (UXF-008). Carrying the due date removes one retyped field in bid set-up (UXF-025).
- **Fewer empty starts.** Proposing section owners turns 6 empty owner fields on the wealth template into 6 confirmations (UXF-025).
- **Fewer silent waits.** A Home approvals strip makes every wait that ends in someone's decision visible to that person, without the notification engine (UXF-013). Waits on provisioning or deliverables still need their own status.
- **One fix, several journeys.** The TH-01 room decision unblocks room set-up, the room sandbox page and the readiness gate together.

## 6. What we did not measure

- Human time on task, error rates or perceived effort for any journey.
- Runtime counts for the sandbox journey and for most of the bid lifecycle beyond set-up and sign-off.
- Cognitive load on screens beyond field and decision counts.
- Oracle or production behaviour.
