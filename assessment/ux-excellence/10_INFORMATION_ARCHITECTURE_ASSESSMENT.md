# 10 Information architecture assessment

Deal Studio (internal studio) and Deal Room (prospect room). Baseline master at 6c2a495, assessed 10-Dec-2026.

## Summary

- **The studio works as loosely connected functional consoles, not as one deal-centric experience.** Navigation is by role, then console, then screen. Nothing carries the deal across consoles. The bid console is the exception: inside presales the bid travels in the address and screens never guess.
- **The room works as a coherent hub.** Every guest lands on a home that lists every page they may open, in order of value (UXS-018). The rail and section tabs follow the same list, and nothing unbuilt is ever offered (UXS-003).
- **Read screens are mostly unreachable in the studio.** The menu shows only Work and Review screens. Read screens are meant to open from their record, but records rarely link to them. Statically, 60 of 74 studio Read grants have no entry point (UXF-007). At runtime we sampled 10 Read grants across six personas: 1 was reachable by clicking (`evidence/runtime/i5_reachability.json`).
- **The BU head has no way into leadership.** The rail shows Home, Sales lead workspace and Deal desk. The three leadership pages open only by typed address (UXF-006, confirmed at runtime).
- **Record context is lost between screens.** Bid context drops on every menu move and three different patterns choose the bid. Room screens open their first record, and links between them drop the room id (UXF-008).
- **Nothing tells a person what is waiting for them.** Home is a link list. Notifications and search are switched off in both shells (UXF-013).
- **The fixes are proportionate.** One shared record-context pattern, a quieter "See also" group or record links for Read screens, a BU head entry to leadership, and a "Waiting for you" block on Home built from data the server already returns. No new modules are needed.

## How to read this

| Label | Meaning |
|---|---|
| Observed (runtime) | Seen on the isolated in-memory H2 copy with synthetic data, 10-Dec. Dev-server builds. Not Oracle, not production. |
| Observed (static) | Conclusive in code or the generated policy, not run. |
| Documented | Stated in the design documents (strategy, architecture, persona journeys). |
| Recommendation | What we propose. Proportionate to the finding. Remediation ids (UXR) are in `20_UX_REMEDIATION_BACKLOG.csv`. |

Sources: PER (persona matrix, link graph, journey complexity), INT (internal productivity), ROOM, RUN-CONFIRM (reachability sample, BU head, timed journeys), RUN-VISUAL and RUN-ROOM (shell, keyboard, rails), reconciled in `work/RECON/`.

## 1. Navigation model

### Studio

| Element | What is built | Evidence |
|---|---|---|
| Shell | Shared app shell with header, side rail, bottom bar and a More sheet on phones, nav drawer | Studio shell template; UXS-091, UXS-092 |
| Landing | Every studio persona lands on generic Home (DS-HOM-01): their Work and Review screens as links, grouped by console, one line of purpose each | PER notes; `app.routes.ts:15-19` |
| Rail | Consoles where the persona holds at least one Work or Review screen | `core/consoles.ts:61-89`; `nav.config.ts:72-86` |
| Menu rule | Work and Review screens appear. Read screens do not; they are meant to open from the record they belong to | PER notes |
| Header | Notifications, search and assistant switched off | `shell-layout.component.html` |
| Breadcrumbs | None used in either app | Static search, 0 uses of `wc-breadcrumbs` |
| Command palette | Present in the library; not found in either shell template | DSY inventory; static search |
| Deep links | Every screen has its own address. Presales screens carry `?bid=`; the workbench also keeps lane, line and view | UXS-037 |
| Access misses | One neutral "not available" page for unknown or not-granted addresses, with no hint of who can grant access | TECH notes |

### Room

| Element | What is built | Evidence |
|---|---|---|
| Landing | Room home for every guest: lead's note, what we heard, next step, team, page cards tagged "For you to do" | UXS-018 |
| Rail | Areas where the guest works on at least one page | UXF-076 |
| Section tabs | Pages within an area; correct tab pattern | UXS-058 |
| Area roots | Send a guest to their first page in that area | RUN-ROOM notes |
| Shortcuts | G then H, F, T, P, Q, listed in Help | UXF-104 |
| Access misses | One "not available" page for unknown, unbuilt and not-granted addresses | UXS-098 |

