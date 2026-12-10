# 12 Critical experience assessment

Assessment only. Baseline master at commit 6c2a495, read on 10-Dec-2026. Ten experiences, each with what works, what is broken, the evidence and its runtime status.

## Summary

- The best experiences are the formal bid ones: the RFP workbench, bulk accept, bid sign-off and the knowledge readiness check. They are governed, explain themselves and completed their main path at runtime on synthetic data.
- The customer Deal Room is well made as a shell: every built page loaded for every granted guest with no console errors, the copy is warm and plain, and the server decides what each role sees.
- The experiences that carry money and promises are the weakest. The Quick Room wizard ends at a link no prospect can open (UXF-001, UX-BLOCKER). The room's sandbox always says ready (UXF-002). The proposal a sponsor accepts keeps changing afterwards (UXF-009). Discount authority is set in three places and only the hard-coded one is used (UXF-014).
- Spatial Graph is not built. It is planned for W3 and the room does not promise it.
- Most of the serious breaks share one cause: two stores per object (TH-01). The legacy page kits (TH-02) explain most of the knowledge and admin form friction.

### How to read runtime status

Runtime means the isolated in-memory H2 copy with synthetic data, driven by Playwright. "Confirmed" and "observed" come from the register's runtime field (34 findings carry one, per `work/RECON/summary.json`). Where a runtime workstream's notes confirm a finding that the register still marks as static, we say so. Load times are dev-server measures and never stand for production. Oracle was not exercised. Nothing here is a human usability result.

## At a glance

| Experience | Maturity (our reading) | Worst open severity | Runtime status |
|---|---|---|---|
| Quick Room wizard | Implemented using mock or simulated data | UX-BLOCKER (UXF-001) | Main path driven on H2; blocker confirmed |
| Customer Deal Room | Partially implemented; seeded room only | UX-HIGH (UXF-012, UXF-011, UXF-010) | All 13 built pages swept on H2 |
| Feature selection | Implemented, seeded room only | UX-HIGH via proposal (UXF-009) | Saves and conflict driven on H2 |
| Spatial Graph | Documented but not implemented | UX-FUTURE (UXF-110) | Nothing to run; the capability map page loaded |
| RFP workbench | Implemented in code, main path runtime observed | UX-HIGH (UXF-008) | Import to first approval driven on H2 |
| Sandbox | Implemented using mock or simulated data | UX-HIGH (UXF-002, UXF-005, UXF-011) | Room view observed; studio lifecycle not driven |
| Proposal (room) | Implemented using mock or simulated data | UX-HIGH (UXF-009) | Accept and later change driven on H2 |
| Commercial (studio) | Implemented using mock or simulated data | UX-HIGH (UXF-014) | Pages loaded read-only; no write driven |
| Approvals | Partially implemented, uneven | UX-HIGH (UXF-013, UXF-006) | Bid sign-off and room publish driven on H2 |
| Knowledge | Partially implemented | UX-MEDIUM (UXF-018, UXF-061, UXF-062) | Readiness to publish driven on H2 |

## 1. Quick Room wizard (DS-STU-01, DS-STU-02, DS-STU-03, DS-SEL-01)

**What works**
- Minimal input. A sales lead reached Check and send with two fields and four clicks (RUN-CONFIRM item 1).
- New room flows straight into Check and send on that room (UXS-043).
- The demo limits are stated plainly: "Approval creates a reserved demo link, not a live external room" (UXS-085, UXS-016).
- The brand preview fetch is guarded against private addresses and redirects (UXS-009).
- Approval is a named step by the final approver, with return and a note.

**What is broken**

| Finding | Severity | Runtime |
|---|---|---|
| UXF-001 A room approved in the studio never becomes a room a prospect can open. "Manage buying-team access" opens the one seeded guest room instead, and an invite sent from there opens that other prospect's room | UX-BLOCKER | Confirmed on H2 |
| UXF-010 Every new room inherits the demo room's proposal, NDA terms, documents and sandbox logins. Must ship inside the UXF-001 fix | UX-HIGH | Confirmed on H2 |
| UXF-003 Guard checks report pass for checks that never ran; the wording check is cleared with one click | UX-HIGH | Static |
| UXF-028 Intake misses region and the opportunity; the RFP is a file name | UX-MEDIUM | Static |
| UXF-057 The page says we do not crawl, but the server fetches the prospect's site | UX-MEDIUM | Static |
| UXF-022 Four room templates fixed in code, no recommendation | UX-MEDIUM | Static |
| UXF-018 Readiness does not gate room creation, though the design note says it must | UX-MEDIUM | Partly confirmed (see section 10) |
| UXF-100 White initials on the gold monogram fail contrast | UX-LOW | Observed on H2 |

