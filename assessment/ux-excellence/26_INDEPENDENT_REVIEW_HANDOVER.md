# 26 Independent review handover

Deal Studio (internal studio) and Deal Room (prospect room). For an independent product and UX reviewer who does not have the repository. Baseline commit 6c2a495 on master, assessed 10-Dec-2026.

## Summary

- **What it is.** A pursuit platform in two apps: a studio where our teams qualify deals, answer RFPs, price and approve; and a room where a prospect team evaluates us. One service and one database sit behind both.
- **What is good.** The formal bid track is well governed and its main path works on our test copy. The prospect room is well written and decides access on the server. The design foundation is faithful to Symphony.
- **What is not.** The quick room, which the brief puts first, does not close: a room the studio approves never becomes a room a prospect can open (UXF-001, the only blocker, confirmed at runtime). The room's proposal, sandbox and engagement figures are live calculations or fixtures, not the approved records.
- **Why.** Most serious findings share one cause: key business objects are stored twice and never joined (theme TH-01). A second cause, legacy page kits that bypass the shared components (theme TH-02), explains most form and accessibility debt in the studio.
- **Verdict.** Not ready for real prospects. The formal bid track is close to ready for internal use.
- **Register.** 110 findings (1 blocker, 16 high, 49 medium, 42 low, 2 future), 102 strengths, 49 remediation items. 34 findings carry a runtime verdict.
- Everything you need is in this pack. File references below are to the assessment folder, not to application code.

## 1. Context

| Item | Detail |
|---|---|
| Product | Deal Studio and Deal Room, an internal pursuit studio plus a prospect-facing room |
| Business model it serves | The company's six-stage sales lifecycle P0 to P5, a formal RFP bid track, and a "quick room" track that drafts a branded room for a prospect in minutes |
| Source of intent | The 7-Dec-2026 briefing, the design team's strategy, architecture, persona-journey and rationale notes, the scope register, the screen policy, and the corporate sales deck |
| Purpose of this audit | Establish what is actually built, how good the experience is for each persona and journey, and what to fix first, without changing the application |
| Audience | Product owner and an independent product and UX reviewer |
| Vocabulary | SEL means Sales lead. We call the bank team the prospect, or the client side |

## 2. How we assessed

| Step | What happened |
|---|---|
| Baseline | Commit 6c2a495 on master, clean working tree, 10-Dec-2026. No application file, schema, configuration or Git state was changed |
| Static workstreams (9) | Discovery, business alignment, personas, room, interactions, design system, accessibility, technical, AI and automation. Each read code, configuration, migrations and documents |
| Independent challenge | A separate workstream re-checked 55 findings and proposed 21 merges. No finding was refuted (32) |
| Runtime workstreams (3) | Confirmations of the challenge's list, a visual sweep of every studio screen, and a sweep of every room page, on an isolated in-memory H2 copy with synthetic data, development builds |
| Reconciliation | One register of record with final ids: findings UXF-001 to UXF-110, strengths UXS-001 to UXS-102, remediation UXR-001 to UXR-049 |

**Evidence labels used throughout.** *Runtime* means seen on the H2 copy. *Static* means read in code, configuration or documents. *Documented* means a design document or the scope register asks for it. *Recommendation* means our proposal. Load times are development-server measures and never production figures. Oracle was not exercised; only a static comparison exists.

## 3. What is built: inventories

### Applications

| Application | Audience | Screens | Notes |
|---|---|---|---|
| Deal Studio | 23 internal and partner personas, 10 consoles | 74 (73 routed, 1 unrouted) | Staff sign-in. Demo persona picker in demo builds; staff single sign-on is a stub that refuses in production builds |
| Deal Room | 4 prospect roles, 1 console | 19 (13 built pages, 2 not built, 3 global pages, the invite page) | Personal invitation link becomes a guest session |
| Service | Both apps | 240 endpoints | Staff and guest sessions checked separately; 90 endpoints take a version check |

### Consoles

