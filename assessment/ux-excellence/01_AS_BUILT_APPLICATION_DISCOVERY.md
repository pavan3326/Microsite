# 01 As-built application discovery

Deal Studio (internal studio) and Deal Room (prospect room). Baseline master at 6c2a495, assessed 10-Dec-2026. Assessment only: no application file was changed.

## Summary

- **Two Angular apps, one Spring Boot service, one database schema.** The studio serves 23 internal and partner personas across 10 consoles. The room serves four prospect personas in one console. Both share a copied component library (wc-ui) and a core library (wc-core).
- **93 screens are inventoried** (`work/DISC/screen_inventory.csv`): 74 in the studio, 19 in the room. 73 studio routes and 16 room routes plus the invite page are live in code. Two room pages (DR-ROOM-14, DR-ROOM-15) are documented but not built. One studio page (AS-SCR-002) exists in code but is not routed.
- **240 service endpoints** sit behind the screens (`work/DISC/api_inventory.csv`). Almost every write checks the screen policy, and 90 endpoints take an If-Match version.
- **The formal bid track is the most complete part.** Bid set-up, RFP import, the workbench, line sign-off and the submission lock form an audited chain with strong API tests.
- **The quick-room track is mostly stand-in.** A room approved in the studio never becomes a room a prospect can open (UXF-001, the one UX-BLOCKER, confirmed at runtime). Sandbox, sizing, proposal and engagement figures in that track run on constants or fixtures.
- **The main structural pattern is two stores per object (theme TH-01).** Rooms, guests, opportunities, proposals, sandbox state, answers, product lines and response scales each live in two places that are never joined. Eight final findings sit under this theme. One data decision unblocks most of them.
- **Maturity, by screen (static):** 53 implemented in code, 21 partially implemented, 16 on mock or simulated data, 2 documented but not built, 1 placeholder. 27 placeholders and stand-ins are logged (`work/DISC/placeholders.csv`).
- **No AI runs in the product today.** The only outbound call is a guarded fetch of the prospect's public website for a brand preview. MSOCK and the Spatial Graph are not wired.

## How to read this

| Label | Meaning |
|---|---|
| Observed (static) | Read in code, configuration, migrations or the generated policy. Not run. |
| Observed (runtime) | Seen on the isolated in-memory H2 copy with synthetic data, business date 11 Jan 2027, 10-Dec. Dev-server builds. Not Oracle, not production. |
| Documented | Stated in the design documents (strategy, architecture, persona journeys) or the scope register. |
| Recommendation | What we propose. Not a requirement unless we name the document that asks for it. Remediation ids (UXR) are in `20_UX_REMEDIATION_BACKLOG.csv`. |

Sources: DISC (inventory, endpoints, state machines, placeholders), TECH (stack, environments, tests), AI (value chain and integrations), DSY (libraries), the three runtime workstreams, and the reconciled register in `work/RECON/`. All counts come from `work/RECON/summary.json` or the CSV named beside them.

Oracle was not exercised. The only Oracle evidence is a static comparison of 20 behaviours (`work/TECH/environment_equivalence.csv`).

## 1. Applications and boundaries

| Application | Audience | Consoles | Screens in inventory | Sign-in |
|---|---|---|---|---|
| Deal Studio (studio) | Pursuit team, leadership, product line owners, platform owners, partner | C02 to C11 | 74 (73 routed, 1 unrouted) | Staff bearer token. Demo persona picker in demo and live builds; a single sign-on stub that refuses sign-in in the production build |
| Deal Room (room) | Prospect team: business evaluator (PBE), sponsor (PSP), IT and security evaluator (PIT), procurement (PPR) | C01 | 19 (13 built pages, 2 unbuilt, 3 global pages and the invite page) | Personal invitation link that becomes a guest bearer token; a demo guest picker in demo and live builds |
| Spring Boot service | Both apps | n/a | n/a | Staff and guest tokens checked separately (staff interceptor excludes guest routes) |

Authentication boundaries (observed, `api_inventory.csv` auth_note column):