**Against the brief's checklist.** Expiry, preview and approval exist. There is no autosave or resume concept we could find, no generation progress (generation is immediate from a template), no product recommendation and no real invitation for a new room. Whether an occasional sales lead can finish without help was not tested with people.

**Evidence.** `evidence/screenshots/run-confirm/i1_*.png`; `evidence/runtime/i1_sel_storage.json`; `work/RUN-CONFIRM/journey_timings.csv` row J-RC-04 (sales lead 6 clicks, final approver 1, 2 fields, 2 screens, not timed). The brief's five-minute target was not measured.

## 2. Customer Deal Room (DR-ROOM-01 to DR-ROOM-13, the invite page AS-SCR-001, the shell DR-GLB-00)

**What works**
- All 13 built pages load for every granted guest, in both themes and both widths, with zero console errors (UXS-095). No sideways scroll at 390 px (UXS-096).
- Home is a role-aware hub that lists every page the guest may open (UXS-018).
- Only signed-off requirement text reaches guests; other-client names are held back; our fit, cost, owners and sources never leave (UXS-025).
- Guest and staff APIs are separate and every guest call is checked on the server (UXS-026). IT sees only technical requirements (UXS-032).
- Second-person guest copy, enforced by a test (UXS-027, UXS-102). Invite refusals read as routine and name the inviter (UXS-028, UXS-099).
- Read-only guests get disabled controls with a plain reason naming who decides (UXS-097).

**What is broken**

| Finding | Severity | Runtime |
|---|---|---|
| UXF-001 and UXF-010 Only the seeded room exists; new rooms never reach guests | UX-BLOCKER, UX-HIGH | Confirmed on H2 |
| UXF-012 In the production build an invite link cannot open the room | UX-HIGH | Environment-dependent; production build not run |
| UXF-011 Sandbox launch and downloads simulate success, unlabelled | UX-HIGH | Static in the register; RUN-ROOM did not click launch |
| UXF-031 Seven pages are served from a mutable document, not the approved snapshot | UX-MEDIUM | Static |
| UXF-032 Guests tracked by name and email on every visit, with no notice | UX-MEDIUM | Static |
| UXF-030 The room speaks only to a UK bank | UX-MEDIUM | Static in the register; RUN-ROOM notes confirm on H2 |
| UXF-029 Session end tells guests to sign in, but they have no sign-in | UX-MEDIUM | Static in the register; RUN-ROOM notes confirm on H2 |
| UXF-066 Guests see Reset demo data and Switch user | UX-MEDIUM | Observed on H2 |
| UXF-075 No "why now", commitment or stage tracker on home; IT and procurement get no next step | UX-LOW | Static in the register; RUN-ROOM notes confirm |
| UXF-076 Procurement's rail shows only Questions | UX-LOW | Static in the register; RUN-ROOM notes confirm |
| UXF-073, UXF-107 Internal screen ids, "Business date" and a raw address with a demo user parameter shown to guests | UX-LOW | UXF-107 observed; UXF-073 static, RUN-ROOM notes confirm |
| UXF-103 Invite refusals give no button or contact | UX-LOW | Observed on H2 |
| UXF-108 About one load in six aborts a sign-in or session call during boot; the page still renders | UX-LOW | Observed on H2 |

**Prospect forced through a rigid sequence?** No. Home cards and the rail let each guest go where they work. **Internal codes exposed?** Only through the shared shell, never in page bodies (RUN-ROOM internal-term scan). **Just an admin app with fewer permissions?** No. The room has its own copy, rail model and refusals.

**Evidence.** `work/RUN-ROOM/room_runtime.csv` (158 rows: 120 screen loads and 38 edge-state loads); `evidence/screenshots/` room sets; `work/ROOM/room_screen_review.csv`. Room load times: dev-server median about 4.6 s to network idle (UXF-102), not a production figure.

## 3. Feature selection (DR-ROOM-05, assisted mode on DS-SEL-03)

**What works**
- A clear dependency rule ("X needs Y. Add both."), versioned saves, and a scope board with weeks and requirements covered (`work/AI/value_chain.csv` link 6).
- Assisted changes are recorded as the sales lead "(assisted)" and audited.
- The sponsor's read-only view says who picks the features (UXS-097).

**What is broken**

