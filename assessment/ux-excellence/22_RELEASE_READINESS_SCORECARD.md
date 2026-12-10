# 22 Release readiness scorecard

Deal Studio (internal studio) and Deal Room (prospect room). Baseline master at 6c2a495, assessed 10-Dec-2026.

## Summary

- **Overall verdict: not ready for real prospects. The formal bid track is close to ready internally.** One blocker is open: a room built and approved in the studio never becomes a room a prospect can open (UXF-001, confirmed on H2). Following the next obvious link puts a new guest into another client's seeded room (UXF-010, confirmed on H2).
- **Register:** 110 findings: 1 blocker, 16 high, 49 medium, 42 low, 2 future (`work/RECON/summary.json`). 102 strengths. 34 findings carry a runtime verdict.
- **Screen scores** (`11_SCREEN_WISE_UX_ASSESSMENT.csv`): 90 of 93 screens scored. Mean weighted score 59.5 at a mean coverage of 64.1 percent. Studio 58.3 (73 screens, coverage 63.9 percent). Room 64.7 (17 screens, coverage 64.7 percent). Bands: 9 good, 71 needs work, 3 poor, 7 blocked, 3 not assessed.
- **Performance was never scored.** No screen has a performance score, because every timing is a development-server measure on synthetic data.
- **Of nine release dimensions, none is "ready".** Two are "ready with conditions" for the formal bid track only (functional maturity and internal UX of the bid workbench). Performance is "not assessable".
- **What turns this round:** the D-01 data decision (one record per object) plus the eight P1 backlog items (UXR-001 to UXR-008). Part 8 lists the gates.

## How to read this

| Item | Meaning |
|---|---|
| Weighted score | Per METHOD: ten weighted criteria scored 1 to 5, scaled to 100 over the weight that was assessed. Not assessed is never a pass or a fail. |
| Coverage | The share of the 100 weight that was assessed on that screen. A score at 40 percent coverage says less than one at 85 percent. |
| Bands | As applied in the CSV: good 70 and above (observed range 70.0 to 80.0); needs work 50.0 to 69.2; poor 48.0 to 48.9; blocked is set whenever a screen carries the blocker, whatever its score (observed 38.7 to 61.4). |
| Runtime | The isolated in-memory H2 copy with synthetic data, business date 11 Jan 2027, development builds. Not Oracle, not production. |
| Verdicts | Our judgement from the register, the scores and the coverage named in each row. Not a human usability result. |

A score never offsets a blocker. Good scores on low coverage (for example 80.0 at 20 percent on the studio no-access and signed-out pages) are thin evidence.

## 1. Product maturity

| Measure | Result | Source |
|---|---|---|
| Screens inventoried | 93 (74 studio, 19 room) | `03_SCREEN_INVENTORY.csv` |
| Implemented in code, not runtime verified (static label) | 53 | same |
| Partially implemented | 21 | same |
| Implemented using mock or simulated data | 16 | same |
| Documented but not implemented | 2 (DR-ROOM-14, DR-ROOM-15) | same |
| Placeholder or concept only | 1 (AS-SCR-002, unrouted) | same |
| Screens rendered at runtime | 91 of 93; actions driven on 18 | `03_SCREEN_INVENTORY.csv` runtime_status |
| BIZ requirements (41) | 17 partially implemented, 11 in code, 7 mock, 4 documented only, 2 placeholder | `02_SOURCE_REQUIREMENTS_TRACEABILITY.csv` |
| Brief's excellence recommendations (103) | 4 meet, 64 partly meet, 20 do not meet, 14 not assessed, 1 not applicable | `21_UX_EXCELLENCE_TRACEABILITY_MATRIX.csv` |
| AI in the product | None. Deterministic automation only | 16, 33 |

**Reading.** The maturity label in the inventory is static. Runtime rendered almost every screen and drove actions on 18. We did not re-label screens as "fully implemented and runtime verified" in the inventory; the excellence matrix records 12 recommendations at that level.

## 2. Application maturity

| Application | Screens | Scored | Mean score | Mean coverage | Bands | Findings (by application field) | Verdict |
|---|---|---|---|---|---|---|---|
| Deal Studio | 74 | 73 | 58.3 | 63.9% | 6 good, 59 needs work, 3 poor, 5 blocked, 1 not assessed | 60 studio only, 23 both | Needs work. Strong bid workbench; weak between screens |
| Deal Room | 19 | 17 | 64.7 | 64.7% | 3 good, 12 needs work, 2 blocked, 2 not assessed | 27 room only, 23 both | Good shell on the seeded room; not usable for a new prospect |

"Both" counts the 22 findings tagged Both plus 1 tagged Studio and Deal Room (`work/RECON/findings.json`).

## 3. Module (console) maturity

