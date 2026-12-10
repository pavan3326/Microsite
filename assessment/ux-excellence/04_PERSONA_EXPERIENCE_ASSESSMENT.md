# 04 Persona experience assessment

Deal Studio (internal studio) and Deal Room (prospect room). Baseline master at 6c2a495, assessed 10-Dec-2026.

## Summary

- The product adapts to **role** well and to almost nothing else. One generated policy decides each persona's menu, Home links, routes and server checks (UXS-022, UXS-002). It does not adapt to the deal in hand, the pursuit stage or the person's waiting work.
- The **prospect room is the stronger experience.** Every guest lands on a role-aware hub that lists every page they may open, written in the second person (UXS-018, UXS-027). Heuristic learnability is high for all four guest personas.
- The **studio's weak point is what sits between screens.** 60 of 74 studio Read grants have no way in by clicking (UXF-007, confirmed at runtime on a sample of 10: 1 reachable). Bid and room context drop on menu moves (UXF-008). Nobody is told when work is waiting for them (UXF-013).
- The **BU head has the weakest studio experience.** No Leadership console on the rail, all 12 Read grants unreachable by navigation (UXF-006, confirmed at runtime: the pages open only by typed address).
- The **sales lead carries the most findings** (60 tagged, 1 blocker, 12 high, counted from `work/RECON/findings.json`). The blocker is that a room the sales lead builds and gets approved never reaches a prospect (UXF-001, confirmed at runtime).
- Two themes explain most serious persona pain: **TH-01 two stores per object** (lead, bid and room; studio room and prospect room) and **TH-02 legacy page kits** that bypass shared components on the knowledge, admin and breadth screens.
- **No real-user testing has happened.** Every learnability, efficiency and memorability rating here is heuristic. Plan 23 sets out how to confirm them.

## How to read this

| Label | Meaning |
|---|---|
| Observed (runtime) | Seen on the isolated in-memory H2 copy with synthetic data, 10-Dec. Not Oracle. Not production. |
| Observed (static) | Conclusive in code or the generated policy, not run. |
| Documented | Stated in the design documents (strategy, persona journeys, architecture). |
| Heuristic | Our expert reading. No user has confirmed it. |
| Recommendation | What we propose. Not a requirement unless we say which document asks for it. |

Sources: PER (persona matrix, 29 personas, and journey complexity), INT (internal productivity), ROOM (room as a prospect meets it), RUN-CONFIRM, RUN-VISUAL and RUN-ROOM (runtime), reconciled in `work/RECON/`. Per-persona finding counts below are tags in `work/RECON/findings.json`; a finding that names a persona is counted for it, so one finding counts for many personas.

## 1. How the product adapts to a persona

The brief asks us to rate personalisation at five levels.

| Level | What we found | Basis |
|---|---|---|
| Role | Strong. Menu, Home, rail consoles, routes and server checks all come from one generated policy. A screen is in the menu only for Work and Review grants. | Observed (static), UXS-001, UXS-022 |
| Organisational, product, region, deal scope | Partial. Knowledge screens have a product-line selector, but it resets on each of 11 screens (UXF-042). Bid screens keep the bid in the address (UXS-037) but menu links drop it (UXF-008). Room screens open the first room in their list (UXF-008, UXF-005). Region is not captured on room intake (UXF-028). | Observed (static); room context loss observed at runtime |
| Pursuit stage | None. Nothing on Home or the rail changes with P0 to P5. | Observed (static) |
| Current tasks | None. Home is a list of screens with one line of purpose each, no items or counts. Notifications, search and quick create are switched off in the shell (UXF-013). | Observed (static) |
| Individual preference | Basic. Theme (System, Light, Dark beta), display density and keyboard shortcuts in the user menu. | Observed (runtime) |

Server enforcement. The server checks screen policy and record versions on almost every endpoint (UXS-002). Guest and staff APIs are separate and guest content is filtered by role on the server (UXS-026, UXS-032). We found no internal field in any guest response (ROOM). We did **not** trace every never-rule in the strategy (for example "COM never changes a fit code") to the server.

Multi-role users. Not assessed. The demo directory signs in one persona at a time and we did not test a person holding two roles.

## 2. Landing and navigation, all personas

Landing. Every studio persona lands on the same generic Home (DS-HOM-01). The strategy names a different landing for most of them: SEL a deal view, FNL a filtered workbench, BID the bid cockpit, FAP submission review (documented). Every guest lands on the room home (DR-ROOM-01). The strategy names role landings for PIT and PPR; the hub home is a reasonable alternative approach.

