# 07 End-to-end journey assessment

Deal Studio and Deal Room. Baseline master at 6c2a495, assessed 10-Dec-2026.

## Summary

- We assessed ten critical journeys. The seven internal ones come from PER's complexity study; three more (prospect evaluation, access recovery, leadership visibility) come from ROOM and the runtime sweeps.
- **One journey does not close.** Room set-up and invite ends at Check and send. A room the studio builds and approves never becomes a room a prospect can open (UXF-001, blocker, confirmed at runtime). Following the obvious next link opens the one seeded guest room, so an invite meant for a new prospect lets them see another client's room home (merged into UXF-010).
- **The work screens inside journeys are good.** RFP import, the workbench, readiness and submission each follow their own state well. Measured on synthetic data, RFP import to the first approved answer took 5 clicks and 1 field. Bid sign-off took the final approver 2 clicks. Readiness to publish took 2 clicks and 1 field.
- **The friction sits between screens.** Context is carried only in the address and often dropped (UXF-008, UXF-005). Handoffs have no signal (UXF-013). Known facts are asked again (UXF-025, UXF-028).
- **Three journeys complete but cannot yet be trusted.** The accepted proposal figure changes after acceptance (UXF-009, runtime). Readiness says "Ready to publish" at 3 of 6 (UXF-061, runtime). Room sandbox state is always "ready" (UXF-002, runtime).
- **All timings are machine time** on a development server with no human think time. They show the number of system steps and relative cost. They are not task times and not production figures.
- **No journey was tested with real users** and none on Oracle.

## How to read this

| Evidence | What it is |
|---|---|
| Static count | Screens, steps, required fields, decisions, handoffs and waits counted from templates and code by PER (`work/PER/journey_complexity.csv`). |
| Runtime count | Clicks, fields and screens actually used by a Playwright script on the in-memory H2 copy with synthetic data (`work/RUN-CONFIRM/journey_timings.csv`). |
| Machine time | Wall-clock time of the same scripts. No human reading or thinking. Cold loads include a fresh sign-in on a development server with unminified bundles. |
| Heuristic score | PER's weighted journey score on 70 of 100 weight (visual hierarchy, accessibility and performance not assessed). A score never offsets a blocker. |

Static and runtime counts differ on purpose. Static counts cover the whole documented journey, including every required field on every screen. Runtime counts cover the slice a script drove, starting from a stated state (for example "upload ready").