## 2. Menus by persona

Menu sizes from `work/PER/persona_matrix.csv` (menu_screen_count). Read reachability is the static link-graph result.

| Persona | Rail consoles | Menu items | Read grants | Read grants with a link in |
|---|---|---|---|---|
| SEL Sales lead | C02, C03, C09, C10 | 17 | 14 | 1 (DS-MTG-04) |
| FNL Functional lead | C02, C04 | 9 | 6 | 3 |
| TEC Technical lead | C02, C04, C08 | 6 | 2 | 1 |
| PRV Product reviewer | C02, C04 | 3 | 3 | 2 |
| BID Bid manager | C02, C04 | 10 | 8 | 4 |
| COM Commercial | C02, C04, C05, C11 | 9 | 5 | 1 |
| SIZ Sizing, LEG Legal | C02, C04 (LEG also C05, C08) | 3, 5 | 1 each | 0 |
| FAP Final approver | C03, C04 | 3 | 4 | 2 |
| BUH BU head | C02, C05 | 3 | 12 | 0 |
| PLA, CED, PLP | C08 with C11 or C04 | 4, 13, 7 | 5, 2, 0 | 0 |
| CMO, SBO, RGO | one or two consoles | 2, 2, 1 | 0, 1, 1 | 0 |
| SOP, OPS, ADM, SEC | C06, C07, C11 | 4, 2, 8, 3 | 2, 4, 2, 1 | 0 |
| ENB, MKT, PAR | C09; C03 and C11; C10 | 2, 2, 1 | 0 | n/a |
| PBE, PSP, PIT, PPR (room) | C01 | 4, 3, 4, 1 | all their pages | all, from room home |

PIT's matrix row also lists C07, because the policy gives PIT Work on the studio Developer kit (DS-SBX-04), which PIT can never sign in to (UXF-020, UXF-101). In the room, PIT's rail shows Home, Technical and Questions.