| Console | Screens | Static maturity |
|---|---|---|
| C01 Prospect deal room | 15 | 6 in code, 7 mock or simulated, 2 not built |
| C02 Sales lead workspace | 13 | 11 in code, 2 mock |
| C03 Deal studio (quick room) | 5 | 2 in code, 2 partial, 1 placeholder |
| C04 Presales workbench | 13 | 12 in code, 1 partial |
| C05 Deal desk | 4 | 1 in code, 3 mock |
| C06 Leadership command centre | 3 | 3 in code |
| C07 Sandbox console | 4 | 1 in code, 2 mock, 1 partial |
| C08 Knowledge and content studio | 14 | 3 in code, 11 partial |
| C09 Enablement hub | 2 | 2 in code |
| C10 Partner portal | 1 | 1 in code |
| C11 Admin and configuration | 11 | 5 in code, 6 partial |
| Global pages (sign-in, home, no-access, signed-out, invite) | 8 | 6 in code, 2 mock |

Totals: 53 in code, 21 partial, 16 mock or simulated, 2 not built, 1 placeholder. 91 of 93 screens rendered at runtime; actions driven on 18.

### Personas (29)

| Group | Personas |
|---|---|
| Pursuit team | Sales lead (SEL), Functional lead (FNL), Technical and security lead (TEC), Product reviewer (PRV), Bid manager (BID), Commercial and deal desk (COM), Sizing engineer (SIZ), Legal (LEG), Final approver (FAP) |
| Leadership | BU or regional head (BUH), Sales operations (SOP) |
| Product line owners | Product line admin (PLA), Content editor (CED), Product line approver (PLP), Commercial owner (CMO), Sandbox owner (SBO), Regional owner (RGO) |
| Platform and others | Platform operations (OPS), Administrator (ADM), Security and AI governance (SEC), Enablement (ENB), Marketing operations (MKT), Partner (PAR) |
| Prospect team (room) | Business evaluator (PBE), Sponsor (PSP), IT and security evaluator (PIT), Procurement (PPR) |
| Not active | Existing client (EXC, no route: future), System and agents (SYS, no screen by design) |

### Journeys

86 documented journeys, the brief's 36 journeys (mapped by name), and 7 discovered end-to-end journeys used for the critical-journey assessment (`06_JOURNEY_INVENTORY.csv`).

### Integrations

No AI runs in the product. The only outbound call is a guarded fetch of a prospect's public website for brand colours. MSOCK and the Spatial Graph are not connected. Commercial and sandbox state live in documents, not tables. Notifications and search are switched off.

## 4. Persona findings

Full detail in 04. Counts from the register.

| Persona | Experience in one line | Key findings |
|---|---|---|
| Sales lead | Carries the most findings (1 blocker, 12 high). Builds a room that never reaches the prospect; 13 of 14 Read grants have no way in; the main "Open leads" button on My day is invisible | UXF-001, UXF-007, UXF-063, UXF-064 |
| Functional and technical leads | Best studio experience: the workbench opens on Needs you, bulk accept is bounded by policy. Bid context drops on menu moves | UXS-019, UXS-035, UXF-008, UXF-037 |
| Bid manager | Strong set-up wizard and import. Set-up re-asks known facts; the cockpit does not drill through | UXS-021, UXF-025, UXF-040 |
| Commercial | Real discount workflow, but authority is set in three places and requests above the BU limit get stuck | UXF-014, UXF-035 |
| Final approver | Bid sign-off is a model decision screen. Room approval publishes a demo link only | UXS-080, UXF-001 |
| BU head | Weakest studio experience. No Leadership entry; every Read grant unreachable; figures are fixtures | UXF-006, UXF-017 |
| Product line owners | Readiness check with fix links is the right pattern. Status says "Ready to publish" at 3 of 6; the upload is a typed file name | UXS-020, UXF-061, UXF-062 |
| Admin and content | Thin forms on legacy kits: placeholder-only labels, results not announced, line resets on every screen | UXF-015, UXF-042, UXF-046 |
| Prospect team | Best navigation in the product: a role-aware home, warm second-person copy, a plain reason on every disabled control. Only the seeded demo room exists; staff tools appear in the guest menu | UXS-018, UXS-097, UXF-066 |