Scores and bands from `11_SCREEN_WISE_UX_ASSESSMENT.csv`, maturity from `03_SCREEN_INVENTORY.csv`. Coverage is the mean of scored screens.

| Console | Screens | Static maturity | Mean score | Coverage | Bands | Key findings | Verdict |
|---|---|---|---|---|---|---|---|
| C01 Prospect deal room | 15 | 6 code, 7 mock, 2 not built | 64.0 | 58% | 2 good, 10 needs work, 1 blocked, 2 not assessed | UXF-001, UXF-002, UXF-009, UXF-011, UXF-066 | Not ready for a new prospect |
| C02 Sales lead workspace | 13 | 11 code, 2 mock | 55.9 | 68% | 12 needs work, 1 blocked | UXF-001, UXF-010, UXF-017, UXF-063, UXF-064 | Not ready |
| C03 Deal studio (quick room) | 5 | 2 code, 2 partial, 1 placeholder | 48.0 | 60% | 4 blocked, 1 not assessed | UXF-001, UXF-003, UXF-028, UXF-057 | Blocked |
| C04 Presales workbench | 13 | 12 code, 1 partial | 54.1 | 65% | 12 needs work, 1 poor | UXF-008, UXF-037, UXF-039, UXF-040 | Ready with conditions (main path observed) |
| C05 Deal desk | 4 | 1 code, 3 mock | 50.9 | 71% | 2 needs work, 2 poor | UXF-014, UXF-035, UXF-055, UXF-005 | Not ready |
| C06 Leadership | 3 | 3 code | 53.3 | 60% | 3 needs work | UXF-006, UXF-017, UXF-096 | Not ready (no entry, fixture figures) |
| C07 Sandbox | 4 | 1 code, 2 mock, 1 partial | 58.2 | 62% | 4 needs work | UXF-002, UXF-005, UXF-020, UXF-026 | Not ready (simulated) |
| C08 Knowledge and content | 14 | 3 code, 11 partial | 60.6 | 64% | 1 good, 13 needs work | UXF-018, UXF-061, UXF-062, UXF-015, UXF-065 | Needs work |
| C09 Enablement | 2 | 2 code | 58.0 | 50% | 2 needs work | UXF-015 | Needs work (accessibility only reviewed) |
| C10 Partner portal | 1 | 1 code | 63.3 | 60% | 1 needs work | UXF-015 | Needs work (accessibility only reviewed) |
| C11 Admin and configuration | 11 | 5 code, 6 partial | 65.2 | 67% | 2 good, 9 needs work | UXF-021, UXF-041, UXF-042, UXF-015 | Needs work |
| Global pages | 8 | 6 code, 2 mock | 70.1 | 46% | 4 good, 3 needs work, 1 blocked | UXF-016, UXF-012, UXF-029 | Not ready (session dead end) |

## 4. Persona readiness

Coverage tier from `31_ASSESSMENT_COVERAGE_MATRIX.csv`. Finding counts from 04 (blocker / high). Verdicts are ours.

| Persona | App | Coverage tier | Blocker / High | Verdict | Main reason |
|---|---|---|---|---|---|
| SEL Sales lead | Studio | Deep runtime | 1 / 12 | Not ready | Room never reaches the prospect (UXF-001); 13 of 14 Read grants unreachable; My day button invisible (UXF-063) |
| FNL Functional lead | Studio | Deep runtime | 0 / 5 | Ready with conditions | Workbench strong; context lost on menu moves (UXF-008); undo can mislead (UXF-037) |
| TEC Technical lead | Studio | Deep runtime | 0 / 4 | Ready with conditions | As FNL |
| PRV Product reviewer | Studio | Static only | 0 / 3 | Not assessed at runtime | |
| BID Bid manager | Studio | Deep runtime | 0 / 6 | Ready with conditions | Set-up re-asks known facts (UXF-025); cockpit has no drill-through (UXF-040) |
| COM Commercial | Studio | Representative visual | 0 / 8 | Not ready | Discount authority (UXF-014); stuck requests (UXF-035) |
| SIZ Sizing | Studio | Static only | 0 / 2 | Not assessed at runtime | Three cost models (UXF-055) |
| LEG Legal | Studio | Representative visual | 0 / 3 | Ready with conditions | Approval patterns differ (UXF-036) |
| FAP Final approver | Studio | Deep runtime | 1 / 5 | Ready for bid sign-off; not for room approval | Bid sign-off is a model screen (UXS-080); room approval publishes nothing a prospect can open |
| BUH BU head | Studio | Representative visual | 0 / 9 | Not ready | No leadership entry (UXF-006); figures are fixtures (UXF-017) |
| PLA Product line admin | Studio | Deep runtime | 0 / 2 | Ready with conditions | Readiness status unreliable (UXF-061); typed upload (UXF-062) |
| PLP Product line approver | Studio | Deep runtime | 0 / 2 | Ready with conditions | Publish gate works (UXS-086) |
| CED Content editor | Studio | Representative visual | 0 / 3 | Needs work | Placeholder-only labels, line resets (UXF-015, UXF-042) |
| CMO, SBO, RGO | Studio | Representative visual | 0 / 2 each | Ready with conditions | Small surfaces; TH-02 form debt |
| SOP, OPS, ADM, SEC | Studio | Representative visual or deep runtime | 0 / 2 to 4 | Ready with conditions | Governance screens record but do not apply (UXF-021) |
| ENB, PAR | Studio | Representative visual | 0 / 1 | Ready with conditions | TH-02 form debt |
| MKT Marketing operations | Studio | Representative visual | 1 / 1 | Not ready for campaign rooms | Campaign rooms rely on room creation (UXF-001) |
| PBE, PSP, PIT, PPR prospect team | Room | Deep runtime (PBE, PSP), representative visual (PIT, PPR) | 1 / 5 or 6 | Ready in the seeded demo room only | Best navigation in the product; no new room can exist; staff tools in the user menu (UXF-066); proposal not frozen (UXF-009) |
| EXC Existing client | None | Static only | 0 / 0 | Not built (future) | UXF-071 |
| SYS System and agents | None | Not covered | n/a | Not assessed | Nobody set out what SYS may do without a human |