| Finding | Severity | Runtime |
|---|---|---|
| UXF-009 The selection is not frozen when the proposal is accepted; adding a feature moved the accepted Year 1 total from 578,600 to 610,600 on synthetic data | UX-HIGH | Observed on H2 |
| UXF-049 A version clash drops the person's own tick, and the only notice is a toast gone at about 6 s | UX-MEDIUM | Confirmed on H2 |
| UXF-005 Assisted mode opens the newest pursuit room, falling back to the demo room | UX-HIGH | Static |
| UXF-074 After an assisted change, the read-only banner shows the internal "(assisted)" tag | UX-LOW | Static; RUN-ROOM could not reproduce without a staff write |
| UXF-106 On task pages the first Tab lands on the next section tab | UX-LOW | Observed on H2 |

**Downstream effects of a scope change** (from `work/AI/value_chain.csv`):

| Downstream | Follows the selection? |
|---|---|
| Capability map | No. Served from the room document (UXF-031) |
| Spatial Graph | Not built |
| Demonstration journeys | No. Seeded room parts |
| Sandbox configuration | No. Features travel as display names; nothing provisioned |
| Sizing and hosting estimate | Yes, live, on constants (UXF-055) |
| Room proposal | Yes, live, even after acceptance (UXF-009) |
| Studio commercial proposal | No. Separate record |
| Delivery baseline | No. Checklist only (UXF-058) |

**Not assessed.** L0, L1 and L2 hierarchy, feature search, presets, mutually exclusive options, saved configurations, undo, comparison. The feature catalogue comes from seeded room parts, not from the product line's curated catalogue.

## 4. Spatial Graph (planned as part of DR-ROOM-03; SC-C13, W3)

**What works.** Guest copy deliberately keeps the term "spatial graph" off guest pages, so nothing promises it. A routed capability map page (DR-ROOM-03) shows a layered map with coverage labels and a link to Choose features, and loaded on H2.

**What is broken**

| Finding | Severity | Runtime |
|---|---|---|
| UXF-110 MSOCK and Spatial Graph are not wired; the admin UI offers MSOCK as if it were | UX-FUTURE | Static |
| UXF-031 The capability map cites requirement references from the room document, so it can disagree with the published requirements page | UX-MEDIUM | Static |
| UXF-010 New rooms inherit the demo room's capability map | UX-HIGH | Confirmed on H2 |
| UXF-105 Gold link and dark-mode coverage chips fail contrast | UX-LOW | Observed on H2 |
| UXF-077 Fixed grid minimum may overflow at 390 px | UX-LOW | Register static, Low confidence. RUN-ROOM found no overflow at 390 px and reports it refuted |

**Assessment.** The brief's graph checklist (executive and technical views, zoom, pan, search, tabular alternative, large-graph performance, export) cannot be assessed: there is no graph. The handover has no capability map to inherit. This is future evolution, correctly unpromised.

## 5. RFP workbench (DS-BID-02 to DS-BID-13)

**What works**
- RFP import guesses columns, reconciles counts per section and makes the bid manager confirm any difference (UXS-077, UXS-082). On H2, a synthetic three-line file went from upload to three lines in 0.95 s and to the first approved answer in 5 clicks and 1 field (J-RC-01).
- The workbench opens on what needs the person (UXS-019) and keeps the bid, lane, line and view in the address on its own screens (UXS-037).
- The matcher is deterministic, states its basis and leaves gaps blank (UXS-071).
- Four eyes is explained, not just enforced (UXS-036). Approval is lost on change; costed and dated lines are never bulk accepted (UXS-073).
- Bulk accept explains its policy, lists every line and reports what it held back (UXS-035, UXS-083).
- Bid sign-off is a model decision screen and the submission check groups blockers by holder (UXS-080, UXS-078).

**What is broken**

| Finding | Severity | Runtime |
|---|---|---|
| UXF-008 Bid context lost on every menu move; the workbench silently loads the demo bid with no switcher | UX-HIGH | Static |
| UXF-037 Undo can still show after the accept has been sent (seen 4.8 s after); closing the tab drops the accept silently | UX-MEDIUM | Confirmed on H2 |
| UXF-056 Fitment explains its band only in general terms; "Written by AI" appears with no AI behind it | UX-MEDIUM | Static |
| UXF-038 Ask an expert is cut off from the line | UX-MEDIUM | Static |
| UXF-039 No find, no section filter, "mine" not kept in the link | UX-MEDIUM | Static |
| UXF-040 Bid cockpit drills through to nothing | UX-MEDIUM | Static |
| UXF-034 "Send chase reminder" only writes a log entry | UX-MEDIUM | Static |
| UXF-027 Kit readiness sits outside the submission check | UX-MEDIUM | Static |
| UXF-098 ARIA that is not allowed on the workbench | UX-LOW | Observed on H2 |
| UXF-015, UXF-044, UXF-046, UXF-047 (TH-02) The bid extras pages use legacy kits: placeholder-only labels, low-contrast borders, unannounced results, hard-coded English | UX-HIGH to UX-MEDIUM | Static; RUN-VISUAL measured placeholder-only fields and border contrast on first view |