**Pattern.** The product adapts well to role and to almost nothing else: not to the deal in hand, the stage, or the person's waiting work.

## 5. Critical journey findings

Full detail in 07. Machine timings are from scripts on a development server with no human think time.

| Journey | Verdict | Key evidence |
|---|---|---|
| Room set-up, publish and invite | **Does not close** | Room created and approved to a labelled demo link; the access link opened another client's seeded room; the new room's address showed "not available" (runtime) |
| Prospect evaluation in the room | Navigable; actions simulate success | Sandbox always ready; launch and downloads are stubs (runtime and static) |
| Approvals, commercial and acceptance | Closes; accepted figure not fixed | Accepted proposal's Year 1 total moved from 578,600 to 610,600 after an evaluator's change, still "Accepted" (runtime, synthetic data) |
| Sandbox request and fulfilment | Closes in the studio; room never reflects it | Static |
| RFP import and answer | **Strong** | Import to first approved answer: 5 clicks and 1 field (runtime) |
| Bid lifecycle | Closes; long and repetitive | Bid set-up alone took 28 clicks and 14 fields (runtime) |
| Proposal and submission kit | Closes; kit outside the check | Bid sign-off took the final approver 2 clicks (runtime) |
| Knowledge readiness | Closes; status and gates unreliable | Readiness check answered in 0.16 s; status wording wrong (runtime) |
| Access recovery | **Dead ends** | Expired sign-in strands both apps on the loading screen past 15 s (runtime) |
| Leadership visibility | Typed address only | Runtime |

**Pattern.** The work screens are good. The friction sits between screens: context dropped, handoffs unsignalled, known facts asked again.

## 6. Key screenshots

All paths are relative to the assessment folder. Captured on the H2 copy with synthetic data. Seeded demo names in the screenshots are synthetic.

| What it shows | Finding | Path |
|---|---|---|
| Quick room intake, step 1 | UXF-001 | `evidence/screenshots/run-confirm/i1_stu01_step1_sel_1440_light.png` |
| Approved room with the labelled demo link | UXF-001 | `evidence/screenshots/run-confirm/i1_stu02_approved_fap_1440_light.png` |
| Access page after publish opens another client's room | UXF-010 | `evidence/screenshots/run-confirm/i1_sel01_after_publish_sel_1440_light.png` |
| New guest lands in the seeded room | UXF-010 | `evidence/screenshots/run-confirm/i1_room_invite_open_testguest_1440_light.png` |
| New room address: not available | UXF-001 | `evidence/screenshots/run-confirm/i1_room_slug_northwind_1440_light.png` |
| Proposal accepted in one click | UXF-033 | `evidence/screenshots/run-confirm/i7_room11_accepted_psp_1440_light.png` |
| Same accepted proposal after a change | UXF-009 | `evidence/screenshots/run-confirm/i7_room11_after_change_psp_1440_light.png` |
| Expired sign-in stuck on the loading screen | UXF-016 | `evidence/screenshots/run-confirm/i2_studio_corrupt_reload_sel_1440_light.png` |
| BU head Home with no Leadership entry | UXF-006 | `evidence/screenshots/run-confirm/i3_home_buh_1440_light.png` |
| Undo toast while the accept is already sent | UXF-037 | `evidence/screenshots/run-confirm/i4_undo_toast_fnl_1440_light.png` |
| Readiness "Ready to publish" at 3 of 6 | UXF-061 | `evidence/screenshots/run-confirm/i6_knw11_eMACH_ai_Core_pla_1440_light.png` |
| Conflict toast; own change dropped | UXF-049 | `evidence/screenshots/run-confirm/i8_conflict_room05_b_pbe_1440_light.png` |
| Bid sign-off decision screen | UXS-080 | `evidence/screenshots/run-confirm/i_j2_bid11_fap_1440_light.png` |
| Room home for the business evaluator | UXS-018 | `evidence/screenshots/room/DR-ROOM-01_PBE_1440_light.png` |
| Room sandbox page showing ready | UXF-002 | `evidence/screenshots/room/DR-ROOM-12_PIT_1440_light.png` |
| Guest user menu with Reset demo data and Switch user | UXF-066 | `evidence/screenshots/room/DR-GLB-00_usermenu_PBE_1440_light.png` |
| Invite refusal page | UXS-099, UXF-103 | `evidence/screenshots/room/AS-SCR-001_invite-expired_NONE_1440_light.png` |
| Workbench | UXS-019 | `evidence/screenshots/presales/DS-BID-04_fnl_1440_light.png` |
| My day at 390 px (overflow, invisible button) | UXF-063, UXF-064 | `evidence/screenshots/sales/DS-SEL-02_sel_390_light.png` |
| Leadership pipeline in dark theme | UXF-096 | `evidence/screenshots/leadership/DS-LDR-01_buh_1440_dark.png` |