The navigation rule. Read screens stay out of the menu and are meant to open from the record they belong to. In practice the records rarely link to them. This is the single rule behind most "cannot reach" rows below.

### Persona at a glance

Counts from `work/PER/persona_matrix.csv` (menu, Work, Review, Read) and `work/RECON/findings.json` (findings by severity). L / E / M is heuristic learnability, efficiency and memorability.

| Persona | App | Menu items | Studio Read grants | Read with no way in | Blocker / High / Medium / Low | L / E / M (heuristic) |
|---|---|---|---|---|---|---|
| SEL Sales lead | Studio | 17 | 14 | 13 | 1 / 12 / 30 / 17 | Medium / Low / Low |
| FNL Functional lead | Studio | 9 | 6 | 3 | 0 / 5 / 10 / 2 | High in workbench / High per line, low across bids / Medium |
| TEC Technical lead | Studio | 6 | 2 | 1 | 0 / 4 / 8 / 1 | As FNL |
| PRV Product reviewer | Studio | 3 | 3 | 1 | 0 / 3 / 4 / 0 | Medium / Medium / Medium |
| BID Bid manager | Studio | 10 | 8 | 4 | 0 / 6 / 13 / 3 | Medium / Low / Low |
| COM Commercial | Studio | 9 | 5 | 4 | 0 / 8 / 14 / 6 | Medium / Low beyond the demo room / Medium |
| SIZ Sizing | Studio | 3 | 1 | 1 | 0 / 2 / 4 / 0 | Medium / Medium / Medium |
| LEG Legal | Studio | 5 | 1 | 1 | 0 / 3 / 5 / 0 | Medium / Medium / Medium |
| FAP Final approver | Studio | 3 | 4 | 2 | 1 / 5 / 8 / 1 | Medium / Medium / Medium |
| BUH BU head | Studio | 3 | 12 | 12 | 0 / 9 / 7 / 11 | Low / Low / Low |
| PLA Product line admin | Studio | 4 | 5 | 5 | 0 / 2 / 10 / 0 (1 future) | High on Readiness / Medium / Medium |
| CED Content editor | Studio | 13 | 2 | 2 | 0 / 3 / 11 / 3 | Medium / Medium / Medium |
| PLP Product line approver | Studio | 7 | 0 | 0 | 0 / 2 / 8 / 1 | Medium / Low / Medium |
| CMO Commercial owner | Studio | 2 | 0 | 0 | 0 / 2 / 1 / 1 | High / High / High |
| SBO Sandbox owner | Studio | 2 | 1 | 1 | 0 / 2 / 5 / 1 | High / Medium / High |
| RGO Regional owner | Studio | 1 | 1 | 1 | 0 / 2 / 3 / 0 | High / High / High |
| SOP Sales operations | Studio | 4 | 2 | 2 | 0 / 2 / 8 / 7 | Medium / Medium / Medium |
| OPS Platform operations | Studio | 2 | 4 | 4 | 0 / 3 / 7 / 3 | Medium / Medium / Medium |
| ADM Administrator | Studio | 8 | 2 | 2 | 0 / 3 / 14 / 2 (2 future) | Medium / Medium / Medium |
| SEC Security and AI governance | Studio | 3 | 1 | 1 | 0 / 4 / 8 / 1 | Medium / Medium / Medium |
| ENB Enablement | Studio | 2 | 0 | 0 | 0 / 1 / 4 / 0 | High / High / High |
| MKT Marketing operations | Studio | 2 | 0 | 0 | 1 / 1 / 4 / 0 | High / High / High |
| PAR Partner | Studio | 1 | 0 | 0 | 0 / 1 / 4 / 1 | High / Medium / High |
| PBE Business evaluator | Room | 4 | n/a | 0 | 1 / 6 / 14 / 17 (2 future) | High / High / High |
| PSP Sponsor | Room | 3 | n/a | 0 | 1 / 5 / 14 / 15 (1 future) | High / High / High |
| PIT IT and security evaluator | Room | 4 | n/a | 0 | 1 / 6 / 11 / 15 (1 future) | High / High / High |
| PPR Procurement | Room | 1 | n/a | 0 | 1 / 6 / 6 / 11 (1 future) | High / High / High |
| EXC Existing client | None | 0 | n/a | n/a | 0 / 0 / 0 / 2 | Not assessable (no route) |
| SYS System and agents | None | 0 | n/a | n/a | n/a | Not applicable |