The studio rows sum to 74 Read grants on studio screens, 14 with a link in and 60 without. That is the UXF-007 count (computed from `work/PER/persona_matrix.csv`, studio screens only; the Sales lead's grant on the unbuilt DR-ROOM-14 is left out).

Observations:

- The Sales lead has the widest menu, 17 items across four consoles, and still cannot reach Submission blockers, Bid cockpit, Pricing, Discounts, Sandbox lifetime, Playbooks, Proof or Media (UXF-007).
- Knowledge does not appear on the Sales lead's rail at all, because Proof, Media and Templates are Read for them.
- Small personas (CMO, SBO, RGO, ENB, MKT, PAR) have short, clear menus. That part works.
- ADM and SEC cannot reach Read screens inside their own console (Messages and Audit trail for ADM, Approval chains for SEC).
- In the room, procurement's rail shows only Home and Questions, because both of its other pages are Read. Proposal and Documents are reachable from home cards and section tabs only (UXF-076). The same rule hides Fit and Technical from the sponsor's rail.

## 3. Reachability: the "1 of 10" result

| Evidence | Method | Result |
|---|---|---|
| Static (PER) | Link graph from every `routerLink` and `router.navigate` in the studio features; a Read grant counts as reachable if a screen the persona can open links to it, directly or through other reachable screens | 60 of 74 studio Read grants have no entry point (UXF-007). Medium confidence on the exact count |
| Runtime (RUN-CONFIRM) | 10 Read grants across six personas; crawled from Home through every in-app link (5 to 31 pages each) and scanned buttons for the screen's name | 1 of 10 reachable by clicking (`evidence/runtime/i5_reachability.json`) |

The one reachable case: FNL reaches Import the RFP from Scale, through the bid plan link, at depth 4. The nine unreachable cases:

| Persona | Screen | Pages crawled |
|---|---|---|
| SEL | DS-BID-11 Submission, DS-SBX-03 Sandbox lifetime, DS-DSK-03 Discounts, DS-KNW-07 Proof | 31 |
| BUH | DS-LDR-01 Pipeline, DS-SEL-06 Won or lost | 7 |
| TEC | DS-BID-01 Set up a bid (bid plan and due date) | 17 |
| PLA | DS-ADM-01 People and access | 9 |
| OPS | DS-SEL-07 Sandbox request | 5 |

The runtime sample rate (9 of 10 unreachable) is in line with the static count. Typed addresses work for every listed persona; we do not count that as reachable. The room does not have this problem: its home lists every page a guest may open, Read pages included.

## 4. Leadership entry

| Question | Answer | Evidence |
|---|---|---|
| Does the BU head see leadership on the rail? | No. Rail shows Home, Sales lead workspace, Deal desk | Observed (runtime), UXF-006 |
| Can the BU head open the pages? | Yes, by typed address. Pipeline, Win and loss and Pilot measures all open in full with no redirect | Observed (runtime); this refutes the challenge's guess that a typed address might land on no-access |
| Why? | BUH holds Read on all three leadership screens; consoles appear only for Work or Review | Observed (static), `areaCapabilitiesFor()` |
| Is it documented? | Leadership visibility is item 4 of the brief, and B1 is in slice 1 | Documented, `03_persona_journeys.md:19` |

SOP has Win and loss and Pilot measures in its menu but Pipeline is Read, so it is missing. Open decision Q-PER-001 asks which fix the product owner prefers: give BUH Review on DS-LDR-01 in the scope pack, or let a console whose screens are all Read show on the rail.

## 5. Record context loss

| Pattern | Where | Effect | Finding |
|---|---|---|---|
| Bid in `?bid=` only, not on menu links | All presales screens | Every menu move drops the bid. Seven screens show a picker and ask again | UXF-008 |
| Workbench silently loads the demo bid | DS-BID-04, 05, 07 | No switcher. The only path to a second bid is Scale, pick the bid, then the Workbench link | UXF-008, PH-24 |
| Submission dropdown defaults to the demo bid | DS-BID-11 | A third selection pattern | UXF-008 |
| Room screens open their first record | Room changes, discounts, pricing, contract papers, sandbox queue and lifetime, bid decision, handover | Re-picking the same deal; a risk that an approver acts on another room. The page shows a named room selector, so this is a risk, not a proven defect (CHAL) | UXF-008 |
| Links drop the room id | Check and send to Room changes and Room access; Leads to Bid decision and Won or lost | The next screen opens its own first record | UXF-008 |
| Room access ignores the room | DS-SEL-01 | After approving a new room, "Manage buying-team access" opened the seeded demo room; adding `?room=` changed nothing (observed, runtime) | UXF-001, UXF-010 |
| Pricing, sandbox request and assisted mode tied to the demo room | DS-DSK-02, DS-SEL-07, DS-SEL-03 | The record in view is ignored | UXF-005 |
| Product line resets per knowledge screen | 11 knowledge screens | `?productLine=` is read on load but not carried | UXF-042 |
| Workbench "mine" not kept in the link | DS-BID-04 | A filtered view cannot be shared or resumed | UXF-039 |

What works: presales screens never guess when there is no bid; they show a picker (UXS-023, UXS-037). New room flows into Check and send on that room (UXS-043). Readiness fix links carry the product line to the fix screen (UXS-086).

## 6. Landing pages and "what is waiting for me"

| Question the brief asks of a landing page | Studio Home | Room home |
|---|---|---|
| What do I need to do? | Links to screens, no items | Page cards tagged "For you to do" |
| What requires my attention, what decisions wait for me? | Nothing. An approver finds a waiting room, discount, version, grant or release diff only by opening each screen (UXF-013) | Next step for business evaluator and sponsor; none for IT and procurement (UXF-075) |
| What is at risk, what changed since my last visit? | Nothing | Next step shows a date three days past with no past-due cue (RUN-ROOM) |
| Where can I resume work? | Not supported; context is not remembered (UXF-008) | Home cards |

Documented: decision 1 in `design/02_architecture.md` puts a My work strip on Home, and the strategy names a landing per persona (`design/01_strategy.md:22-42`). Home's own code comment says it will be replaced by each persona's start page. The room's single hub home is a reasonable alternative to the documented per-role room landings.

## 7. Task measurements

Counts, not benchmarks. We do not invent an ideal click count.

| Journey | Clicks | Fields | Screens | Measured time (machine, no think time) | Source |
|---|---|---|---|---|---|
| RFP import to first approved answer (BID then FNL) | 5 | 1 (the file) | 2 | 0.95 s upload to 3 lines; 8.8 s to first approval, of which 7.7 s was the second person's cold sign-in and load | `work/RUN-CONFIRM/journey_timings.csv`, J-RC-01 |
| Bid set-up before import | 28 | 14 | 1 | 6.0 s after the screen was ready | J-RC-01 notes |
| Bid readiness to submission (BID then FAP) | 2 | 0 | 2 | Cold loads 7.9 s and 7.5 s | J-RC-02 |
| Knowledge readiness to publish (PLA then PLP) | 2 | 1 | 2 | Check 0.16 s; publish about 13 ms | J-RC-03 |
| Quick room to approved link (SEL then FAP) | SEL 6, FAP 1 | 2 | 2 | Not timed; ends at a demo link | J-RC-04 |

All times are from a local development server with a cold cache, on synthetic data. They are not production figures (UXF-102). They show relative cost only.

Static counts from PER's seven critical journeys (`work/PER/journey_complexity.csv`; heuristic scores, 70 of 100 weight assessed):

| Journey | Screens | Steps | Required fields (prefilled) | Hand-offs | Waits |
|---|---|---|---|---|---|
| Bid lifecycle (UJ-D01 and others) | 11 | 20 | 36 (9) | 6 | 5 |
| RFP import and answer (UJ-D03 to D07) | 5 | 9 | 10 (2) | 3 | 2 |
| Approvals and commercial | 9 | 8 | 6 (1) | 5 | 2 |
| Room set-up and invite (UJ-C01 to C04) | 5 | 10 | 8 (4) | 3 | 1, blocked by UXF-001 |
| Sandbox request (UJ-F01 to F03) | 4 | 5 | 4 (3) | 3 | 2 |
| Knowledge readiness (UJ-B01 and others) | 8 | 9 | 8 (derived) | 5 | 4 |
| Proposal and submission kit (UJ-D09 to D12) | 5 | 7 | 10 (0) | 3 | 2 |

The pattern: the work screens are efficient inside themselves. The cost sits between screens, in re-picked context, repeated entry (the RFP due date twice, UXF-025) and hand-offs nobody is told about (UXF-013, UXF-026).

## 8. Proposed refinements

Kept proportionate. Each one reuses what exists.

| Refinement | Fixes | Reuses | Scope | Backlog |
|---|---|---|---|---|
| One record-context pattern: remember the last bid and room, show it in the page header with a switcher, carry it on menu links, remove the demo-record fallback | UXF-008, UXF-005 in part, UXF-039, UXF-042 in part | Presales `?bid=` and picker pattern (UXS-037) | Medium; shared component | UXR-009; UXR-030 for UXF-039; UXR-017 for UXF-042 |
| For each Read grant, add a link from its owning record, or show Read screens in the console menu under a quieter "See also" group. Keep the generated policy as the single source | UXF-007, UXF-076 | Generated policy (UXS-001) | Small to medium; needs Q-PER-002 | UXR-013 |
| BU head entry to leadership: Review on DS-LDR-01, or show all-Read consoles on the rail | UXF-006 | Policy generator | Small; needs Q-PER-001 | UXR-013 |
| "Waiting for you" block on Home, built from what the server already returns per record (approve flags, in-review rooms, pending grants and discounts). Notifications later, when the engine lands | UXF-013 | Server action flags | Medium; needs Q-PER-006 or Q-INT-004 | UXR-014 |
| Room: next step for IT and procurement; show past-due on the next step; list only shortcuts the guest can use | UXF-075, UXF-104 | Room home and help panel | Small | UXR-035, UXR-006 |
| Not-available page: say who can grant access | TECH note, no finding | Error page | Small | none |

What we would not change: the generated policy driving menu, routes and server checks (UXS-022); the presales rule that screens never guess the bid (UXS-023); the room home hub (UXS-018); the one not-available page (UXS-098).

## 9. What we did not test

- Browser back and forward, refresh mid-task, and navigation after save, approve or reject, beyond the steps in the runtime confirmation scripts.
- Recent items, favourites and saved views: not offered in either app, so nothing to test.
- Global search and the command palette: switched off or not wired.
- Rail behaviour on tablet widths. Only 1440 and 390 px were rendered. On phones both shells swap the rail for a bottom bar, and that part was rendered (document 15).
- Whether My day shows anything useful for the BU head, who reaches it only through Pipeline.
- Real users. Every learnability judgement here is heuristic.