Runtime traces for the confirmations are in `evidence/runtime/` (for example `i1_sel_storage.json`, `i5_reachability.json`, `i7b_accepted_figure_after_change.json`). Accessibility and load data are in `evidence/accessibility/` and `evidence/performance/`.

## 7. UX maturity

From `11_SCREEN_WISE_UX_ASSESSMENT.csv`. Weighted score out of 100 over the criteria assessed; coverage is the share of weight assessed.

| Scope | Screens scored | Mean score | Mean coverage | Bands |
|---|---|---|---|---|
| Both apps | 90 of 93 | 59.5 | 64.1% | 9 good, 71 needs work, 3 poor, 7 blocked, 3 not assessed |
| Studio | 73 | 58.3 | 63.9% | 6 good, 59 needs work, 3 poor, 5 blocked |
| Room | 17 | 64.7 | 64.7% | 3 good, 12 needs work, 2 blocked |

By criterion (mean 1 to 5): visual hierarchy 3.91, persona relevance 3.19, interaction consistency 3.15, navigation 2.94, error prevention 2.86, accessibility and responsiveness 2.70, trust and governance 2.52, task completion 2.27. Performance was never scored. Screens look right; they fall down on completing the task, getting there and recovering.

Release verdicts by dimension are in 22. In short: none of nine is ready; functional maturity and internal UX are conditional for the formal bid track; performance is not assessable.

## 8. Comparison with the recommended standards

The brief sets out experience-excellence recommendations. We traced 103 of them (`21_UX_EXCELLENCE_TRACEABILITY_MATRIX.csv`): **4 meet, 64 partly meet, 20 do not meet, 14 not assessed, 1 not applicable**.

| Meets | Does not meet (selection) |
|---|---|
| Mutual action planning in the room | Automatic room draft that reaches the prospect (UXF-001) |
| Questions and answers in the room | Proposal review with a fixed, confirmed offer (UXF-009, UXF-033) |
| P2 qualification with deal type, revenue, close and ownership | Honest sandbox access and states (UXF-002, UXF-011) |
| Empty and loading states that explain and offer a next step | Accurate saving, approval and publication states (UXF-061, UXF-016) |
| | Studio landing that shows what is waiting and at risk (UXF-013) |
| | Customer branding that cannot produce inaccessible UI (UXF-045) |
| | Engagement that respects privacy (UXF-017, UXF-032) |
| | Targets: zero blockers, zero cross-room exposure, zero lost work, zero critical accessibility barriers |
| | MSOCK capability mapping and the Spatial Graph (not built, UXF-110) |

Human-measured targets (task completion, first-attempt completion, SUS, five-minute room draft, 60-second reach and approval) were not measured.

## 9. Prioritised findings

The blocker and all 16 highs. Basis: R = runtime on H2, S = static, E = environment-dependent.

