# DISC: discovery and inventory notes

Workstream: application discovery for Deal Studio (studio app) and Deal Room (deal-room app).
Environment: static analysis only. We read files and ran small read-only scripts. We did not build, run, test or open a browser. Nothing here is runtime verified.

## What we produced

| File | What it holds |
|---|---|
| screen_inventory.csv | 93 rows: every screen in both apps, with route, component, menu label, personas, maturity, backing endpoints, mock coverage and stand-ins |
| api_inventory.csv | 240 service endpoints, with controller line, handler, role or screen check, If-Match and Idempotency-Key use |
| state_machines.md | Lifecycles per business object, plus a table of objects that are kept twice |
| placeholders.csv | 27 placeholders and stand-ins (PH-01 to PH-27), each answering the METHOD placeholder questions |
| coverage_seed.csv | Proposed coverage tier for 93 screens and 86 journeys |
| findings.json | 15 findings |
| strengths.json | 10 strengths |
| questions.json | 6 open product-owner decisions |

## Count reconciliation against seed_summary.json

| Item | Seed | Ours | Why they differ |
|---|---|---|---|
| Policy screens | 84 | 84 | Same. The seed policy, both UI policy files and the SQL policy agree with 0 differences. |
| Studio route ids | 73 | 73 | Same: 69 studio screens plus DS-GLB-00, DS-GLB-12, DS-GLB-13 and DS-HOM-01. All 69 are in the studio built-screens list. |
| Room route ids | 4 | 16 routed | The seed parser read only literal route ids (DR-GLB-00/12/13, DR-ROOM-01). DR-ROOM-02 to DR-ROOM-13 are routed through the area routes built from built-screens.ts. Only DR-ROOM-14 and DR-ROOM-15 are not routed. |
| policy_screens_not_routed | 14 (DR-ROOM-02..15) | 2 (DR-ROOM-14, DR-ROOM-15) | Same cause. We mark 14 and 15 as documented but not implemented. |
| routed_not_in_policy | 7 | 7 plus 2 AS ids | The 7 global pages match. We add AS-SCR-001 (the room invite page, whose route data reuses DR-GLB-00) and AS-SCR-002 (buying-team.page.ts, present in code but not routed). |
| Inventory rows | n/a | 93 | 84 policy screens + 7 global pages + 2 AS ids. |
| Journeys | 86 | 86 | Same UJ ids. 10 have no carrying screen (UJ-A01, A05, A06, A11, B09, C16, E05, F05, F06, I02); we mark them static only. |
| Brief journeys BJ-01..36 | absent | absent | METHOD names them, but the seed has no BJ ids. We did not invent them. Later stages should use UJ ids or get the BJ list added to the seed. |
| Endpoints | n/a | 240 | Not in the seed. 90 read If-Match. 11 have no traced screen or permission check: session, health, lists, the counts endpoint (method name clash in our trace) and guest session. These are expected to be open or are checked another way; see api_inventory.csv auth_note. |

## Maturity of screens

| Maturity | Screens |
|---|---|
| Implemented in code, not runtime verified | 53 |
| Partially implemented | 21 |
| Uses mock or simulated data | 16 |
| Documented but not implemented | 2 (DR-ROOM-14, DR-ROOM-15) |
| Placeholder | 1 (AS-SCR-002) |

Mock coverage in the studio dev and demo builds: 25 screens fully answered by the browser mock, 8 partly, 49 not at all. Only the live build, which proxies to the service, serves the rest (F-DISC-006).

## Coverage tiers proposed

| Tier | Screens | Journeys |
|---|---|---|
| Full | 19 | 19 |
| Deep runtime | 49 | 40 |
| Representative visual | 22 | 17 |
| Static only | 3 | 10 |

Full tier goes to the critical journeys: quick room intake to approval to guest visit, the bid line lifecycle, the commercial desk, the room proposal and sandbox. Static only is for screens or journeys with nothing routed to exercise.

## Main things we found

1. The quick-room journey breaks between the studio and the room. Approval shows a made-up live link, and no guest room is ever created (F-DISC-001, blocker).
2. Several objects are kept twice and never joined: rooms, guests, opportunities, proposals, answers and product lines. This is the root of F-DISC-002, 004, 007 and 014. See the table at the top of state_machines.md.
3. Some screens look live but run on fixed data: room sandbox status, My day questions and actions, guard checks (F-DISC-003, 005, 012).
4. Admin governance screens record intent that nothing applies (F-DISC-009, 010).
5. The knowledge and admin workspace pages fall below the house pattern of the dedicated pages (F-DISC-011).

## Strengths worth keeping

The generated screen policy agrees everywhere. The server checks screens and versions on almost every write. The deal room never shows an unbuilt page. Single sign-on and demo sign-in fail honestly. Readiness is computed with fix links. The audit screen reads the real audit table.

## Method and limits

- We traced endpoints by reading controller annotations and following service methods two levels deep. A role check further down could be missed; we hand-fixed the cases we spotted.
- Maturity labels come from code reading. "Implemented" means the path exists end to end in code, not that it works.
- Mock coverage was worked out by comparing the mock domain list with API roots and mock handlers.
- We did not run accessibility scanners, privacy checks, performance checks or any browser flow. Those are for later stages.
- We did not open the secrets file, any database, the local demo pack, the RFP files or the database details file.
- Demo names quoted (RM-AH-2027, ROOM-1001, the seeded bank in fixtures) come from repo migrations and fixtures.
