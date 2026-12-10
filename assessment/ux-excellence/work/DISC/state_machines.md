# State machines (DISC, static analysis)

Every status lifecycle we found, its transitions, and where each is enforced. "DB check" is the CHECK constraint in the migration. "Service" is the Java guard that refuses a wrong transition (409 or 422). "UI" is where the page hides or disables the action. Paths are relative to `D:/Microsite/Deal_Studio/app/`.

Static only. Nothing here was run.

## A word on duplicates first

The same business object often has two lifecycles held in two places. This matters more than any single machine below, because a screen can move one copy while another screen reads the other.

| Object | Copy 1 | Copy 2 | Linked? |
|---|---|---|---|
| Deal room | Pursuit room `DS_PUR_ROOM` (draft, in_review, returned, published), made on DS-STU-01/02 | Guest room `DS_ROOM_ROOM` (DRAFT, LIVE, CLOSED), the one prospects open | No. No code inserts `DS_ROOM_ROOM`; only demo migration `db/migration/demo/V151__demo_room.sql:7`. The demo pair is mapped by a fixture (`RoomTelemetry.java:46-75`). |
| Room guests | `DS_PUR_ROOM_GUEST` (active, expiring_soon, expired) via `/pursuit/rooms/{id}/guests` | Guest seats and invites in the room package via `/deal-rooms/{id}/guests` (DS-SEL-01) | No. The pursuit copy is used only by the unrouted `buying-team.page.ts` (AS-SCR-002). |
| Opportunity | `DS_PUR_OPPORTUNITY` P0 to P5 (DS-SEL-04/05/06) | `DS_BID_OPPORTUNITY` OPEN, WON, LOST, CLOSED (DS-BID-01) | No. Bid set-up never reads the bid decision taken on DS-SEL-05 (no reference to DS_PUR in `bidsetup/`). |
| Proposal | Desk proposal in JSON document `commercial` (draft, awaiting-approval, shared) | Room proposal in JSON document `room` (status, change_requested, accepted) | No. Nothing sets a desk proposal to `shared` (`CommercialService.java:128` only reads it). |
| Sandbox | Studio request in JSON document `sandbox` | Room sandbox view, always `ready` (`RoomWorkspaceService.java:362`) | No. |
| Answers | `DS_LIB_ANSWER` (DS-KNW-06, used by the bid matcher) | `DS_KNW_ANSWER` (knowledge workspace, counted by readiness) | No. |
| Product line | `DS_CFG_PRODUCT_LINE` (DS-ADM-11) and `DS_ADMG_PRODUCT_LINE` (admin governance) | `DS_KNW_LINE` (knowledge workspace, readiness) | No. |
| Response scale | `DS_BID_SCALE*` per bid (DS-BID-03) | `DS_ADMG_SCALE` library (DS-ADM-09) | No. |

## 1. Bid (formal track)

**Bid** `DS_BID_BID.STATUS`: OPEN, SUBMITTED, LOCKED, WITHDRAWN (DB check `V2__bid.sql:80`).

| From | To | Trigger | Enforced |
|---|---|---|---|
| (none) | OPEN | Create bid on DS-BID-01 | `BidSetupService` (perm BID_CREATE, screen DS-BID-01) |
| OPEN | SUBMITTED | Final approver approves submission on DS-BID-11 | `SubmissionDao.java:67-72` (only from OPEN at the read version), `SubmissionService.java:249` (perm BID_FINAL_SIGNOFF) |
| SUBMITTED | (writes refused) | Any line write after submit | `SubmissionService.java:416-420` BID-LOCKED |
| any | WITHDRAWN | none found | Value allowed by DB only. No transition in code. |

**Requirement line** `DS_BID_REQUIREMENT_LINE.STATUS`: DRAFTED, IN_EDIT, SIGNOFF, RETURNED, APPROVED, CHANGED, LOCKED (`V2__bid.sql:175`).

| From | To | Trigger | Enforced |
|---|---|---|---|
| DRAFTED / IN_EDIT / RETURNED | APPROVED | Owner approves a standard line | `BidService.java:302`; `ApprovalRule.java` decides if sign-off is needed instead |
| DRAFTED / IN_EDIT | SIGNOFF | Send for sign-off, or a guarded fit (Extend, Roadmap, Partner), priced or dated line | `BidService.java:341, 507`; four eyes D1 (`DECISIONS.md` D1) |
| SIGNOFF | APPROVED / RETURNED | Reviewer signs or returns | `BidService.java:366-377` |
| APPROVED | CHANGED | Money or date edited on an approved line (D4) | `BidService.java:468-472` |
| SIGNOFF | IN_EDIT | Owner edits while waiting | `BidService.java:457-458, 490-492` |
| APPROVED | IN_EDIT | Reopen | `LineActionsService.java:160-182` (bid must be OPEN) |
| APPROVED | LOCKED | Submission approved | `SubmissionDao.java:60-62` (only APPROVED rows) |