| Id | Severity | Finding | Basis | Theme | Fix |
|---|---|---|---|---|---|
| UXF-001 | Blocker | A room approved in the studio never becomes a room a prospect can open | R | TH-01 | UXR-001 |
| UXF-010 | High | Every new room inherits the demo room's proposal, terms, documents and sandbox logins, which name another prospect | R | TH-01 | UXR-001 |
| UXF-009 | High | The accepted proposal is priced live from fixed rates, rewrites its history and changes after acceptance | R | TH-01 | UXR-002 |
| UXF-002 | High | The room sandbox page always says ready | R | TH-01 | UXR-003 |
| UXF-016 | High | An expired saved sign-in leaves the app stuck on the loading screen | R | | UXR-007 |
| UXF-006 | High | The BU head has no way into Leadership | R | | UXR-013 |
| UXF-007 | High | 60 of 74 studio Read grants have no entry point (static estimate; 1 of 10 reachable in a runtime sample) | R | | UXR-013 |
| UXF-003 | High | Pre-publish checks report pass for checks that never ran | S | | UXR-004 |
| UXF-004 | High | Lead, bid and room are three unlinked records | S | TH-01 | UXR-010 |
| UXF-005 | High | Sandbox request, pricing and assisted mode are tied to the demo room | S | TH-01 | UXR-009 |
| UXF-008 | High | Bid context is lost on every menu move; three patterns choose the bid | S | | UXR-009 |
| UXF-011 | High | Sandbox launch and downloads simulate success and the room does not say so | S | | UXR-003 |
| UXF-012 | High | In a production build an invitation link cannot open the room | E | | UXR-005 |
| UXF-013 | High | No place shows what is waiting for me | S | | UXR-014 |
| UXF-014 | High | Discount authority is set in three places and only the hard-coded one is used | S | | UXR-015 |
| UXF-015 | High | 34 studio screens label fields with placeholder text only (18 confirmed on first view at runtime) | S | TH-02 | UXR-017 |
| UXF-017 | High | Engagement scores, triggers and signals are fixtures | S | | UXR-008 |

The full register with actual, expected, evidence, remediation and acceptance criteria is `19_UX_FINDINGS_REGISTER.csv`. The backlog is `20_UX_REMEDIATION_BACKLOG.csv` (8 P1, 20 P2, 18 P3, 3 P4).

## 10. Architectural implications

| Implication | What it means for remediation | Findings |
|---|---|---|
| **Objects stored twice (TH-01).** Room, guests, opportunity, proposal, sandbox, answers, product line and response scale each have two copies that are never joined | Decide one master per object before fixing screens. Fixing screen by screen would add links between copies instead of removing them | UXF-001, UXF-002, UXF-004, UXF-005, UXF-009, UXF-010, UXF-018, UXF-067 |
| **Two generations of studio screens (TH-02).** 48 of 69 studio screen ids run on three page-level style kits instead of the shared library | One programme: move them onto the shared field, feedback and text components console by console, after a component map and style lint stop new drift | UXF-043, UXF-015, UXF-044, UXF-046, UXF-047, UXF-042 |
| **Context carried only in the address.** Only the bid screens keep the record; others fall back to the first or demo record | One shared record context and picker, modelled on the bid picker | UXF-008, UXF-005 |
| **Guest and staff share one shell.** Staff tools and wording leak to guests | A guest profile for the shell | UXF-066, UXF-073, UXF-107 |
| **Guest sign-in depends on the demo provider.** Production builds route guests to the staff sign-on stub | Guest link sign-in separate from staff sign-on, in every build | UXF-012 |
| **Four time sources; signing keys new at every start** | One time policy; stable keys before any shared environment | UXF-051, UXF-060, UXF-054 |
| **Shared library is a copied folder** | Decide copy or package before moving the status vocabulary, dark theme and shell into it | UXF-079, UXF-082 |
| **Tests prove the in-browser stand-in, not the screens** | Screen-level tests on key journeys; make stand-in parity a gate | UXF-052 |

What to keep is equally architectural: one generated screen policy enforced on the server, the allowlist publisher, separate guest and staff APIs, version checks and idempotency keys, and the insert-only audit (25).