| Boundary | Endpoints |
|---|---|
| Staff bearer token through the staff interceptor | 210 |
| Guest bearer token, outside the staff interceptor, checked per room and per screen | 23 |
| Excluded from the interceptor (sign-in, session, guest session and similar) | 5 |
| Outside the API (health) | 2 |

Room isolation (observed): every guest call is checked server-side for session, own room and screen policy (UXS-026). Other rooms answer 404, not 403, so existence does not leak (UXS-070). The demo room's content is copied into every new pursuit room, which names another prospect (UXF-010). A Sales lead can reach this today by following the "Manage buying-team access" link after approval (confirmed at runtime, part of UXF-010).

Personas with no working path: the existing client (EXC) has no sign-in and its two room pages are unbuilt (UXF-071, future). The prospect IT evaluator holds Work on a studio screen (DS-SBX-04) it can never sign in to (UXF-071, UXF-101). The system persona (SYS) has no screen by design.

## 2. Technical landscape

| Layer | What is there | Evidence |
|---|---|---|
| UI framework | Angular 22, Angular Material 22, TypeScript 6, Transloco 8, Highcharts 12.2 | `app/ui/package.json` |
| UI projects | `studio`, `deal-room`, `wc-ui` (component library, copied from earlier products), `wc-core` (title, locale, export, error handling), `wc-api` (in-browser stand-in used by demo builds) | `app/ui/projects/` |
| Service | Java 21, Spring Boot 3.3.5, JDBC | `app/api/pom.xml` |
| Database | Shared migrations for H2 (Oracle mode) and Oracle; only one migration differs by vendor; insert-only audit table with a trigger on each engine | TECH notes, UXS-067, UXS-068 |
| Persistence of two areas | Commercial and sandbox state live in JSON documents, not tables (other domains moved to tables on 9-Dec) | PH-13 |
| Screen policy | One generated policy, identical in scope, both apps and the database (84 policy screens, 0 differences) | UXS-001 |
| Lazy loading | Every screen is a lazy component. An existing 9-Dec build shows about 0.97 MB initial JavaScript for the studio and 0.76 MB for the room, inside the 1.1 MB budget; build configuration unknown, indicative only | TECH notes, UXS-065 |
| Background work | Overdue-action scan every 15 minutes on the business date; library matcher runs inside RFP import | `application.yml`, PH-17, PH-18 |
| Business date | Configurable, pinned to 2027-01-11 for demos; drives overdue, link expiry and staleness | UXS-010, PH-04 |

Build modes (observed):

| Mode | Data source | Consequence |
|---|---|---|
| Default and demo builds | In-browser stand-in for bids, meetings and rooms; other calls go to the network | 49 of 69 studio policy screens cannot run without the service (UXF-019) |
| Live build | Everything except reference data goes to the service | Used for all runtime work in this audit |
| Production build | Single sign-on stub that refuses sign-in | Every journey is blocked until single sign-on exists (PH-01). Invitation links also hand guests to the staff stub (UXF-012) |

Test estate (counted by reading, not run; TECH): 36 API test files with 254 tests, all on H2. 89 UI spec files with about 585 tests. Studio and room feature specs test the in-browser stand-in, not rendered screens (UXF-052). Nothing runs on Oracle automatically (UXF-053).

## 3. Capability map

Screens per console from `work/DISC/screen_inventory.csv`. Maturity is the DISC static label.