Totals: 74 studio Read grants, 14 reachable by a link, 60 not (UXF-007). The runtime sample of 10 grants across six personas found 1 reachable by clicking (`evidence/runtime/i5_reachability.json`).

The guest finding counts are high mainly because room-wide findings name all four guests. Their day-to-day navigation is still the best in the product.

## 3. Persona by persona: pursuit team

### SEL, Sales lead

- **Landing.** Generic Home with menu links. Documented landing is a deal view with stage, win probability and engagement. Heuristic: the sales lead starts every day one step removed from their deals.
- **Navigation.** 17 menu items across four consoles, the most of any persona. Knowledge is not on the rail because Proof, Media and Templates are Read grants. 13 of 14 Read grants have no way in: Submission blockers, Bid cockpit, Pricing, Discounts, Sandbox lifetime, Playbooks, Proof and Media among them (UXF-007). Observed at runtime: SEL has no presales, deal desk, sandbox or knowledge entry at all.
- **Tasks.** Leads, bid or no bid, New room, Check and send, room access and invitations, sandbox request, assisted mode, meetings, actions, handover.
- **Handoffs.** To BUH (bid decision), FAP (room publish), OPS (sandbox), the prospect team (invite). None of the return legs signals back (UXF-013, UXF-026).
- **Usability, observed at runtime.**
  - A room built in New room and approved by FAP never reaches the prospect room (UXF-001, blocker). Following the room access link then opens the one seeded guest room, and an invite sent from there lets a new guest see that other room's home (merged into UXF-010).
  - Sandbox request and pricing always load the demo room (UXF-005, static).
  - The "Open leads" button on My day renders white on a light page (UXF-063). My day, Prospect brief and Actions scroll sideways at 390 px (UXF-064).
  - Engagement scores and signals on the sales lead pages are fixtures (UXF-017, static).
  - A rejected sign-in tells the person to check their connection (UXF-094).
- **Heuristic.** Learnability medium; efficiency low (most monitoring screens have no path); memorability low (record context lost between screens).

### FNL, Functional lead, and TEC, Technical and security lead

- **Landing.** Generic Home. Documented landing is the workbench filtered to their sections.
- **Navigation.** FNL has 9 menu items (Presales plus meetings); TEC has 6. Opened from the menu, the workbench always loads the demo bid with no switcher. For FNL the only path to a second bid is Scale, pick the bid, then the Workbench link (UXF-008). TEC cannot reach the bid plan and due date.
- **Tasks.** Work lines by lane, accept confident lines in bulk under policy, ask an expert, map the bank's scale.
- **Handoffs.** To CED (expert), to PRV and COM (sign-off). The expert answer does not come back to the line (UXF-038).
- **Usability.**
  - Observed at runtime: bulk accept Undo stayed on screen 4.8 s after the accept had already gone to the server; closing the tab inside the window drops the accept with no warning (UXF-037).
  - Static: no find by reference, no section filter, "mine" not kept in the link (UXF-039). Fitment explains its band only in general terms (UXF-056).
  - Strengths to keep: the workbench opens on what needs the person (UXS-019); bulk accept is bounded by a stated policy and lists every line before acting (UXS-035, UXS-083); version clashes reload and say so (UXS-040).
- **Heuristic.** Learnability high inside the workbench; efficiency high per line, low across bids; memorability medium.

### PRV, Product reviewer; SIZ, Sizing; LEG, Legal

- Each works the workbench plus one or two screens (PRV Clarifications in Review; SIZ and LEG Proposal writing; LEG also Contract papers and Proof review). None can reach the bid plan and due date (DS-BID-01 Read).
- PRV's review queue is the workbench "Needs you" lane, which is right, but it opens on the demo bid from the menu (UXF-008).
- PRV and LEG are among the approvers who meet several different approve and return patterns (UXF-036).
- Heuristic: medium on all three for each persona.

### BID, Bid manager

- **Landing.** Generic Home. Documented landing is the bid cockpit.
- **Navigation.** 10 Work screens in Presales and meetings. Re-picks the bid on seven screens (UXF-008).
- **Tasks.** Set up a bid, import the RFP, chase sections, kit, submission.
- **Handoffs.** From SEL and BUH (decision): BID cannot see the decision and can set up a bid for any open opportunity with no recorded decision (UXF-025, UXF-004). To FAP for submission.
- **Usability, static.** Types the RFP due date the sales lead already entered; section owners start empty though the template names the role (UXF-025). The cockpit shows the right numbers but none drills through (UXF-040). "Send chase reminder" only writes a log entry (UXF-034).
- **Runtime.** Bid set-up took 28 clicks and 14 fields on our synthetic bid; RFP import then needed 5 clicks and 1 field to the first approved answer (machine counts, see 07).
- **Heuristic.** Learnability medium; efficiency low; memorability low (three bid-choice patterns).