**Bid set-up** before import took 28 clicks and 14 fields on H2 (J-RC-01 context).

**Not tested.** Medium and large RFPs. Only a three-line synthetic file was imported, so grid performance, virtualisation and the 2,268-line case the strategy names are unmeasured. Matcher precision on real RFP text is unmeasured; confidential packs were out of bounds. Whether this beats the spreadsheet process needs people.

## 6. Sandbox (DS-SEL-07, DS-SBX-01 to DS-SBX-04, DR-ROOM-12, DR-ROOM-13)

**What works**
- Sandbox operations says plainly that no cloud is provisioned (UXS-008).
- Request validation and a tidy operations lifecycle: claim, fail with a note, retry, extend to a 90-day cap, expire, reclaim, with a five-item Day 0 checklist that sets ready (`work/AI/value_chain.csv` link 8).
- Every lifecycle action is audited.

**What is broken**

| Finding | Severity | Runtime |
|---|---|---|
| UXF-002 The room sandbox page always says ready, 100 percent, with a fixed demo address, whatever the studio did. On H2 it showed ready while the room's own plan said "by 20 Jan" | UX-HIGH | Observed on H2 |
| UXF-011 "Start guided session" opens nothing | UX-HIGH | Static |
| UXF-005 The request page is tied to the demo room and shows no past requests | UX-HIGH | Static |
| UXF-026 The sales lead is never told the sandbox is ready | UX-MEDIUM | Static |
| UXF-020, UXF-071, UXF-101 The developer kit's working persona (the prospect IT evaluator) cannot sign in to it | UX-MEDIUM, UX-LOW | UXF-101 observed on H2 |
| UXF-084 Set-up stages show done or pending by dot colour only | UX-LOW | Static; RUN-ROOM notes confirm |

**Which kind of sandbox?** In the brief's terms this is a simulated view on the prospect side and a manual request queue on the staff side. No customer-scoped or provisioned environment exists, by design for this release. The problem is that the prospect is not told.

## 7. Proposal (DR-ROOM-11)

**What works.** The page is clear and the decision box is explicit. Request a change needs a note. Proposal versions are listed.

**What is broken**

| Finding | Severity | Runtime |
|---|---|---|
| UXF-009 Priced live from hard-coded rates; rewrites version 2 with today's total; accepted figures change afterwards; no deal desk step between a guest change and the price | UX-HIGH | Observed on H2 |
| UXF-033 One click accepts the proposal; no confirmation, summary or "subject to contract" | UX-MEDIUM | Confirmed on H2 |
| UXF-060 Decision stamps use the real clock, so the acceptance predates the business date of the version accepted | UX-MEDIUM | Observed on H2 |
| UXF-072 Validity shown but never enforced | UX-LOW | Static |
| UXF-092 An over-long change note is refused with the wrong message | UX-LOW | Static |

**Open decision.** Is the room's accept binding, or agreement in principle until commercial and the final approver approve a priced version? The register treats this as the product owner's call.

## 8. Commercial (DS-DSK-01 to DS-DSK-04)

**What works.** A real discount workflow with versions, approval levels and audit. Refusals name the rule ("above 5% must be approved", the 28 percent guardrail). The price book carries limits that the BU head approves; routing just does not read them yet (UXF-014).

**What is broken**

| Finding | Severity | Runtime |
|---|---|---|
| UXF-014 Discount authority set in three places; only the hard-coded constants route | UX-HIGH | Static |
| UXF-005 The proposal builder is tied to the demo room | UX-HIGH | Static |
| UXF-055 Three unconnected cost models price the same deal; margin is a constant | UX-MEDIUM | Static |
| UXF-035 Discounts above the BU limit stay pending with no way forward | UX-MEDIUM | Static |
| UXF-009 The approved desk proposal never reaches what the prospect sees | UX-HIGH | Observed on H2 (room side) |
| UXF-080 The printable proposal is off-brand and untranslated | UX-LOW | Static |
| UXF-086 Money and dates formatted four ways; the pipeline hard-codes pounds | UX-LOW | Static |