Submission check counts APPROVED and LOCKED as done (`SubmissionCheck.java:37`). UI: workbench actions follow `LineView` action flags from the server.

**RFP import** `DS_BID_IMPORT.STATUS`: UPLOADED, MAPPED, COMMITTED, REPLACED (`V110__bid_setup.sql:111`). Steps are gated by state in `RfpImportService.step(...)` (`RfpImportService.java:489-492`), for example counts only in MAPPED (`:261`).

**Submission decision** `DS_BID_SUBMISSION_DECISION.DECISION`: APPROVE, RETURN (`V120`). Recorded per decision; RETURN keeps the bid OPEN.

**Workbench extras** (`V210__bid_workbench_extras.sql`), enforced in `BidWorkbenchExtService.java` with role sets:

| Object | States | Notes |
|---|---|---|
| Expert query | open, answered | answer by BID or CED |
| Pre-bid question | submitted, answered | log answer by BID |
| Kit part | pending, in_review, ready | free move between states; file is a typed name |
| Clarification | open, answered, awaiting_signoff, signed_off | changes a promise: PRV sign-off |

## 2. Pursuit and deal room (quick track)

**Pursuit room** `DS_PUR_ROOM.STATUS`: draft, in_review, returned, published (`V170__pursuit.sql:55`).

| From | To | Trigger | Enforced |
|---|---|---|---|
| (none) | draft | Intake on DS-STU-01 | `PursuitService.java:144-185`; screen DS-STU-01 |
| draft / returned | in_review | SEL submits; every guard must be pass | `PursuitService.java:201-209` (GUARD_OPEN) |
| in_review | published | FAP approves | `PursuitService.java:212-224`; sets placeholder `shareUrl` (`:221`) |
| in_review | returned | FAP returns with a note | `PursuitService.java:227+` |
| published | (version) | New room version, then approve | `PursuitService.java:244, 260` |

Guard `pass/attention`: three guards are created as pass, one as attention (`PursuitService.java:176-179`). Resolve sets pass with no check (`:190-197`).

Room version `draft, live, superseded` (`V170:95`). Campaign `live` only; invite `invited, visited`; campaign lead `new, qualified`.

**Guest room** `DS_ROOM_ROOM.STATUS`: DRAFT, LIVE, CLOSED (`V150__room.sql:41`). Snapshot `QUEUED, PUBLISHED` (`V150:77`). Plan step done Y/N, side BANK/OURS. Only the demo room exists. Publish: `/deal-rooms/{id}/actions/publish` (screen DS-STU-03).

**Guest access** (DS-SEL-01, `RoomSellerService.java`): invite, extend, expire, reissue, remove. Removed refuses extend and reissue (`:289, 306, 319`). Link life `room.link-days: 14`, warning `warn-days: 3`, session `session-hours: 12` (`application.yml`). Days judged on the business date (`RoomClock.java:7-9`).

**Room questions**: asked by a guest (Idempotency-Key), answered by staff with If-Match (`RoomService.java:413-440`, `RoomSellerService.java:380`). Topic PRODUCT, TECHNICAL, COMMERCIAL, PLAN.

**Room workspace document** (`RoomWorkspaceService.java`): NDA accepted once (`:166`, only PIT may accept, `:315`); restricted documents need the NDA (`:186`); proposal `change_requested` then `accepted` (`:207-237`), accepted is final; sandbox always `ready` (`:362`).

## 3. Opportunity (P0 to P5)

`DS_PUR_OPPORTUNITY.STAGE` P0..P5, outcome open/won/lost, verdict pending/bid/no_bid (`V170:185-190`).

| From | To | Trigger | Enforced |
|---|---|---|---|
| (none) | P0 or P3 | Capture lead | `PursuitService.java:343-344` |
| Pn | Pn+1 | Advance, only when the stage's fields are complete | `PursuitService.java:384-392, 725-729` (P3 needs verdict bid) |
| any | P5 + won/lost | Close on DS-SEL-06 | `PursuitService.java:437` |
| won or P3/P4 | handover draft, ready, baselined | DS-SEL-08 | `PursuitService.java:447-452`, `V170:216` |

The bid opportunity `DS_BID_OPPORTUNITY` (OPEN, WON, LOST, CLOSED) has no transitions in code that we found beyond seed.

## 4. Commercial (JSON document `commercial`)

Proposal: draft, awaiting-approval, (shared: read only, never set). Discount request: pending, approved, rejected.