**Count.** Of the 27 personas with screens: 4 not ready (SEL, COM, BUH, MKT), 1 not ready for one task (FAP for room approval), 4 prospect personas ready only in the seeded room, 16 ready with conditions or needs work, 2 not assessed at runtime (PRV, SIZ). Groups in the table are counted per persona.

## 5. Critical journey readiness

From 07 (ten critical journeys).

| Journey | Runtime | Verdict | Gate finding |
|---|---|---|---|
| AS-JRN-004 Room set-up, publish and invite | Driven on H2 | Does not close | UXF-001, UXF-010 |
| Prospect evaluation in the room (UJ-C04 to C12) | Rendered for every guest | Navigable; several actions simulate success | UXF-002, UXF-011 |
| AS-JRN-003 Approvals, commercial and acceptance | Accept driven on H2 | Closes; accepted figure not fixed | UXF-009, UXF-033 |
| AS-JRN-005 Sandbox request and fulfilment | Rendered | Closes in the studio; room never reflects it | UXF-002, UXF-005 |
| AS-JRN-002 RFP import and answer | Timed on H2 | Strong | UXF-037 |
| AS-JRN-001 Bid lifecycle | Partly driven | Closes; long and repetitive | UXF-025, UXF-004 |
| AS-JRN-007 Proposal and submission kit | Sign-off driven | Closes; kit outside the check | UXF-027 |
| AS-JRN-006 Knowledge readiness | Driven on H2 | Closes; status and gates unreliable | UXF-061, UXF-018 |
| Access recovery (BJ-32) | Driven on H2 | Dead ends | UXF-016, UXF-029 |
| UJ-H01 Leadership visibility | Driven on H2 | Typed address only | UXF-006 |

**Count.** 1 does not close, 2 dead-end or are reachable only by typed address, 4 close but cannot yet be trusted or are not reflected for the prospect, 2 close with friction, 1 strong. No journey was tested with people or on Oracle.

## 6. Scores by criterion

Mean of the 1 to 5 scores across screens where the criterion was assessed (`11_SCREEN_WISE_UX_ASSESSMENT.csv`, 90 scored screens).

| Criterion | Weight | Screens assessed | Mean (1 to 5) |
|---|---|---|---|
| Visual hierarchy | 10 | 90 | 3.91 |
| Accessibility and responsiveness | 10 | 90 | 2.70 |
| Navigation | 10 | 79 | 2.94 |
| Error prevention and recovery | 10 | 71 | 2.86 |
| Interaction consistency | 10 | 68 | 3.15 |
| Task completion and efficiency | 15 | 66 | 2.27 |
| Trust and governance clarity | 10 | 50 | 2.52 |
| Persona relevance | 10 | 26 | 3.19 |
| Contextual assistance | 5 | 7 | 3.29 |
| Performance | 10 | 0 | Not assessed |

Screens look right and read clearly. They fall down on completing the task, getting there, and recovering from errors.

## 7. Release verdicts