**Runtime.** RUN-VISUAL loaded every deal desk screen read-only (rendered, no console errors; "No proposal draft yet" on DS-DSK-02). No proposal, discount or redline was written at runtime.

## 9. Approvals and governance

**What works**
- Bid sign-off is a self-contained decision screen (UXS-080). On H2 the final approver locked a submission in 2 clicks (J-RC-02).
- Four eyes explained (UXS-036); People and access keeps the four-eyes pair on one page (UXS-041).
- Bid decision: sales lead recommends, BU head confirms (UXS-014).
- Every workflow change and every refusal is in an insert-only audit (UXS-068, UXS-075).

**What is broken**

| Finding | Severity | Runtime |
|---|---|---|
| UXF-013 No "waiting for you" list and no notifications; approvers find work by opening each screen | UX-HIGH | Static |
| UXF-006 The BU head has no menu entry to the leadership pages | UX-HIGH | Confirmed on H2 |
| UXF-007 60 of 74 studio Read grants have no entry point | UX-HIGH | Confirmed on H2 (1 of 10 sampled grants reachable) |
| UXF-036 Nine approval points, at least five patterns; the shared decision panel is used once | UX-MEDIUM | Static |
| UXF-014, UXF-035 Discount routing and the stuck executive tier | UX-HIGH, UX-MEDIUM | Static |
| UXF-033 Binding acts with no confirmation (room publish approve also had none on H2) | UX-MEDIUM | Confirmed on H2 |
| UXF-003 Room guard checks self-attested | UX-HIGH | Static |

**Decision packet.** Only bid submission comes close to the brief's packet (decision, context, evidence, version, next step). The others lack the policy, the previous and proposed values, or a reason on disabled buttons. Delegation, reminders, escalation and mobile approval were not found.

## 10. Knowledge (DS-KNW-01 to DS-KNW-14, DS-ADM-11)

The readiness check (DS-KNW-11) was built on 10-Dec by the coordinator's own session. We report it like any other screen.

**What works**
- Readiness is worked out live, each gap links to the screen that fixes it with the line carried, and Publish stays hidden until every check passes (UXS-006, UXS-020, UXS-039, UXS-086). On H2 the knowledge fix link did clear its check, and readiness to publish took 2 clicks and 1 field across two people (J-RC-03).
- The answer library has a proper draft, review, approve and retire lifecycle.

**What is broken**

| Finding | Severity | Runtime |
|---|---|---|
| UXF-018 Readiness counts tables that its own fix links cannot change; the product line lists differ on every screen | UX-MEDIUM | Partly confirmed on H2: the knowledge link works, the registration link cannot help |
| UXF-061 Status says "Ready to publish" at 3, 4 or 5 of 6 checks | UX-MEDIUM | Observed on H2 |
| UXF-062 A gap clears by typing a file name and row counts; no file is read | UX-MEDIUM | Observed on H2 |
| UXF-041 Admin lists and the product line registry do not drive the screens that use them | UX-MEDIUM | Observed on H2 |
| UXF-042 Generic knowledge and admin pages are thin forms; the line resets on every screen | UX-MEDIUM | Static (TH-02) |
| UXF-065 The product line selector has no accessible name | UX-MEDIUM | Observed on H2 |
| UXF-021 Six governance screens save records nothing uses, and do not say so | UX-MEDIUM | Static |
| UXF-110 MSOCK offered as a source with nothing behind it | UX-FUTURE | Static |
| UXF-091 Eligible answer owners use a different grant rule | UX-LOW | Static |

Running the check also bumps the published version tag (v2027.5 to v2027.7 on H2), a side effect noted by RUN-CONFIRM.

**Protected against silent change?** Library answers move through review states, but room content outside the published snapshot is edited in place (UXF-031), so approved room content is not fully protected.

## What was not tested

- No human participants. No task success rates, satisfaction or System Usability Scale scores exist.
- The production build and the Oracle profile. Only a static Oracle comparison exists (`work/TECH/environment_equivalence.csv`).
- Large RFPs; write actions on the commercial and sandbox operations screens; forms that open behind buttons on the studio sweep (left closed to stay read-only).
- A screen-reader pass with a real reader.
- Real email, invitation delivery, provisioning or AI calls. None exist, and the method forbade them.