| Console | Side | Screens | Implemented in code | Partial | Mock or simulated | Other | What it does |
|---|---|---|---|---|---|---|---|
| C01 Prospect deal room | External | 15 | 6 | 0 | 7 | 2 not built | Room home, fit, features, brand, hosting, documents, questions, plan, proposal, sandbox |
| C02 Sales lead workspace | Internal | 13 | 11 | 0 | 2 | | Room access, My day, assisted mode, leads, bid decision, close, sandbox request, handover, prospect brief, meetings, actions, decisions |
| C03 Deal studio | Internal | 5 | 2 | 2 | 0 | 1 placeholder | New room, check and send, room changes, campaigns; unrouted buying-team page |
| C04 Presales workbench | Internal | 13 | 12 | 1 | 0 | | Bid set-up, RFP import, scale, workbench, bulk accept, money check, expert queries, cockpit, deliverables, pre-bid, submission, kit, clarifications |
| C05 Deal desk console | Internal | 4 | 1 | 0 | 3 | | Price book, pricing, discounts, contract papers |
| C06 Leadership command centre | Internal | 3 | 3 | 0 | 0 | | Pipeline, win and loss, pilot measures |
| C07 Sandbox console | Internal | 4 | 1 | 1 | 2 | | Sandbox set-up, queue, lifetime, keys |
| C08 Knowledge and content studio | Internal | 14 | 3 | 11 | 0 | | Answer library, proof, promotion, and 11 workspace screens including readiness |
| C09 Enablement hub | Internal | 2 | 2 | 0 | 0 | | Playbooks, practice rooms |
| C10 Partner portal | External | 1 | 1 | 0 | 0 | | Partner deals |
| C11 Admin and configuration | Internal | 11 | 5 | 6 | 0 | | People and access, owner groups, lists, product lines, and 7 governance screens |
| No console (global pages) | Both | 8 | 6 | 0 | 2 | | Studio home, sign-in, not available and signed out pages in both apps; room invite page |
| **Total** | | **93** | **53** | **21** | **16** | **3** | |

Where the strength sits: C04 is the most mature console. Seven of its 13 screens are house-standard pages (DSY), and the rest still follow the bid in the address with record ids in the address and server-driven actions (UXS-004, UXS-037). C08 and C11 are thinnest, because 18 of their screens share two generic page components that fall below the house pattern (UXF-042).

## 4. Routes

| App | Route pattern | Count | Notes |
|---|---|---|---|
| Studio | `/<area>/ds-xxx-nn` per policy screen | 69 | All in the studio built-screens list; each route has a persona guard (`canMatch`) |
| Studio | `/home`, `/login`, `/no-access` and unknown, `/signed-out` | 4 | Every persona lands on `/home` (DS-HOM-01) |
| Room | `/home` (DR-ROOM-01) and `/<area>/dr-room-nn` for 02 to 13 | 13 | Area routes are built from the room built-screens list, so the menu never offers an unbuilt page (UXS-003) |
| Room | `/login`, `/no-access` and unknown, `/signed-out` | 3 | |
| Room | `/invite` | 1 | AS-SCR-001; strips the token from the address bar (UXS-028) |
| Not routed | DR-ROOM-14, DR-ROOM-15, AS-SCR-002 | 3 | Documented or orphaned |

Context travels in the address only: `?bid=` on presales screens, `?room=` on some room screens, lane and line on the workbench. It is lost on menu moves and dropped between several room screens (UXF-008). See document 10.

## 5. Modules

Service modules by endpoint count (`api_inventory.csv` module column):

| Module | Endpoints | Module | Endpoints |
|---|---|---|---|
| admin | 42 | meeting | 13 |
| room | 41 | commercial | 11 |
| bid | 30 | enablement | 11 |
| pursuit | 23 | engagement | 7 |
| knowledge | 16 | submission | 5 |
| library | 16 | config, iam, sandbox | 3 each |
| bidsetup | 14 | health | 2 |

UI feature areas mirror these: admin, bid set-up, workbench, submission, library, knowledge, pursuit, commercial, sandbox, engagement, enablement, partner, meetings, and the room features.

## 6. API inventory summary

From `work/DISC/api_inventory.csv` (240 rows).

| Measure | Count |
|---|---|
| Endpoints | 240 |
| GET / POST / PUT | 85 / 127 / 28 |
| Take an If-Match version (412 on a stale write) | 90 |
| Take an Idempotency-Key (creates and guest asks) | 17 |
| No traced screen or permission check | 11 (session, health, lists, the counts endpoint, guest session; open by design or checked another way) |