| From | To | Trigger | Enforced |
|---|---|---|---|
| (none) | draft | Create proposal | `CommercialService.java:106` |
| draft | awaiting-approval | Discount request over 5% | `CommercialService.java:174-181`; one open request at a time |
| pending | approved / rejected | BUH decides | `CommercialService.java:199-216`; proposal back to draft |
| any | refused | Discount over 18% | `CommercialService.java:135` |

The 5% and 18% limits are literals; the price book's own limits (DS-DSK-01) are not consulted. Price book: limits approved by BUH (`/price-books/{id}/actions/approve-limits`).

## 5. Sandbox (JSON document `sandbox`)

requested (or queued), in-progress, failed, awaiting-readiness, ready, expired, reclaimed (`SandboxService.java:88, 111-150`).

| From | To | Action | Who |
|---|---|---|---|
| requested/queued | in-progress | claim | OPS |
| in-progress | failed | mark-failed (note) | OPS |
| failed | in-progress | retry | OPS |
| in-progress / awaiting-readiness | awaiting-readiness or ready | day0-check items | OPS; ready when all pass |
| ready / awaiting-readiness | same, longer | extend (max 30 a time, 90 cap) | OPS |
| any but reclaimed | expired | expire | OPS |
| expired / failed | reclaimed | reclaim | OPS |

No provisioning behind any step. The room sandbox page ignores this machine.

## 6. Knowledge

**Library answer** `DS_LIB_ANSWER`: DRAFT, IN_REVIEW, APPROVED, RETIRED (`V140:50`); actions submit, approve, return, review, retire (`AnswerService.java:330-488`). Derived views current, stale (review date passed), mine (`:638-643`).

**Proof** `DS_LIB_PROOF`: DRAFT, WITH_LEGAL, CONFIRMED, NOT_COVERED, RETIRED (`V140:119`); send-to-legal, confirm, decline, retire (`ProofService.java:238-326`). Derived usable or expired by use-until date (`:357`). Pick needs perm PROOF_USE (`:279`).

**Promotion** (library): candidate, promoted, via DS-KNW-13.

**Knowledge workspace** (`V190__knowledge.sql`): mostly single-state records (annexure current, journey published, feature active, template published). Two-state: upload needs_fix/validated, release diff pending_approval/approved, proof consent pending_legal/approved, health open/resolved, promotion pending/promoted, readiness ready_to_publish/published. Readiness publish is refused unless every computed check passes (`ReadinessCheck.java`, `KnowledgeController.java:99`).

## 7. Approvals and access (admin)

| Object | States | Enforced |
|---|---|---|
| Grant request | PENDING, APPROVED, REJECTED, WITHDRAWN (`V130:57`) | `AccessAdminService.java:695-738`, screen DS-ADM-01 |
| Access review | OPEN, SUBMITTED, CONFIRMED; item KEEP/REMOVE (`V130:85,100`) | `AccessAdminService.java:855-990` |
| Product line (admin) | REGISTERED, DETAILS_DONE (`V130:150`) | `ProductLineAdminService` |
| List value | active Y/N (retire, restore) | `ListAdminService`, roles ADM/SOP |
| Governance grant | active, revoked | `AdminGovernanceService` |
| Config release | draft, approved, promoted, rolled_back (`V202:173`) | `AdminGovernanceService.java:208-218`; approve by SEC or PLP |
| Scale (library) | money confirmed Y/N | COM confirms |
| Integration | healthy, degraded, failing | typed by the admin, no probe |
| Config version (foundation) | DRAFT, APPROVED, PUBLISHED, ROLLED_BACK, REJECTED (`V1:43`) | No service writes it that we found |
| Segregation of duties (D1) | on/off per BU | `SettingService.java:60-98`, perm CFG_APPROVE |

## 8. Meetings and actions

Meeting RECORDED, DRAFTED, CONFIRMED; minutes DRAFT, CONFIRMED, SUPERSEDED (`V103:24, 63`). Confirm is blocked until the draft is complete; closing an action (DONE, DROPPED) needs a closing note (`V103:109`, DB enforced). Overdue scan job every 15 minutes (`application.yml dealstudio.jobs`), on the business date.

## 9. Enablement and partner

Developer key active, revoked, expired; practice room active, closed; partner deal pending_approval, approved (`V200`). Approve by SEL (`EnablementPartnerController.java:68`).

## 10. Identity and session

User ACTIVE, DISABLED, LEFT; guest INVITED, ACTIVE, EXPIRED, REMOVED (`V1:126, 257`). Staff token nonce refused after sign-out (`V106__session_sign_out.sql`). Demo sign-in refused unless `dealstudio.auth.mode=demo` (`CallerService.java:93`, `RoomService.java:517`).