### COM, Commercial and deal desk

- **Navigation.** Money check, scale money rules, line sign-off, Pricing, Discounts, meetings (9 menu items). Cannot reach the price book it prices from (Read, no way in).
- **Usability, static.** Pricing is fixed to the one seeded room, so a second deal cannot be priced (UXF-005). Discount authority is set in three places and only the hard-coded one is used (UXF-014). Discounts above the BU limit stay pending with no way forward and no withdraw (UXF-035). Three unconnected cost models price the same deal (UXF-055).
- **Heuristic.** Learnability medium; efficiency low beyond the demo room; memorability medium.

### FAP, Final approver

- **Landing.** Generic Home. Documented landing is submission review.
- **Navigation.** Three Review items across two consoles (Check and send, Room changes, Submission).
- **Usability.**
  - Observed at runtime: bid sign-off is a model decision screen, two clicks (UXS-080). Room approve and publish has no confirmation step, and the approved room goes nowhere (UXF-001).
  - Static: room pre-publish checks report pass for checks that never ran (UXF-003). Kit readiness is not one of the submission checks and FAP cannot reach the kit from Submission (UXF-027).
- **Heuristic.** Medium on all three (two consoles for three review items).

## 4. Leadership

### BUH, BU or regional head

- **Landing.** Generic Home with three approval links (Bid or no bid, Price book, Discounts). No documented landing.
- **Navigation.** No Leadership console on the rail. Pipeline, Win and loss and Pilot measures are Read. All 12 Read grants have no way in (UXF-006).
- **Observed at runtime.** The rail shows Home, Sales lead workspace and Deal desk. Typing the leadership addresses opens the full pages with no redirect. The challenge's guess that a typed address might land on no-access is refuted. So the screens work, but only for a BU head who knows the address.
- **Usability, static.** Approvals are spread across two consoles with no queue (UXF-013). Executive-level discounts cannot be approved by anyone (UXF-035). Bid decision offers Agree only, no return. In Dark theme the pipeline loses four elements to near-invisible contrast (UXF-096, runtime). Leadership copy says "prospect Engagement" (UXF-095, runtime).
- **Documented.** The persona journeys put leadership visibility at item 4 and in slice 1.
- **Heuristic.** Learnability low (primary job not on the rail); efficiency low; memorability low. The weakest studio persona experience.

## 5. Product line owner group

| Persona | Landing and menu | What works | What does not | Heuristic L / E / M |
|---|---|---|---|---|
| PLA | Home; Product lines, Owner groups, Knowledge upload, Readiness | Readiness is the best cross-role screen: derived checks with fix links that carry the line (UXS-020, UXS-086). Observed: the knowledge fix link cleared its check. | Status says "Ready to publish" at 3, 4 and 5 of 6 (UXF-061, runtime). The knowledge gap clears by typing a file name and row counts (UXF-062, runtime). Readiness counts lists that its own fix screens cannot change; product lines carry three different sets of names on three screens (UXF-018, UXF-041, runtime). Five Read grants unreachable. | High on Readiness / Medium / Medium |
| CED | 13 menu items across Knowledge and Presales (Ask an expert alone on the Presales rail) | Owns most of the knowledge studio | Cannot reach Readiness to see what is missing. Generic knowledge pages are thin forms with placeholder-only fields and a line that resets per screen (UXF-042, UXF-015). | Medium / Medium / Medium |
| PLP | Seven Review screens across Knowledge and Admin | Readiness correctly hides Publish until every check passes (UXS-086, runtime) | No approvals queue (UXF-013). Release diffs approve in one click with no view of what changed (UXF-036). Publish has no confirmation (runtime). No preview as each prospect role. | Medium / Low / Medium |
| CMO | Price book, Features | Small, clear menu | Price book limits do not drive discount routing (UXF-014) | High / High / High |
| SBO | Sandbox setup, Features | Small, clear menu | Cannot reach its line's sandbox queue | High / Medium / High |
| RGO | Regional teams | One screen | Cannot reach the Journeys view of its region. Product-line selector has no accessible name (UXF-065, runtime). | High / High / High |