| Dimension | Verdict | Evidence | Coverage |
|---|---|---|---|
| Functional maturity | **Ready with conditions for the formal bid track. Not ready for the quick room.** | Bid set-up, import, workbench, sign-off and lock form an audited chain; import and sign-off observed on H2. Quick room ends at a demo link (UXF-001); 16 screens run on mock or simulated data | 91 of 93 screens rendered; 18 with actions |
| Internal UX | **Needs work.** Ready with conditions inside the bid workbench | Studio mean 58.3 at 63.9 percent coverage; 59 needs work, 5 blocked, 3 poor. Read grants unreachable (UXF-007), context lost (UXF-008), nothing waiting is shown (UXF-013) | 73 studio screens scored |
| External prospect UX | **Not ready for a real prospect.** Strong as a shell on the seeded room | 120 of 120 room loads rendered with zero console errors (UXS-095). No new room can exist (UXF-001); staff tools in the guest menu (UXF-066); sandbox and downloads simulate (UXF-002, UXF-011); guest sign-in fails in a production build (UXF-012, static) | 17 room screens scored; no write actions on most room pages |
| Persona readiness | **Not ready** for SEL, COM, BUH and MKT; conditional for most others | Part 4 | 25 of 29 personas checked at runtime |
| Critical journey readiness | **Not ready.** One journey does not close; four cannot yet be trusted | Part 5 | 10 critical journeys; 3 of the brief's 36 not covered at all |
| Accessibility | **Not ready. No conformance claim.** Foundation good | 14 studio screens with an axe critical rule, none in the room. Placeholder-only labels on 34 legacy-kit screens (UXF-015, high). Errors vanish in toasts (UXF-049). Brief target "zero critical accessibility barriers" not met | axe on every built screen; keyboard on a sample; no screen reader, no 200 percent zoom, no tablet widths |
| Performance | **Not assessable** | Dev-server cold-load medians 4,638 ms (studio, 74 loads) and 4,588 ms (room, 120 loads). Not production figures (UXF-102). No Core Web Vitals | None in production |
| Trust and governance | **Not ready.** Governance core strong | Publisher, four eyes and insert-only audit are sound (UXS-013, UXS-073, UXS-075). But checks report pass when they never ran (UXF-003), engagement figures are fixtures (UXF-017), the accepted proposal changes (UXF-009), cross-room exposure (UXF-010), guests tracked with no notice (UXF-032) | Static plus H2 |
| Enterprise adoption readiness | **Not ready** | No Oracle verification (UXF-053), signing keys reset on restart (UXF-054), staff single sign-on is a stub, no notifications (UXF-013), legacy page-kit debt across 48 of 69 studio screen ids (UXF-043), no real-user testing | Oracle not exercised |

## 8. Release gates

Proposed gates, ours, built from the brief's targets (section 28) and the P1 backlog. A gate is met only on evidence.

| Gate | Target | Status today | Closes with |
|---|---|---|---|
| G1 Data decision taken | D-01 decided and written down | Open | 24, D-01 |
| G2 No task-blocking defect | Zero blockers | Not met: UXF-001 | UXR-001 |
| G3 No cross-room exposure | Zero | Not met: UXF-010 (confirmed on H2) | UXR-001 (must ship in the same change) |
| G4 No lost committed work | Zero | Not met: UXF-037 (tab close), UXF-049 (own change dropped) | UXR-020, UXR-018 |
| G5 Honest system status | Nothing shown as done, passed or ready unless it is | Not met: UXF-002, UXF-003, UXF-061, UXF-017 | UXR-003, UXR-004, UXR-011, UXR-008 |
| G6 Binding acts confirmed and frozen | Accepted proposal fixed, confirmed and in date | Not met: UXF-009, UXF-033, UXF-072 | UXR-002 |
| G7 Guests can get in and back in | Guest sign-in in every build; session end recoverable | Not met: UXF-012, UXF-016, UXF-029 | UXR-005, UXR-006, UXR-007 |
| G8 No staff tools or internal ids for guests | None visible | Not met: UXF-066, UXF-073, UXF-107 | UXR-006 |
| G9 Zero critical accessibility barriers | No axe critical; every field named | Not met: 14 studio screens; UXF-015, UXF-065 | UXR-017 |
| G10 Oracle verified (if D-13 says yes) | Release journeys pass on Oracle | Not started | UXR-046 |
| G11 Production performance measured | Core Web Vitals on a production build | Not started | UXR-046 |
| G12 Human usability baseline | Plan 23 round 1 run | Not started | 23 |

Targets that need people (task completion at least 95 percent, first attempt at least 90 percent, SUS at least 80, five-minute room draft, 60-second content reach, 60-second approval) are **not measured**. Automated runs do not establish them.

## 9. What this scorecard does not cover

- No real-user testing. Every persona and journey judgement is heuristic.
- No Oracle run. No production build. No tablet widths, no screen reader, no 200 percent zoom.
- Forms behind add or edit buttons were not opened in the read-only sweeps.
- Brief journeys BJ-03, BJ-11 and BJ-23 and persona SYS were not assessed.
- Three screens were not scored (DR-ROOM-14, DR-ROOM-15, AS-SCR-002).
- The readiness check (DS-KNW-11) was built on 10-Dec by the coordinator's own session. It is scored and reported like any other screen.
