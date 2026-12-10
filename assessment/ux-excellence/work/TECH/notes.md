# TECH workstream: technical experience quality and test evidence

Static analysis only. We read code, migrations, configuration, tests and docs at the baseline. We ran no build, test, server or browser, and we did not connect to any database. Every claim below cites a file and line. Where something needs a runtime or Oracle check, we say so.

Outputs in this folder:

- `findings.json` (11 findings), `strengths.json` (10), `questions.json` (3)
- `test_assertion_review.csv`: summary counts, 30 sampled tests with what they really prove, and 9 coverage gaps
- `environment_equivalence.csv`: 20 behaviours compared between H2 and Oracle, each with a verification step

## 1. User-facing resilience

### Error contract (observed)

The API returns one RFC 9457 problem body for every refusal, with `errors[].code` and a sentence written for people (`ProblemHandler.java:26-123`, `ErrorCode.java:9-80`). Unexpected errors are logged and answered with "Something went wrong on our side. Try again." (`ProblemHandler.java:112`). The UI turns every failure into a typed `ApiError` (`api-error.ts`). This is a good base and we record it as a strength.

Two weak points in the catalogue:

- `VAL-REQ` serves both 400 (missing Idempotency-Key) and 422 (missing field). Room code also uses `VAL-LEN` and `ROOM-PROPOSAL-STATE`, which are not in `ErrorCode`.
- Any database refusal that is not mapped becomes a 500 with "Try again", even when retrying cannot help (F-TECH-009).

Message quality is mostly good. One prospect-facing defect: a change note over 1500 characters is refused with "Write the change you would like us to make." (F-TECH-007).

### Loading, empty and error states (observed)

The shared `wc-state` component keeps loading, empty and error apart (`state.component.ts:24`). We counted 58 error states and 13 empty states in studio and deal-room templates. Most error states sit next to a retry. The knowledge workspace (11 screens) and the admin workspace (7 screens) each use one page with one load state, so a failure on one panel blanks the lot. We note this but did not raise it as a finding, because those screens are partly placeholder (DISC and BIZ cover maturity).

### Failed actions (observed)

Failed writes are mostly shown as error toasts: 42 calls in 23 files. Toasts close after 6 seconds (`toast-queue.ts:20`). The shared error handler states the house rule that errors are never toasts (`error-handler.ts:12-14`). F-TECH-003.

### Optimistic concurrency (observed)

The wiring is complete: one `ifMatch` helper used by every API client (`api-base.ts:36-39`), 412 `VERSION-STALE` from the service, and stale-version tests in eight API suites. The weak part is what the person sees:

- Five areas (admin, bid set-up, library, room access, workbench) reload the record and say so.
- Pursuit, meetings, commercial, engagement, enablement, knowledge and submission show the server text only and keep the old version, so the next save fails too (F-TECH-004).
- The shared library promises a page-level conflict banner for any conflict nobody catches. No shell subscribes to it (F-TECH-002).
- `ApiError.isConflict` is 412 only, while `kind === 'conflict'` also covers 409.

### Undo windows (observed)

Bulk accept on the workbench holds approvals in the browser for the undo window. It sends them when the window closes or when the person leaves the page, and it says "too late" honestly afterwards (`workbench.model.ts:355-398`). Closing the tab inside the window sends nothing, and the code comment says so. The room plan offers an undo on a tick (`plan.page.ts:84`). No other destructive action offers undo. INTERACTION.md asks for undo "where possible". We see no gap that needs raising beyond what DSY and ROOM cover.

### Idempotency and double submits (observed)

Creates carry an Idempotency-Key. `IdempotentAction` keeps one key per user action across retries (`api-base.ts:65-81`), and pages guard with a busy flag. There are three copies of `newIdempotencyKey` (api-base, admin.api, library.api), which is minor duplication. A known edge case: an invite replayed after an API restart is answered with a link signed by the new key, which does not open (F-TECH-010).

### Session expiry (observed, needs runtime confirmation)

This is the most serious technical experience issue we found (F-TECH-001):

- Both apps load the session in an app initializer.
- The stored token is trusted without a validity check.
- A 401 at start-up rejects the initializer, and the page stays on the static boot skeleton forever.
- "Sign in again" reloads the page in live mode, so it leads into the same state.
- With the default empty demo secret, every API restart triggers this for every open tab.

The banner copy, "Sign in again to carry on", also suits staff but not a prospect. A prospect has no password and must reopen their personal link (Q-TECH-003).

### Entitlement guards (observed)

Each screen route has a `canMatch` on the person's personas (`app.routes.ts:28-31`). Anything unmatched falls through to one neutral "not available" page (`app.routes.ts:184-193`). The service answers 404 rather than 403 where existence must not leak (meetings, other rooms). This is good practice. The cost is that a person sent a link to a screen they lack gets "not available" with no hint of who can grant access. We leave that to PER and A11Y to judge.

### Lazy loading and bundles (observed from an existing build, not rebuilt)

Every screen is a lazy `loadComponent`. Many screens share a page chunk (knowledge, admin workspace). The existing 9 Dec build lists about 0.97 MB of initial JavaScript for studio and 0.76 MB for the room, uncompressed. That is inside the 1.1 MB warning budget in `angular.json`. We do not know which configuration produced that build, so treat the figures as indicative.