Error contract (observed): one problem body for every refusal, with a code and a plain sentence (UXS-061). Unmapped database refusals become a generic "Something went wrong on our side. Try again." even when retrying cannot help (UXF-053).

## 7. Integrations

| Integration | State | Evidence |
|---|---|---|
| Prospect website fetch for brand colour and title | Live outbound call, guarded against private addresses and redirects (UXS-009). The intake page says "we do not crawl websites", which does not match (UXF-057) | PH-26 |
| Single sign-on (workforce) | Stub that refuses sign-in, honest in code (UXS-005) | PH-01 |
| Email and notifications | Invite flow previews the email and shows the personal link once (UXS-081). The service writes outbox rows, which tests assert; we did not trace delivery. Notifications are switched off in both shells (UXF-013). "Send chase reminder" only writes a log (UXF-034) | TECH notes, INT notes |
| Sandbox provisioning | No provisioning behind any step; the operations page says so (UXS-008). The room's sandbox page always says ready (UXF-002) | PH-10 to PH-12 |
| MSOCK (product knowledge) | Selectable as a source, nothing behind it; offered in the UI as if it were real (UXF-110) | AI notes |
| Spatial Graph | Not wired; planned later (UXF-110) | AI notes |
| AI drafting and minutes reader | Library lookup and a rules-based reader stand in behind the right seams (UXS-074). "Written by AI" appears on demo seed lines with no AI behind them (UXF-056) | PH-16 |
| Room activity telemetry to the studio | Works only for the fixture room pair; engagement scores are fixtures (UXF-017) | PH-15 |

## 8. Data flow, and the two-stores-per-object pattern (TH-01)

The intended flow runs lead, bid decision, bid or quick room, room published to the prospect, proposal accepted, handover. In the build, each step writes its own record and the next step reads a different one.

```mermaid
flowchart LR
  subgraph Studio
    L[Lead / opportunity<br/>sales register]
    B[Bid opportunity<br/>bid register]
    PR[Pursuit room<br/>studio room record]
    DP[Desk proposal<br/>commercial document]
    SR[Sandbox request<br/>sandbox document]
  end
  subgraph Room
    GR[Guest room<br/>room record guests open]
    RP[Room proposal<br/>room document]
    RS[Room sandbox view<br/>always ready]
  end
  L -. not linked .- B
  PR -. never creates .- GR
  DP -. never read by .- RP
  SR -. ignored by .- RS
```

| Object | Copy 1 | Copy 2 | Linked? | Finding |
|---|---|---|---|---|
| Deal room | Pursuit room, made on DS-STU-01/02 | Guest room, the one prospects open; only the demo migration creates one | No | UXF-001 (blocker, runtime confirmed), UXF-010 |
| Room guests | Pursuit guests, used only by the unrouted AS-SCR-002 | Guest seats on DS-SEL-01 | No | UXF-067 |
| Opportunity | Lead P0 to P5 on DS-SEL-04/05/06 | Bid opportunity on DS-BID-01 | No; bid set-up never reads the bid decision | UXF-004 |
| Proposal | Desk proposal with approved discount | Room proposal recomputed from live selection and constants on every read | No; nothing sets a desk proposal to shared | UXF-009 (runtime: the accepted figure changes after acceptance) |
| Sandbox | Studio request lifecycle | Room view hard-coded ready, fixed address | No | UXF-002 (runtime observed) |
| Answers | Governed library table, used by the matcher | Knowledge workspace table, counted by readiness | No | UXF-018 |
| Product line | Admin and configuration tables | Knowledge workspace table; New room offers a third list | No | UXF-018, UXF-041 (runtime: three sets of names) |
| Response scale | Per-bid scale | Admin library scale | No | Recorded in DISC state machines |

Pricing and sandbox screens are also tied to the demo room whatever room is in view (UXF-005). The eight findings under TH-01 are UXF-001, 002, 004, 005, 009, 010, 018 and 067 (`summary.json`). Open decision Q-DISC-002 asks which store is canonical for product lines and answers; Q-DISC-006 asks whether the two opportunity registers are one.