The readiness check (DS-KNW-11) is a recent addition. We report its findings like any other: the design is good (UXS-020), and three findings (UXF-018, UXF-061, UXF-062) mean it cannot yet be trusted to gate a line.

## 6. Platform owners and others in the studio

| Persona | Menu | Gaps | Heuristic L / E / M |
|---|---|---|---|
| SOP | Win and loss, Pilot measures, Lists, Response scales | Pipeline sits in its own Leadership console but is Read, so not in its menu. Leads unreachable. Engagement figures are fixtures (UXF-017). | Medium / Medium / Medium |
| OPS | Sandbox queue, Sandbox lifetime | Incoming requests, setup caps, sandbox keys and connected-system failures unreachable. Room sandbox page ignores what OPS does (UXF-002). | Medium / Medium / Medium |
| ADM | Eight admin screens | Messages and Audit trail sit in ADM's own console but are Read, so not in the menu. Six governance screens save records nothing uses (UXF-021). | Medium / Medium / Medium |
| SEC | Audit trail, People and access (Review), Releases (Review) | Approval chains unreachable, so segregation-of-duties checks need a typed address. People and access keeps the four-eyes pair on one page (UXS-041). | Medium / Medium / Medium |
| ENB | Playbooks, Practice rooms | None found | High / High / High |
| MKT | Campaigns, Messages | Cannot raise a lead (UXF-023). Campaign rooms share the room blocker (UXF-001). | High / High / High |
| PAR | Partner deals | An approved partner registration does not create a lead (UXF-023). Co-branded rooms not reachable from the partner side. | High / Medium / High |

## 7. Prospect team (room app)

All four guests land on the room home, which lists every page they may open in order of value with second-person copy. The rail shows the areas where they work. Observed at runtime: all 13 built room pages load for every granted guest, both widths and both themes, with zero console errors (UXS-095). No horizontal overflow at 390 px on any room page (UXS-096). Read-only guests get disabled controls with a plain reason naming who decides (UXS-097).

Blocking dependency for all four: the room must be the seeded room, because studio-made rooms never reach the room app (UXF-001).

### PBE, Business evaluator

- **Landing.** Room home. Next step shown. Observed at runtime: the next step "Agree your evaluation dates" by 8 Jan 2027 shows three days after that date on the pinned business date, with no past-due cue.
- **Navigation.** Rail: Home, Fit, Technical, Questions.
- **Tasks.** Choose features, set brand, ask questions, try the sandbox.
- **Usability.** Observed at runtime: a stale save on Choose features is refused (412) and the person sees a toast for about 6 s; their own tick is dropped and nothing marks it (UXF-049). Validation errors on Your brand show only a toast, no inline message (UXF-049). The brand page sets tokens nothing reads (UXF-045, static). Sandbox says ready at 100 percent whatever the studio did (UXF-002, runtime) and launch simulates success (UXF-011, static). Prospects see Reset demo data and Switch user in their user menu (UXF-066, runtime).
- **Heuristic.** High on all three.

### PSP, Prospect sponsor

- **Navigation.** Rail: Home, Proposal, Questions. How it works and Choose features read from home cards.
- **Tasks.** Review the plan, accept the proposal or request a change.
- **Usability, observed at runtime.** One click accepts the proposal: no dialog, no summary, no "subject to contract" (UXF-033). After acceptance, the evaluator ticked one more feature and the same accepted proposal showed a higher Year 1 total with no new version (UXF-009). The acceptance stamp uses the real clock, not the business date (UXF-060). RUN-ROOM also saw the proposal read "Ready for your review" while the plan says it is shared by 22 Jan.
- **Heuristic.** High on all three, but the decision moment itself is not safe.

### PIT, IT and security evaluator

- **Navigation.** Rail: Home, Technical, Questions. Sees technical requirements only, filtered on the server (UXS-032).
- **Tasks.** Hosting decisions, NDA and documents, sandbox.
- **Usability.** No next step on home (UXF-075, confirmed at runtime). Hosting speaks only to a UK bank (UXF-030, confirmed at runtime). The NDA is accepted by typing a name. Document downloads are short text stubs (UXF-011, static). Sandbox keys (DS-SBX-04) is a studio screen PIT can never sign in to; observed at runtime that the studio sends PIT to staff sign-in (UXF-071, UXF-101). Known placeholder.
- **Heuristic.** High on all three.

### PPR, Procurement