### Environments in the UI (observed)

- The default and demo builds answer bids, meetings and rooms from the in-browser stand-in.
- Live mode sends everything except reference data to the service.
- Production uses an ARX stub that refuses sign-in until single sign-on exists.

This matches the known placeholders. One leftover we noticed: the bid decision page defaults the call date to the literal 2027-01-12 when none is stored (`bid-decision.page.ts:65`). That is a demo value hard-coded in a page. It is a placeholder-honesty question for BIZ and ROOM, not a technical defect.

## 2. Test evidence

Counts by reading, not by running:

- **API**: 36 test files, 254 `@Test` methods. All run on H2 (the local profile).
- **UI**: 89 spec files, about 585 tests and 2,042 assertions. Studio and deal-room own 24 files with 199 tests. The rest test the shared libraries.
- **Other evidence**: a stand-in versus live parity script, five db-move replays (before and after the move from documents to tables), and Playwright screen sweeps under `app/_verify` (for example 236 ok lines for the room on 9 Dec).

What the tests really prove:

- **Bid workbench, submission, meetings, library, admin access, room invites and bid set-up** have strong API tests. They drive the real endpoints through MockMvc, hit the database and assert rules, refusals, audit and outbox rows. Examples: four eyes, approval reset on edit, lock after final sign-off, the overdue job raising once, the business date deciding overdue.
- **Commercial and sandbox** have only unit tests with the store and access gate mocked, or a single pure function. Pursuit writes (intake, publish approval, bid decision, close) have no endpoint test. They rely on a recorded replay that compares answers but asserts no rule (F-TECH-008).
- **Workbench extras** (expert queries, cockpit, pre-bid questions, kit, clarifications) are checked for status codes and non-null fields only.
- **Studio and deal-room feature specs** test the stand-in, not the screens. They dispatch requests to the mock engine and assert its answers. No page in either app is rendered in a test. Only the bid set-up spec checks the real HTTP client.
- **Nothing tests the error, conflict or session paths in the UI**, which is why F-TECH-001 to F-TECH-004 went unnoticed.

The room spec has a useful guard that page text and room content carry no internal words or other client names. Keep it.

Journeys and screens with no meaningful assertion-level coverage are listed as `gap` rows in `test_assertion_review.csv`: UJ-C01, UJ-C02, UJ-D01, UJ-E02, UJ-E03, UJ-E04, UJ-E06, UJ-F01 to UJ-F03 and UJ-G01 on the service side; DS-HOM-01 and the global pages for bootstrap failure; DR-ROOM-12, 14 and 15; and anything on Oracle.

## 3. Environment equivalence, H2 and Oracle

The team designed for Oracle from the start:

- shared migrations
- identity columns
- H2 in Oracle mode with Oracle null ordering
- the service pinned to UTC
- byte-aware limits in import and minutes
- an audit trigger on each engine

Only V4 differs by vendor. Nothing used needs Oracle 21c.

The real differences are about time, text length and configuration, not SQL dialect:

1. **Time.** SQL defaults and many updates use `SYSTIMESTAMP` or `SYSDATE`, which on Oracle follow the database host's zone. Grant validity compares against `CURRENT_TIMESTAMP`, which follows the session zone (UTC). On H2 both are the JVM clock. If the Oracle host is not on UTC, a newly approved grant is out of force for the offset. The business date adds a fourth clock for demos (F-TECH-005, EE-05 to EE-08).
2. **Text length.** Oracle VARCHAR2 counts bytes by default and H2 counts characters. Most validators count characters. Multi-byte names and notes near a limit pass on H2 and fail on Oracle with a "Try again" 500 (F-TECH-009, EE-09, EE-10).
3. **Keys.** Demo and link signing keys are empty on every profile, so the persistent Oracle stack signs everyone out at each restart (F-TECH-010, EE-17).
4. **Not verified.** No automated test runs on Oracle. OracleCheck reads objects, row counts and the audit guard only. Large CLOB documents, lock waits and pool size are not exercised (EE-13, EE-14, EE-19).

Each row in `environment_equivalence.csv` names a read-only check that settles it. The first one to run: `SELECT DBTIMEZONE, SESSIONTIMEZONE, SYSTIMESTAMP, CURRENT_TIMESTAMP FROM DUAL` and the NLS length and character set parameters on the service's own connection.

## 4. What we did not assess

- Runtime behaviour of any finding. F-TECH-001 needs a live-mode reproduction, and F-TECH-005 needs the Oracle zone.
- Oracle itself (out of bounds for this audit).
- Actual bundle size of a fresh production build.
- Performance under load.

## 5. Placeholders touched

- **Single sign-on.** The production UI build refuses sign-in through an ARX stub (`environment.ts`), and the API's oidc mode refuses every request. Both say so in code. The UI does not say so to a person beyond the stub message. Not approved for production. This affects every journey.
- **Demo clock "N days old".** Covered by F-TECH-005 and EE-08. The service and the stand-in deliberately differ on clock fields, and the parity script excludes them.
- **MTG-01 201 versus 200.** We did not re-check this. RUN owns the runtime status codes.