The backlog turns TH-01 into a short list of data decisions rather than screen fixes: UXR-001 (approval creates the prospect room from a neutral template), UXR-002 (the room proposal is the desk version, frozen on acceptance), UXR-003 (the room sandbox reads the real request), UXR-009 (one record context across the studio), UXR-010 (one opportunity record as parent of bid and rooms), UXR-011 (readiness reads the canonical tables) and UXR-044 (remove the unrouted team page and second guest model, needs approval).

The knowledge readiness check (DS-KNW-11) was built on 10-Dec by the same session that coordinated this audit. We report it like any other screen. Its design is sound: checks are computed live and each gap links to its fix (UXS-006, UXS-086). Three defects stand: it counts tables its own fix links cannot change (UXF-018, partly refuted at runtime because the knowledge fix link does clear its check), it says "Ready to publish" at 3, 4 or 5 of 6 checks (UXF-061), and a gap clears by typing a file name and row counts (UXF-062).

## 9. State machines

Full transitions and enforcement points are in `work/DISC/state_machines.md`. Summary:

| Object | States | Enforced | Notes |
|---|---|---|---|
| Bid | OPEN, SUBMITTED, LOCKED, WITHDRAWN | Service and DB check | WITHDRAWN allowed by DB only; no transition in code |
| Requirement line | DRAFTED, IN_EDIT, SIGNOFF, RETURNED, APPROVED, CHANGED, LOCKED | Service; four eyes; approval lost on money or date change | Strongest machine in the product (UXS-004, UXS-073) |
| RFP import | UPLOADED, MAPPED, COMMITTED, REPLACED | Service, step-gated | Counts reconciled per section (UXS-077) |
| Pursuit room | draft, in_review, returned, published | Service | Publish sets a placeholder link (PH-08). Three of four guards start as pass (UXF-003) |
| Guest room | DRAFT, LIVE, CLOSED | DB check | Only the demo room exists |
| Lead | P0 to P5, outcome, verdict | Service, stage fields | Advance to P5 at P4 skips closing details (UXF-024) |
| Desk proposal and discount | draft, awaiting-approval; pending, approved, rejected | Service | 5 and 18 percent limits are literals; price book limits not read (UXF-014). "shared" is never set |
| Room proposal | change_requested, accepted | Service | Accepted is final, but figures are not frozen (UXF-009); validity never enforced (UXF-072) |
| Sandbox request | requested to reclaimed, seven states | Service, OPS only | No provisioning; room view ignores it (UXF-002) |
| Library answer and proof | DRAFT to RETIRED; DRAFT to CONFIRMED or NOT_COVERED | Service | Derived stale and expired views |
| Knowledge workspace | Mostly single-state records | Readiness publish refused unless every computed check passes | See section 8 |
| Grant request, access review, config release | PENDING to WITHDRAWN; OPEN to CONFIRMED; draft to rolled_back | Service | Six governance screens save records nothing applies (UXF-021) |
| Meetings and actions | RECORDED, DRAFTED, CONFIRMED; DONE and DROPPED need a closing note | Service and DB | Overdue job on the business date |
| Identity | User ACTIVE, DISABLED, LEFT; guest INVITED to REMOVED | Service | Sign-out refuses the token afterwards |

Time is decided by four sources: the UTC service clock, the pinned business date, the database clock and the session clock. Decision stamps use the real clock, so an acceptance can predate the version it accepts (UXF-060, runtime observed). On Oracle a new grant may not work for hours if the host is not on UTC (UXF-051, environment-dependent, not verified).

## 10. Placeholders and stand-ins

27 items in `work/DISC/placeholders.csv` (PH-01 to PH-27). The ones that matter most to a reader of this document:

