# PER: persona experience, learnability and complexity

Workstream PER. Static analysis only. Baseline master at 6c2a495, read 10-Dec-2026.
We read files and ran small read-only Python scripts. We ran no build, test, server or browser.
No user testing has happened. Every learnability, efficiency and memorability read below is heuristic.

Outputs in this folder:
- `persona_matrix.csv`: one row per persona (29).
- `journey_complexity.csv`: seven critical journeys (PJ-01 to PJ-07).
- `findings.json` (13), `strengths.json` (7), `questions.json` (6).

## 1. How we built the matrix

Sources, in order of authority:
1. The generated policy: `app/ui/projects/studio/src/app/policy/policy.generated.ts` (69 studio screens) and the deal-room copy (15 room screens). Each screen lists who may open it and in which mode (Work, Review, Read).
2. The menu rule in code: `core/consoles.ts:61-89` and `shell/nav.config.ts:72-86`. A screen is in the menu only for Work and Review. Read screens are meant to open from the record they belong to. Rail consoles come from `areaCapabilitiesFor()`, which is computed on the client from the same rule (`core/session/service-session.ts:73`).
3. Landing: every studio persona lands on `/home` (DS-HOM-01) by `landingGuard` (`app.routes.ts:15-19`). Every guest lands on the room home (deal-room `app.routes.ts:15`).
4. Documented landings and journeys: `design/01_strategy.md:22-42` (lands on), `design/03_persona_journeys.md`, `work/seed_journeys.csv`.

Reachability of Read screens. We built a static link graph from every `routerLink` and `router.navigate` in `features/`. Cross-screen links exist only here:
- Engagement: Pipeline to My day and Prospect brief; My day to Leads and Prospect brief; Prospect brief to My day.
- Pursuit: Leads to Bid or no bid and Won or lost; New room to Check and send; Check and send to Room changes and Room access.
- Bid set-up: Set up a bid, Import the RFP and Scale link to each other and to Workbench. Submission links blockers to Workbench.
- Meetings: the four meeting screens link to each other.
- Readiness: each gap links to its fix screen. Product lines links to Owner groups.

A Read grant counts as reachable if a screen the persona can open links to it, directly or through other reachable screens. Confidence is Medium: a link built in a way our grep missed would make a screen reachable that we list as not. Typed addresses always work for a listed persona; we do not count that as reachable.

Result: 60 of 74 studio Read grants have no entry point (F-PER-002). The room app does not have this problem, because its home lists every page the guest may open, Read pages included (S-PER-001).

## 2. Persona read, by group

Each line: what the persona sees, what they need but cannot reach, and the heuristic read. Full detail is in `persona_matrix.csv`.

### Pursuit team

- **SEL, Sales lead.** Rail: Sales lead workspace (12 items), Deal studio (3), Enablement (Practice rooms), Partner (Partner deals, review). 17 menu items across four consoles, the most of any persona. Knowledge is not on the rail because Proof, Media and Templates are Read. Lands on generic Home, not the deal view the strategy names (01_strategy.md:31). Cannot reach Submission blockers, Bid cockpit, Pricing, Discounts, Sandbox lifetime, Playbooks, Proof or Media. Sandbox request is fixed to one seeded room. A room made in New room never reaches Room access. Heuristic: learnability medium, efficiency low, memorability low.
- **FNL, Functional lead.** Rail: Presales (Scale, Workbench, Bulk accept, Ask an expert, Pre-bid, Clarifications) and Sales lead workspace (meetings). The workbench is strong for this role. But opened from the menu it always loads the demo bid, with no switcher. The only path to a second bid is Scale, pick the bid, then the Workbench link. Heuristic: learnability high inside the workbench, efficiency high per line and low across bids.
- **TEC, PRV, SIZ, LEG.** Each works the workbench and one or two more screens. None can reach the bid plan and due date (DS-BID-01 Read). PRV review queue is the workbench Needs you lane, which is right. Heuristic: medium on all three.
- **BID, Bid manager.** Ten Work screens, all in Presales plus meetings. Re-picks the bid on seven screens. Types the RFP due date the SEL already entered. Cannot see the bid decision. Section owners start empty. Heuristic: learnability medium, efficiency low, memorability low.
- **COM, Commercial.** Money check, scale money rules, line sign-off, Pricing, Discounts, meetings. Pricing is fixed to one seeded room. Cannot reach the price book it prices from (Read), though Pricing shows the active book as a stat. Heuristic: medium, low beyond the demo room.
- **FAP, Final approver.** Three Review items across two consoles: Check and send, Room changes, Submission. Cannot reach the kit from Submission, and the kit is not in the submission check. Heuristic: medium.

### Leadership

- **BUH, BU head.** No Leadership console on the rail. Pipeline, Win and loss and Pilot measures are Read. All 12 Read grants have no entry point. Lands on Home with three approval links. The brief puts leadership visibility at item 4 (03_persona_journeys.md:19) and B1 in slice 1. Heuristic: learnability low, efficiency low, memorability low. This is the weakest persona experience in the studio (F-PER-001).

### Product line owner group

- **PLA.** Product lines, Owner groups, Knowledge upload, Readiness. Readiness is the best cross-role screen in the studio: derived checks with Fix links (S-PER-003). Five Read grants unreachable. No preview of a sample room.
- **CED.** 13 menu items across Knowledge and Presales (Ask an expert alone on the Presales rail). Cannot reach Readiness to see what is missing.
- **PLP.** Seven Review screens across Knowledge and Admin. No approvals queue. No preview as each prospect role on Readiness.
- **CMO, SBO, RGO.** Small, clear menus (one or two screens). SBO cannot reach its line's sandbox queue; RGO cannot reach the Journeys view of its region.