- **Navigation.** Rail: Home and Questions only, because their two real pages (Proposal, Documents) are read-only (UXF-076, confirmed at runtime). Reached from home cards and section tabs.
- **Usability.** No next step on home (UXF-075). Heuristic: the rail rule follows the documented menu rule, so this is optional, but it hides procurement's actual job.
- **Heuristic.** High on all three.

### All guests: session and access recovery

- An expired or tampered saved sign-in leaves the room stuck on the loading skeleton (15.4 s watched), with no message (UXF-016, runtime).
- When a session ends the room says "Sign in again", but guests have no sign-in; the way back is the invitation email (UXF-029, confirmed at runtime by RUN-ROOM).
- Invite refusals read as routine and name the inviter (UXS-099) but offer no button or contact (UXF-103, runtime).
- In the production build an invitation link cannot open the room at all (UXF-012, environment-dependent, not run).

## 8. After the win, partner, system

- **EXC, Existing client.** No sign-in path. Room pages 14 and 15 are not routed. The brief places this later. Future capability (UXF-071).
- **SYS.** No screen by design.

## 9. Cross-persona handoffs

Handoffs per critical journey, from `work/PER/journey_complexity.csv`. Every return leg is discovered by the next person opening a screen, because Home has no queue and notifications are off (UXF-013).

| Handoff | Signal today | Finding |
|---|---|---|
| SEL to BUH (bid decision) | None | UXF-013 |
| BUH to BID (decision agreed) | None; BID cannot see the decision | UXF-025, UXF-004 |
| FNL or TEC to CED (expert) | Typed on a separate screen; answer not written back | UXF-038 |
| FNL or TEC to PRV and COM (sign-off) | Needs you lane, demo bid by default | UXF-008 |
| BID to sections (chase) | Log entry only | UXF-034 |
| COM to BUH (discount) | None; executive band waits forever | UXF-035 |
| SEL to FAP (room publish) | None | UXF-013 |
| FAP to SEL to prospect (publish, invite) | Room access opens another room | UXF-001, UXF-010 |
| SEL to OPS and back (sandbox ready) | None | UXF-026 |
| PLA to CED, CMO, SBO, PLP (readiness) | Fix links on Readiness | UXS-020 |

## 10. Recommended experience improvements

These are recommendations, not documented requirements, except where a source is named.

| Recommendation | Personas helped | Findings | Note |
|---|---|---|---|
| A read-only "Waiting for you" block on Home, built from what the server already returns per record | FAP, BUH, PRV, PLP, SEC, COM | UXF-013 | Documented in architecture decision 1 (My work strip). Does not need the notification engine. |
| Give BUH the Leadership console, by a Review grant on Pipeline or by showing all-Read consoles on the rail | BUH, SOP | UXF-006 | Open decision Q-PER-001 |
| Decide the owning record for each Read grant and link it there, or show Read screens in the menu as a quieter group | All studio | UXF-007 | Open decision Q-PER-002 |
| One bid context (remembered bid, header switcher, no demo fallback) and one room context on the same pattern | BID, FNL, TEC, PRV, COM, FAP, SEL | UXF-008, UXF-005 | Shared component |
| One store per object: studio room becomes the prospect room; lead, bid and room linked | SEL, FAP, BID, BUH, all guests | UXF-001, UXF-004, UXF-010 (TH-01) | One data decision unblocks several findings |
| Move legacy page kits onto shared components | CED, PLA, PLP, ADM, SEC and others on the 34 screens | UXF-015, UXF-042, UXF-043, UXF-046, UXF-047 (TH-02) | One remediation programme |
| A confirmation with a summary on proposal accept, and freeze the accepted figure | PSP | UXF-033, UXF-009 | Open decision Q-RUNC-001 |
| Guest-specific session recovery copy and no staff items in the guest user menu | All guests | UXF-029, UXF-066, UXF-107 | |
| Persona start pages in place of generic Home | All studio | Documented landings in the strategy | Open decision Q-PER-006 |

## 11. What we did not assess

- Real users. No usability testing has happened. All L / E / M ratings are heuristic.
- Multi-role users.
- Server enforcement of each never-rule in the strategy.
- Oracle. Runtime ran only on the in-memory H2 copy with synthetic data.
- Whether My day shows anything useful for BUH, who reaches it only through Pipeline.
- Forms behind add and edit buttons on the generic pages (not opened, to stay read-only).
- Expected frequency of use, technical expertise and training needs per persona. We have no user data for these and did not guess them.