Journey keys: PER's journeys PJ-01 to PJ-07 are recorded here as AS-JRN-001 to AS-JRN-007 in the same order, per the METHOD correction. Documented journeys use their UJ ids. The brief's 36 journeys (BJ-01 to BJ-36, in the brief's order) were not carried in the seed; the BJ column below is our mapping, made for this document.

## 1. Journey index

| Journey | BJ (our mapping) | Personas | Maturity | Verdict | Key findings |
|---|---|---|---|---|---|
| AS-JRN-004 Room set-up, publish and invite | BJ-04, 05, 06, 07 | SEL, FAP, PBE, PSP, PIT, PPR | UI implemented but backend integration missing | Does not close. Blocker. | UXF-001, UXF-010, UXF-003, UXF-028 |
| UJ-C04 to UJ-C12 Prospect evaluation in the room | BJ-08, 10 | PBE, PSP, PIT, PPR | Seeded room only | Navigable and well written; several actions simulate success | UXF-002, UXF-011, UXF-049, UXF-075, UXF-076 |
| AS-JRN-003 Approvals, commercial and acceptance | BJ-21, 22, 26 | CMO, COM, BUH, LEG, SEL, PRV, FAP, PSP | Partially implemented | Closes, but the accepted figure is not fixed | UXF-009, UXF-033, UXF-035, UXF-014, UXF-036 |
| AS-JRN-005 Sandbox request and fulfilment | BJ-13 | SEL, OPS, SBO, PBE, PIT | Implemented using mock or simulated data | Closes in the studio; the room never reflects it | UXF-005, UXF-026, UXF-002 |
| AS-JRN-002 RFP import and answer | BJ-15, 16, 17 | BID, FNL, TEC, CED, PRV, COM | Implemented in code but not runtime verified (import and approve now observed) | Strong | UXF-008, UXF-037, UXF-038, UXF-039 |
| AS-JRN-001 Bid lifecycle | BJ-02, 18, 19 (partly) | SEL, BUH, BID, FNL, TEC, SIZ, LEG, PRV, COM, CED, FAP | Implemented in code but not runtime verified | Closes; long and repetitive between screens | UXF-025, UXF-004, UXF-008, UXF-040 |
| AS-JRN-007 Proposal and submission kit | BJ-20 (partly) | BID, TEC, SIZ, LEG, FAP | Partially implemented | Closes; kit is outside the check | UXF-027, UXF-034 |
| AS-JRN-006 Knowledge readiness | BJ-30 | ADM, PLA, CED, CMO, SBO, PLP | Implemented in code but not runtime verified (check and publish now observed) | Closes; status and gates are unreliable | UXF-018, UXF-061, UXF-062, UXF-041 |
| UJ-C04 plus session recovery: Access recovery | BJ-32 | All guests, SEL | Demo auth only | Dead ends | UXF-016, UXF-029, UXF-103, UXF-012, UXF-054 |
| UJ-H01 Leadership visibility | None in the brief list | BUH, SOP | Screens built, no entry point | Works only by typed address | UXF-006, UXF-007 |

## 2. Measured timings (machine time)

Copied from `work/RUN-CONFIRM/journey_timings.csv`. Machine time, no human think time, development server, synthetic data.

| Run | Journey | Personas | Record | Clicks | Fields | Screens | Measured |
|---|---|---|---|---|---|---|---|
| J-RC-01 | RFP import to first approved answer | BID then FNL | New bid, synthetic 3-line CSV | 5 | 1 (the file) | 2 | 0.95 s upload to 3 lines created; 8.6 s to the FNL workbench ready, of which the fresh sign-in and load took 7.7 s; 8.8 s to first approved |
| J-RC-02 | Bid readiness to submission | BID then FAP | Bid with 6 of 6 approved | 2 | 0 (note optional) | 2 | 7.9 s to BID readiness shown (cold); FAP panel ready 7.5 s later (15.4 s); time from Approve to locked not measured |
| J-RC-03 | Knowledge readiness to publish | PLA then PLP | iGCB / Wealth, 6 of 6 after our fix | 2 | 1 | 2 | 6.5 s to PLA screen ready (cold); check answered in 0.16 s; PLP panel ready at 11.9 s; publish answered about 13 ms after the click |
| J-RC-04 | Quick room to approved link | SEL then FAP | New room | SEL 6, FAP 1 | 2 | 2 | Not timed end to end (exploratory run) |

Context for J-RC-01: bid set-up before the clock took 28 clicks and 14 fields, 6.0 s after the screen was ready (cold screen 8.3 s).

What the timings tell us. The server steps are fast: 0.95 s to split an RFP, 0.16 s for a readiness check. Most of each run is cold sign-in and page load on the development server. Studio cold loads had a median of 4,638 ms to network idle across 74 loads, room cold loads 4,588 ms across 120 (RUN-VISUAL, RUN-ROOM). These are dev-server measures and must not be read as production (UXF-102).

What they do not tell us. How long a person takes to read a line, decide a fit, or find the next screen. That needs the study in 23.

## 3. Journey by journey

### AS-JRN-004 Room set-up, publish and invite (UJ-C01 to UJ-C04)

**Objective.** The sales lead builds a branded room, the final approver publishes it, and the prospect team opens it from an invitation.

**Static profile.** 5 screens, 10 steps, 8 required fields (4 prefilled), 3 handoffs, 1 wait (FAP approval). Heuristic score 45.7 on 70 of 100 weight; the blocker stands regardless.

**Observed at runtime (RUN-CONFIRM item 1).**
1. SEL on New room: name, a made-up site, Extract brand preview, two Continue clicks, Generate. 4 clicks and 2 fields. It landed on Check and send with the new room (UXS-043).
2. Mark verified, Submit: the room moved to In approval.
3. FAP pressed Approve and publish. No confirmation step. The room showed "Published demo private link" under an honest notice: "Approval creates a reserved demo link, not a live external room" (UXS-085).
4. SEL followed the room access link. It opened Room access for the one seeded guest room, not the new room. There is no room picker. Adding the room to the address changed nothing.
5. We invited a made-up guest. The invite was created in the seeded room. Opening the personal link showed the seeded room home, with that bank's needs, plan and team, to the new guest.
6. The published address in the room app said "This page isn't available to you".

**Verdict.** The journey ends at Check and send. No prospect can ever open a studio-made room (UXF-001). The follow-on link creates a real cross-client exposure path today (UXF-010).

**Other friction (static).** Pre-publish checks report pass for checks that never ran, and one click clears the fourth (UXF-003). Intake misses region and the opportunity, takes the RFP as a filename, and product line as free text (UXF-028). Every new room inherits the demo room's proposal, NDA terms, documents and sandbox logins (UXF-010). In the production build an invitation link cannot open the room (UXF-012, environment-dependent, not run).

**Strengths to keep.** Three-step intake; preview as each prospect role; FAP return needs a note; the invite previews the email and shows the personal link once (UXS-081); the studio invite blocks up front with "Fill in name, email and role".

**Recommended simplification.**
- Make the approved studio room the prospect room (TH-01). This is the one data decision that unblocks UXF-001, UXF-010, UXF-002 and UXF-018 together. Seed new rooms from a neutral template, not the demo room.
- Carry the room on every cross-screen link, as bid screens already do with the bid.
- Prepopulate opportunity, region and product line from the lead; offer only lines that passed readiness.

### UJ-C04 to UJ-C12 Prospect evaluation in the room

**Objective.** Each guest finds what matters to their role, works their pages and asks questions.

**Observed at runtime (RUN-ROOM).** 120 of 120 page loads rendered the right page with its heading, across 30 screen and persona pairs, both widths and both themes, with zero console errors (UXS-095). No horizontal overflow at 390 px (UXS-096). Home lists every page the guest may open (UXS-018). Read-only guests get disabled controls with a reason naming who decides (UXS-097). RUN-ROOM made no writes; RUN-CONFIRM tested the conflict and validation paths below.

**Friction.**
- Observed: a stale save on Choose features got a 412; the person saw a toast for about 6 s; their own tick was dropped and nothing marked it (UXF-049). Validation on Your brand showed only a toast (UXF-049).
- Observed: the sandbox page says "Ready to use 100%" whatever the studio did (UXF-002). Static: launch and downloads simulate success and the room does not say so (UXF-011).
- Observed: IT and procurement get no next step on home (UXF-075). Procurement's rail shows only Questions (UXF-076).
- Observed: prospects see Reset demo data and Switch user in their user menu (UXF-066), and staff wording such as "Business date" (UXF-107).
- Static: no RFP sharing in a quick room (UXF-059). The room speaks only to a UK bank (UXF-030, confirmed at runtime).

**Not measured.** Time for a guest to reach relevant content after sign-in. Load time alone (median 4,588 ms, dev server) is not that measure.

**Recommended simplification.** Keep the hub home. Add a compact stage tracker for all roles and a role-relevant next item for IT and procurement. Replace simulated sandbox and download success with honest "preview" labels until real. Mark fields inline on conflict and validation.

### AS-JRN-003 Approvals, commercial and acceptance (UJ-E01 to UJ-E03, UJ-B08)

**Objective.** The commercial owner keeps a price book, commercial builds a proposal, discounts get approved at the right level, and the prospect sponsor accepts.

**Static profile.** 9 screens, 8 steps, 6 required fields (1 prefilled), 5 handoffs, 2 waits. Heuristic score 55.7 on 70 of 100 weight.

**Observed at runtime (RUN-CONFIRM item 7).** One click accepts the proposal: no dialog, no summary, no "subject to contract" (UXF-033). The banner stamps the real clock, not the business date, so the acceptance looks older than the version it accepts (UXF-060). Then the evaluator ticked one more feature. The same accepted proposal, same reference, still "Accepted", showed 9 features, 23 weeks and a Year 1 total of 610,600 instead of 578,600. No new version was added. Removing the feature put it back (UXF-009).

**Friction (static).** Pricing is fixed to one seeded room (UXF-005). Discount authority is set in three places and only the hard-coded one is used (UXF-014). Above the BU limit a request waits with no approver and no withdraw (UXF-035). Nine approval points use at least five patterns (UXF-036). Validity is shown but not enforced (UXF-072). A long change note is refused with a misleading message (UXF-092).

**Strengths to keep.** Decision notes required; margin hidden from the sales lead by field policy.

**Recommended simplification.**
- Freeze the accepted version, and confirm acceptance with a summary. Whether later room changes lock or create a new draft is open decision Q-RUNC-001.
- Eliminate the indefinite pending state: cap at BU authority or route to a configured approver (Q-INT-002, Q-PER-004). Let the requester withdraw.
- One approval pattern from the shared decision panel, and one approvals queue on Home (UXF-013).
- Price from the room the person is on, not a fixed room.

### AS-JRN-005 Sandbox request and fulfilment (UJ-F01 to UJ-F03)

**Objective.** The sales lead asks for a sandbox, operations prepares it, and the prospect uses it.

**Static profile.** 4 screens, 5 steps, 4 required fields (3 prefilled), 3 handoffs, 2 waits. Heuristic score 47.1 on 70 of 100 weight.

**Evidence.** Static: the request page always loads the demo room and defaults the entity to the demo bank (UXF-005). The sales lead is never told the sandbox is ready: notifications off, nothing on My day, Sandbox lifetime unreachable (UXF-026). Runtime: the room's sandbox page shows "ready, 100 percent" whatever the studio queue says (UXF-002). The studio operations page says plainly that no cloud is provisioned (UXS-008).

**Not run.** We did not drive a full request through the operations queue at runtime.

**Recommended simplification.** Prepopulate room and selection from where the request starts. Push ready status to My day. Defer the Day 0 target to handover (Day 0 is after the win, per the persona journeys). Drive the room page from the latest request.

### AS-JRN-002 RFP import and answer (UJ-D03 to UJ-D07)

**Objective.** The bid manager imports the bank's RFP, the leads answer each line, and reviewers sign off.

**Static profile.** 5 screens, 9 steps, 10 required fields (2 prefilled), 3 handoffs, 2 waits. Heuristic score 77.1 on 70 of 100 weight, the best of the seven.

**Observed at runtime.** J-RC-01: 5 clicks, 1 field, 2 screens from upload to the first approved answer. Columns were guessed right from the headings (UXS-082). Bulk accept explains the policy and lists every line before acting (UXS-083). But the Undo toast stayed on screen 4.8 s after the accept had reached the server, and closing the tab inside the window dropped the accept silently (UXF-037).

**Friction (static).** Reaching the workbench from the menu loses the bid (UXF-008). No find by reference and no section filter on large bids (UXF-039); the strategy names responses of 2,268 lines. Ask an expert is a separate screen with retyped entry and no write-back (UXF-038).

**Recommended simplification.** Same bid context component as the bid lifecycle. Open the expert query from the line with its reference prefilled, and return the answer as a draft the lead still approves. Add find and section filter. Send the bulk accept when the toast closes and warn before unload.

### AS-JRN-001 Bid lifecycle: decide, set up, run, submit (UJ-D01 to UJ-D12)

**Objective.** From bid or no bid to a locked submission.

**Static profile.** 11 screens, 20 steps, 36 required fields (9 prefilled), 6 handoffs, 5 waits. 412 lines in the demo bid. Heuristic score 62.9 on 70 of 100 weight.

**Observed at runtime.** Bid set-up took 28 clicks and 14 fields (context to J-RC-01). Bid sign-off by the final approver took 2 clicks (J-RC-02); after reload the page said the response is submitted and locked (UXS-080).

**Friction (static).** RFP due date typed on bid or no bid and again on bid set-up. Section owners not proposed although the template names the role (UXF-025). A bid can be created with no recorded decision, and the bid manager cannot see the decision (UXF-025, UXF-004). The bid is re-picked on seven presales screens, and workbench and submission silently default to the demo bid (UXF-008). The cockpit shows the right numbers but none drills through (UXF-040). "Send chase reminder" only logs (UXF-034).

**Strengths to keep.** Set-up wizard shows each gap under Next (UXS-021); Needs you lane; approval lost on change; bulk accept under policy (UXS-073).

**Recommended simplification.** Eliminate the second due-date entry. Propose owners from the template role. Prepopulate the opportunity from the agreed decision and signers from the opportunity team. One bid context header for the presales console. Cockpit metrics as links.

### AS-JRN-007 Proposal and submission kit (UJ-D09 to UJ-D12)

**Static profile.** 5 screens, 7 steps, 10 required fields (0 prefilled), 3 handoffs, 2 waits. Heuristic score 62.9 on 70 of 100 weight.

**Observed at runtime.** J-RC-02 as above. The submission check is a pure function with the brief's checks and blockers grouped by holder (UXS-078).

**Friction (static).** Kit readiness is not one of the six submission checks, and the final approver cannot reach the kit from Submission (UXF-027). Eight kit filenames are typed by hand, even for annexures already held in Company documents.

**Recommended simplification.** Add kit readiness as a seventh check (open decision Q-PER-005). Let kit parts pick from Company documents. Derive part status from deliverables.

### AS-JRN-006 Knowledge readiness for a product line (UJ-B01 to UJ-B13)

**Static profile.** 8 screens, 9 steps, 8 required inputs (readiness checks derived from data), 5 handoffs, 4 waits. Heuristic score 70.0 on 70 of 100 weight.

**Observed at runtime (RUN-CONFIRM item 6, J-RC-03).** On Wealth the check showed 5 of 6 with a knowledge gap. The fix link opened the upload screen with the line already chosen. We recorded a batch and re-ran: 6 of 6. So that fix link clears its check (UXS-086). Publish then took 2 clicks and 1 field across two people, with no confirmation. Three problems remain:
- The status line says "Ready to publish" at 5, 4 and even 3 of 6, while the approver view correctly hides Publish (UXF-061).
- The upload is a typed file name and typed row counts; typing 0 rejected clears the check (UXF-062).
- Product lines carry three different sets of names on readiness, the admin registration screen and New room. Registering a line on the admin screen cannot help the check, and New room offers lines that fail readiness with no cue (UXF-018, UXF-041).
- The published tag jumped two versions because running the check also bumps the record version.

**Not run.** A new line registration as ADM (our script closed the custom pickers). The list mismatch is direct evidence on its own.

**Recommended simplification.** One product-line master (open decision Q-RUNC-002). Status text that matches the check count. Enforce readiness at room creation, as the readiness screen already promises. The "Run readiness check" button is redundant because the server computes the checks on every view; INT proposes removing it after confirming audit needs (`work/INT/simplification_register.csv`, SIM-INT-07).

### Access recovery: invitation expiry and session end (UJ-C04, BJ-32)

**Observed at runtime.**
- Invite refusals: a missing token, an unknown token, an expired and a revoked token each get one plain sentence; expiry names the inviter (UXS-099). None offers a button or contact (UXF-103).
- An expired or tampered saved sign-in left both apps on the loading skeleton for as long as we watched: 16.1 s in the studio, 15.4 s in the room. Pressing "Sign in again" on the session-ended banner reloaded into the same skeleton, still there after 30 s (UXF-016). The studio page under the banner blamed the connection (UXF-094).
- The room tells a guest to "Sign in again", which leads to the demo sign-in page; guests have no sign-in, the way back is the invitation email (UXF-029).

**Static or environment-dependent.** In production an invite link cannot open the room (UXF-012). Signing keys are new at every start, so a restart signs everyone out and a retried invite can return a dead link (UXF-054).

**Recommended simplification.** Catch the failed session at boot and show a sign-in or invitation message. Room-specific session copy that points to the invitation email. An "Ask for a new link" action on expired and revoked invites.

### UJ-H01 Leadership visibility

**Observed at runtime.** BUH's rail shows Home, Sales lead workspace and Deal desk. Home says read-only screens open from their deal or bid. No leadership link exists. Typing the leadership addresses opens the full pages (UXF-006).

**Recommended simplification.** Put the Leadership console on BUH's rail (open decision Q-PER-001).

## 4. Patterns across journeys

| Pattern | Journeys affected | Findings | One fix |
|---|---|---|---|
| Two stores per object (TH-01) | Room set-up, sandbox, readiness, acceptance, bid lifecycle | UXF-001, UXF-002, UXF-004, UXF-005, UXF-009, UXF-010, UXF-018, UXF-067 | One data decision per object: one room, one lead-bid-room chain, one product-line master |
| Context carried by address only, and often dropped | Bid lifecycle, RFP import, kit, room set-up, sandbox, pricing | UXF-008, UXF-005 | One bid context and one room context component |
| Handoffs without a signal | All internal journeys | UXF-013, UXF-026, UXF-034 | "Waiting for you" on Home first, notifications later |
| Known facts asked again | Bid lifecycle, room set-up, kit | UXF-025, UXF-028, UXF-027 | Prefill from the upstream record |
| Errors in vanishing toasts | Room evaluation, many studio saves | UXF-049, UXF-048, UXF-050 | One inline action-error pattern |
| Legacy page kits (TH-02) | Knowledge readiness, admin | UXF-015, UXF-042, UXF-043, UXF-046, UXF-047 | One remediation programme onto shared components |

## 5. Coverage of the brief's 36 journeys

The brief asks for 36 journeys. We assessed ten critical journeys end to end. The rest are listed with what we know; "Not assessed" means we did not walk it as a journey.

| BJ | Brief journey | Status here | Related findings |
|---|---|---|---|
| BJ-01 | Marketing or partner lead creation | Not assessed end to end | UXF-023 (only SEL can create a lead) |
| BJ-02 | Prospect qualification | Partly, inside AS-JRN-001 | UXF-004, UXF-069 |
| BJ-03 | Demo planning and DDR | Not assessed | |
| BJ-04 to BJ-07 | Quick room, generation, publication, onboarding | Assessed (AS-JRN-004) | UXF-001, UXF-010, UXF-003 |
| BJ-08 | Evaluation without RFP | Assessed (room evaluation) | UXF-075, UXF-011 |
| BJ-09 | Evaluation with RFP | Not available in quick rooms | UXF-059 |
| BJ-10 | Feature selection and scope | Assessed (room evaluation) | UXF-049, UXF-009 |
| BJ-11 | Spatial Graph exploration | Not built | UXF-110 (future) |
| BJ-12 | Scope-driven demonstration | Not assessed | |
| BJ-13 | Sandbox request and evaluation | Assessed (AS-JRN-005) | UXF-005, UXF-026, UXF-002 |
| BJ-14 | Infrastructure configuration | Pages observed, not as a journey | UXF-030, UXF-055 |
| BJ-15 to BJ-17 | RFP import, AI mapping, expert clarification | Assessed (AS-JRN-002) | UXF-037, UXF-038, UXF-056 |
| BJ-18, BJ-19 | Gap assessment, commitment approval | Partly, inside AS-JRN-001 | UXF-036 |
| BJ-20 | Technical sizing | Partly, inside AS-JRN-007 | UXF-055 |
| BJ-21, BJ-22 | Proposal generation, discount approval | Assessed (AS-JRN-003) | UXF-014, UXF-035 |
| BJ-23 | Proposal comparison | Not assessed | |
| BJ-24 | Customer review and change request | Partly | UXF-092 |
| BJ-25 | Negotiation and legal review | Not assessed | |
| BJ-26 | Customer acceptance | Assessed (AS-JRN-003) | UXF-033, UXF-009, UXF-060 |
| BJ-27 | Won deal closure | Not assessed end to end | UXF-024 |
| BJ-28 | Lost, deferred and no-go closure | Not assessed end to end | UXF-041 (fixed reasons, "Deal Lost" preselected) |
| BJ-29 | Delivery handover | Not assessed end to end | UXF-058 |
| BJ-30 | Knowledge release and content approval | Assessed (AS-JRN-006) | UXF-018, UXF-061, UXF-062 |
| BJ-31 | Configuration release and rollback | Not assessed | UXF-021 |
| BJ-32 | Invitation expiry and access recovery | Assessed | UXF-016, UXF-029, UXF-103 |
| BJ-33 | Multi-persona collaboration | Covered by the handoff analysis | UXF-013 |
| BJ-34 | Multi-product and regional scope switching | Not assessed as a journey | UXF-042, UXF-028, UXF-030 |
| BJ-35 | Existing customer expansion | Not built | UXF-071 |
| BJ-36 | Partner-led pursuit | Not assessed end to end | UXF-023 |

## 6. Against the brief's acceptance targets

The brief proposes targets that need people to measure. We can say only this:

| Target | What we can say |
|---|---|
| Room draft within five minutes | Not measured. The scripted quick room took 4 clicks and 2 fields; human time unknown. |
| External user reaches relevant content within 60 seconds | Not measured. The room hub lists every page; load times are dev-server only. |
| Simple approval within 60 seconds | Not measured. Bid sign-off took 2 clicks. |
| Critical task-blocking defects: zero | Not met. UXF-001 is open. |
| Cross-room data exposure: zero | Not met. A sales lead following the room access link can invite a new guest into another client's room (UXF-010). |
| Lost committed work: zero | Not met. Tab close drops a bulk accept (UXF-037); a stale save drops the person's own change (UXF-049). |
| Task completion, first-attempt completion, SUS | Not measured. Automated runs do not establish these. See plan 23. |

## 7. What we did not test

- Any journey with real users.
- Any journey on Oracle. Only a static environment comparison exists (TECH).
- Production builds. Invite sign-in in production (UXF-012) is static only.
- A full sandbox request through operations; a new product line registration; won, lost and handover closure; legal review; partner-led pursuit; existing client journeys.
- Time from Approve to locked on submission.
- Error and success states after most saves in the room (RUN-ROOM was read-only; RUN-CONFIRM tested conflict and validation on two pages).