### Platform owners

- **SOP.** Leadership console (Win and loss, Pilot measures), Lists, Response scales. Pipeline sits in its own console but is Read, so not in its menu.
- **OPS.** Sandbox queue and lifetime. Four Read grants unreachable, including the incoming requests and issued keys.
- **ADM, SEC.** Admin console. Read screens in their own console (Messages and Audit trail for ADM, Approval chains for SEC) are not in the menu, so siblings on the same console are unreachable.
- **ENB, MKT.** One or two screens each. Clear.

### Prospect team (room app)

- **PBE, PSP, PIT, PPR.** Land on room home, which lists every page they may open in order of value, with second-person copy. Rail shows sections where they work. This is well done (S-PER-001). Blocking dependency: the room must be a seeded room, because studio-made rooms never reach the room app (F-PER-006). PIT also holds Work on a studio screen (Sandbox keys) it can never sign in to (F-PER-013, known placeholder). Heuristic: high on all three for the four guests.
- Documented landings differ: PIT should land on architecture and security, PPR on documents and dates (01_strategy.md:40-41). The hub home with role purposes is a reasonable alternative approach.

### After the win, partner, system

- **EXC.** No sign-in, room pages 14 and 15 not routed. The brief places this later. Future capability.
- **PAR.** Partner deals only. Fine for registration; co-branded rooms are not reachable from the partner side.
- **SYS.** No screen by design.

## 3. Journey complexity (summary)

Detail, including the simplification breakdown, is in `journey_complexity.csv`. Counts come from the templates and code, not from timing. Scores are heuristic, on 70 of 100 weight (visual hierarchy, accessibility and performance not assessed), and never offset a blocker.

| Key | Journey | Screens | Steps | Required fields (prefilled) | Hand-offs | Waits | Heuristic score |
|---|---|---|---|---|---|---|---|
| PJ-01 | Bid lifecycle | 11 | 20 | 36 (9) | 6 | 5 | 62.9 |
| PJ-02 | RFP import and answer | 5 | 9 | 10 (2) | 3 | 2 | 77.1 |
| PJ-03 | Approvals and commercial | 9 | 8 | 6 (1) | 5 | 2 | 55.7 |
| PJ-04 | Room set-up and invite | 5 | 10 | 8 (4) | 3 | 1 | 45.7, blocker |
| PJ-05 | Sandbox request | 4 | 5 | 4 (3) | 3 | 2 | 47.1 |
| PJ-06 | Knowledge readiness | 8 | 9 | 8 (derived) | 5 | 4 | 70.0 |
| PJ-07 | Proposal and submission kit | 5 | 7 | 10 (0) | 3 | 2 | 62.9 |

Patterns across journeys:
- **Context is carried by address only, and often dropped.** Bid context (`?bid=`) is lost on every menu move. Room context (`?room=`) is dropped from Check and send to Room access, and Pricing and Sandbox request ignore it entirely. One shared context pattern fixes four journeys.
- **Hand-offs have no signal.** Notifications are off and Home has no queue. Every wait in the table is a wait the next person discovers by opening a screen.
- **What is known is asked again.** Due date twice, section owners by hand though the template names the role, room intake without the lead.
- **The work screens themselves are good.** Import, workbench, readiness and submission each follow their own state well. The friction sits between screens.

Simplification breakdown, across all seven:
- Eliminated: second due date entry; typed kit filenames for annexures already held; the forever-pending executive discount.
- Automated: propose section owners from ownerRole; push sandbox ready to My day; enforce readiness on room creation.
- Prepopulated: opportunity, region and line on New room from the lead; room on Pricing and Sandbox request from the room in view.
- Deferred: Day 0 target from sandbox request to handover.
- Shared component: one bid context header for C04; one room context; a My work and approvals strip on Home; kit as a seventh submission check.
- Retained: set-up wizard gap list; import stepper; Needs you lane; bulk accept policy; readiness Fix links; room home hub; decision notes.

## 4. Known placeholders touching personas

| Placeholder | Requirement | Current behaviour | UI honest? | Journey impact | Read |
|---|---|---|---|---|---|
| Sandbox keys (DS-SBX-04) | UJ-F04, PIT gets keys | Studio screen; PIT cannot sign in; OPS Read unreachable | No mention in the room; studio page reads as live | Low now | Future evolution (F-PER-013) |
| SEL-03 opens newest room | Assisted mode on the room in hand | Opens a default room | Not stated | Same root as room context loss | Folded into F-PER-006 and F-PER-007 remedy |
| KNW-07 read-only SEL can pick proof | SEL finds proof for a pursuit | Only by typed address (no entry point) | n/a | Low | Folded into F-PER-002 |
| Single sign-on | ARX sign-in | Demo cards and login; banner says demo | Yes | None for persona design | No finding |

## 5. What we did not assess

- Runtime behaviour. Nothing here is runtime verified; F-PER-006 in particular should be confirmed on the H2 stack by RUN.
- Server enforcement of the never-rules in 01_strategy.md:24-33 (for example COM never changes a fit code). The UI defers to server actions; we did not trace each.
- Whether My day (DS-SEL-02) shows anything useful for BUH, who can only reach it through Pipeline.
- Visual hierarchy, accessibility and performance (other workstreams).