| Item | Current behaviour | UI honest? | Finding |
|---|---|---|---|
| Single sign-on (PH-01) | Stub refuses sign-in in production builds | In code, yes; the person sees only the stub message | UXF-012 for guests |
| Published room link (PH-08) | Reserved demo link; no guest room created | Yes: "Approval creates a reserved demo link, not a live external room" | UXF-001 |
| Room guard checks (PH-09) | Three created as pass, one cleared in one click | No: shown as passed | UXF-003 |
| Room sandbox status and launch (PH-10, PH-11) | Always ready, launch simulates success | No | UXF-002, UXF-011 |
| Commercial and sandbox in JSON documents (PH-13) | Stand-in persistence | Not visible to people | TH-01 |
| My day questions and actions (PH-15) | Fixed signals in code | Partly: leadership page says signals are a prompt, not a forecast | UXF-017 |
| Room templates and discount limits (PH-22, PH-23) | Hard-coded | No | UXF-022, UXF-014 |
| Default demo record when no context (PH-24) | Workbench, meetings, submission and assisted mode open the demo record | No | UXF-008 |
| Record-only uploads (PH-25) | A typed file name stands for a file | No | UXF-042, UXF-062 |
| IT evaluator sandbox keys (PH-03) | Studio screen the IT evaluator cannot reach | Not mentioned in the room | UXF-071 |
| Demo clock (PH-04) | Business date pinned; some dates hard-coded | Not stated to guests ("Business date" leaks into their menu) | UXF-107 |
| Demo sign-in pickers (PH-02) | Staff pick a persona card, guests pick one of four demo guests; refused by the service outside demo mode | Partly: the room picker says it is not real security | Guests also see Reset demo data and Switch user (UXF-066) |
| Demo migrations in every profile (PH-19) | Demo bid, people, room, library and partner data seeded on both database profiles | Not visible to people; seeded names are synthetic | Must be removed before real data. Root of UXF-010 |
| 10-Dec write sweep items (PH-27) | Checked in code only: meeting create returns 200, not 201; assisted mode opens the first room; sandbox mark-failed sends a failure note; a read-only Sales lead holds the proof-use right that lets them pick proof; knowledge add buttons have no test ids. Past requests, restored order and the approve message were not settled | Mixed | No final finding of its own. Assisted mode opening the demo room is part of UXF-005. Not exercised at runtime |

## 11. Maturity counts

By screen, from `work/DISC/screen_inventory.csv` (static labels):

| Maturity | Studio | Room | Total |
|---|---|---|---|
| Implemented in code but not runtime verified | 44 | 9 | 53 |
| Partially implemented | 21 | 0 | 21 |
| Implemented using mock or simulated data | 8 | 8 | 16 |
| Documented but not implemented | 0 | 2 | 2 |
| Placeholder or concept only | 1 | 0 | 1 |
| **Total** | **74** | **19** | **93** |

What runtime added: every routed studio screen (73) and every built room page (13) rendered on the H2 copy with zero console errors (UXS-087, UXS-095). That proves the pages load and show their heading. It does not upgrade their maturity label, because we did not exercise each function. 34 final findings were checked at runtime (`summary.json`).

By finding (`summary.json`): 110 final findings from 150 drafts after 40 merges, 0 refuted. Severity: 1 UX-BLOCKER, 16 UX-HIGH, 49 UX-MEDIUM, 42 UX-LOW, 2 UX-FUTURE. Environment: 33 H2 only, 73 static analysis, 4 environment-dependent. 102 strengths are recorded.

## 12. What we did not test

- Oracle. No connection was made. Time-zone, byte-length and restart behaviour on Oracle are static predictions only (UXF-051, UXF-053, UXF-054).
- A production build. Load figures and bundle sizes are dev-server or indicative (UXF-102).
- Tablet and desktop sizes other than 1440 px, and browsers other than Chromium. Only 1440 and 390 px were rendered (document 15).
- Write actions beyond the runtime confirmation scripts. Forms behind add and edit buttons were not opened in the visual sweep.
- Background jobs, outbox delivery and email.
- Real assistive technology (screen readers). Only axe and the accessibility tree.
- Real users. No usability testing has happened.