## 11. Open decisions

Full set in 24 (14 material, 6 smaller). The ones that shape the release:

| Id | Decision | Our recommendation |
|---|---|---|
| D-01 | One record per business object (TH-01) | Yes: approval creates the prospect room from a neutral template; one opportunity parents bid and rooms; one product-line and answer master |
| D-02 | Quick room or formal bid as this release | Decide explicitly. If any real prospect is invited, the P1 items are release gates |
| D-03 | Is acceptance binding | Deal-desk versions only, frozen on acceptance; live figure labelled indicative |
| D-05 | Discount authority | Price book per line; cap at the BU limit until an escalation role exists |
| D-06 | Guest tracking and engagement | Notice now; label figures as samples; bands by topic and role later |
| D-12 | Session end and guest sign-in | Staff to sign-in; guests to a page with one action; guest sign-in in every build |
| D-13 | Is Oracle the release environment | If yes, Oracle verification and stable keys are gates |

## 12. Limitations

- **Runtime:** isolated in-memory H2 copy, synthetic data, development builds, Chromium only, widths 1440 and 390 px only.
- **Performance:** cold-load medians of 4,638 ms (studio, 74 loads) and 4,588 ms (room, 120 loads) are dev-server measures. No production build, no Core Web Vitals.
- **Oracle:** not exercised. 20 behaviours compared statically (30).
- **People:** no real-user testing. All persona and journey judgements are heuristic.
- **Not tested:** screen reader, 200 percent zoom, tablet widths, forms behind add and edit buttons, real invitations and email, AI calls, three brief journeys (demo planning, Spatial Graph exploration, proposal comparison), and the system persona.
- **Register gaps:** some runtime confirmations from the visual and room sweeps are not in the register's runtime field, one finding refuted at runtime (UXF-077) is still listed, and one finding (UXF-009) keeps a class the challenge corrected (32, part 7).
- **Independence:** the readiness check (DS-KNW-11) was built on 10-Dec by the coordinator's own session. Its findings are reported like any other.

## 13. Recommended next steps

1. **Take decisions D-01 and D-02.** They decide the scope and the order of everything else.
2. **Ship UXR-001 with the cross-room fix inside it.** Never fix room creation without the neutral template.
3. **Run the other P1 items** (UXR-002 to UXR-008): frozen proposal, honest sandbox and checks, guest sign-in and recovery, guest shell profile, engagement labels.
4. **Start TH-02 with governance:** a one-page component map and style lint, then the border token swap, then console-by-console migration (UXR-017, UXR-041).
5. **Close the register gaps** at the next reconciliation (32, part 7).
6. **Verify on Oracle and a production build** if D-13 says Oracle is the release environment (UXR-046).
7. **Run round 1 of the usability study** in 23 on the current build to set a human baseline, then round 2 after the first wave.

## 14. Document map

| File | Purpose |
|---|---|
| 00 | Executive summary |
| 01 | As-built discovery |
| 02 | Source requirements traceability |
| 03 | Screen inventory |
| 04, 05 | Persona assessment and persona-screen-journey matrix |
| 06, 07 | Journey inventory and end-to-end journey assessment |
| 08, 09 | P0 to P5 business alignment and strategic vision alignment |
| 10 | Information architecture |
| 11 | Screen-wise scores |
| 12 | Critical experiences |
| 13, 14, 15 | Design system, accessibility, responsive and languages |
| 16, 17, 18 | AI and trust, performance and resilience, engagement analytics |
| 19, 20, 21 | Findings register, remediation backlog, excellence traceability |
| 22 | Release readiness scorecard |
| 23 | Real-user usability test plan |
| 24 | Open decisions |
| 25 | Strengths and reuse |
| 27, 28, 29 | Complexity and friction, simplification register, configuration versus standardisation |
| 30, 31 | Environment equivalence, assessment coverage |
| 32 | Independent challenge report |
| 33 | Automation value chain |
