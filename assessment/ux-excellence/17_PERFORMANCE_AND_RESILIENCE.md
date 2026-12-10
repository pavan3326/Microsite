# 17 Performance and resilience

Deal Studio (internal studio) and Deal Room (prospect room). Baseline master at 6c2a495, assessed 10-Dec-2026.

## Summary

- **We have no production performance figures.** Every timing here comes from Angular development servers on one workstation, serving unminified bundles, against an isolated in-memory H2 copy with synthetic data. They show relative cost between screens. They must not be quoted as what a user will see (UXF-102).
- **On that stack, a cold load took about 4.6 seconds to network idle in both apps.** Studio median 4,638 ms over 74 loads; room median 4,588 ms over 120 loads. Most of that is the dev server shipping about 62 MB of unminified code per cold load. API calls were fast: apart from demo sign-in, the slowest studio call was under 100 ms.
- **Core Web Vitals were not measured.** No LCP, INP or CLS figure exists for either app. The proposed targets in the brief are targets, not measurements.
- **The most serious resilience defect is the expired-session dead end** (UXF-016, UX-HIGH, confirmed). When a saved sign-in is no longer valid, both apps stay on the loading skeleton with no message. Pressing "Sign in again" leads back into the same state.
- **Errors and conflicts are detected well and reported badly.** The service refuses stale writes with a clear problem body, every write carries a version, and creates carry an idempotency key (UXS-061 to UXS-063). But the person sees a toast that is gone in about 6 seconds, the field is not marked, and in the room their own change is dropped (UXF-049, confirmed).
- **Undo exists in one place and can mislead.** Bulk accept offers Undo for a window that can close while Undo is still on screen, and closing the tab inside the window silently drops the accept (UXF-037, confirmed).
- **About one room load in six aborts a sign-in or session call during boot.** Every page still rendered (UXF-108).
- **Oracle was not exercised.** Only a static comparison exists. Its biggest risks are time zones, byte-counted text limits and signing keys that change at every restart (UXF-051, UXF-053, UXF-054).

## 1. Environment and method

| Item | Value |
|---|---|
| Data | Isolated in-memory H2 copy, synthetic seeded demo data, business date pinned at 11 Jan 2027 |
| Front end | Angular development servers in watch mode, unminified, one per app, on the same machine |
| Service | Local API on the same machine |
| Network | Loopback only. No throttling, no latency, no real network |
| Browser | Playwright Chromium, headless, one browser at a time |
| Cache | Cold: a fresh browser context per load, with demo sign-in by address on every load |
| Load measure | Start of navigation to Playwright network idle. Network idle waits for 500 ms of quiet, so every figure includes that 500 ms |
| Dataset | Seeded demo records: one guest room, a few bids, a 3-line synthetic RFP for the import timing |
| Hardware | One developer workstation. We did not record its specification, so the figures cannot be compared across machines |
| Not used | Production build, CDN, compression, Oracle, real users, field data |

Sources: `evidence/performance/load_studio.json`, `evidence/performance/load_room.json`, `work/RUN-VISUAL/screen_runtime.csv`, `work/RUN-ROOM/room_runtime.csv`, `work/RUN-CONFIRM/journey_timings.csv`, and the runtime files under `evidence/runtime/`.

## 2. Measured loads (dev server, cold)

### Studio: 74 loads (73 screen ids, DS-SBX-04 twice)

| Measure | Value |
|---|---|
| Network idle, median | 4,638 ms |
| Network idle, p90 (nearest rank) | 6,522 ms |
| Network idle, min and max | 3,655 ms and 10,130 ms |
| DOMContentLoaded, median | 3,595 ms |
| Transfer per cold load | median about 62.7 MB (range about 61.7 to 68.0 MB) |
| API calls per screen | 0 to 9, median 3 |
| Slowest calls | Demo sign-in, up to 1,923 ms once (on DS-DSK-04, the slowest load). All other calls well under a second |

Slowest five screens: DS-DSK-04 10,130 ms, DS-LDR-01 8,310 ms, DS-KNW-14 7,450 ms, DS-DSK-02 7,435 ms, DS-SEL-03 7,226 ms. The slowest load is explained by its sign-in call, not by the page.

### Room: 120 loads (13 pages, 30 page and persona pairs, 1440 and 390 px, light and dark)

| Measure | Value |
|---|---|
| Network idle, median | 4,588 ms |
| Network idle, p90 (nearest rank) | 6,112 ms |
| Network idle, min and max | 3,358 ms and 9,448 ms |
| DOMContentLoaded, median | 3,748 ms |
| Phone (390 px) versus desktop (1440 px) median | 4,582 ms versus 4,591 ms |
| Light versus dark median | 4,471 ms versus 4,644 ms |

Width and theme make no material difference on this stack.

### Bundles (static, from an existing build)

TECH read an existing 9-Dec build: about 0.97 MB of initial JavaScript for the studio and 0.76 MB for the room, uncompressed. Both sit inside the 1.1 MB warning budget the project sets. We do not know which configuration produced that build, so treat the figures as indicative (UXS-065). Every screen is lazy loaded.

### Operations timed on H2 (machine time, no human think time)

| Operation | Measured | Source |
|---|---|---|
| RFP upload to 3 lines created | 0.95 s | J-RC-01 |
| RFP import to first approved answer, including a second person's cold sign-in | 8.8 s total, of which 7.7 s was the cold sign-in and load | J-RC-01 |
| Readiness check answer | 0.16 s | J-RC-03 |
| Publish line version | about 13 ms after the click | J-RC-03 |
| Bid readiness shown (cold) | 7.9 s | J-RC-02 |
| Approve to locked | Not measured | J-RC-02 |

### Against the brief's list

| Brief item | Status |
|---|---|
| Initial loading | Measured on the dev server (above) |
| Authentication completion | Demo sign-in call measured inside each load; real single sign-on not available |
| Navigation between screens | Not measured. Every load was cold, so warm in-app navigation is untested |
| Dashboard rendering | Covered only as cold loads of DS-HOM-01, DS-SEL-02 and DS-LDR-01 |
| Search, filtering, grid interaction | Not measured |
| Record save | Publish (about 13 ms) only |
| Large RFP rendering | Not measured. The only import was a 3-line synthetic file. The workbench has no find or section filter for large bids (UXF-039) |
| Spatial Graph rendering | Not applicable: not built (UXF-110) |
| Proposal recalculation | Observed to update, not timed |
| Document preview, file upload | Not measured; room downloads are text stubs (UXF-011) |
| Background jobs | Not exercised |
| Theme switching | Not measured |
| LCP, INP, CLS | Not measured |
| Repeated calls, re-rendering, virtualisation, cache | Not inspected at runtime |

### Against the proposed operational targets

We cannot say whether the product meets the targets (feedback within 100 ms, navigation within 1 s, save and search within 1 s, dashboard content within 2 s), because we have no production build measure. On this stack the service calls are well inside them, and the cold page loads are well outside them for reasons that a production build should remove. The first step is UXR-046: measure on a production build.

## 3. Resilience, scenario by scenario

| Scenario | What happened | Observed or static | Does the person know what happened, and is work kept? | Finding |
|---|---|---|---|---|
| Expired saved sign-in, then reload | Both apps stay on the boot skeleton ("Loading Deal Studio", "Loading the deal room"). We watched for 16.1 s in the studio and 15.4 s in the room. No message; the only way out is clearing storage | Observed on H2 | No, and no | UXF-016 |
| Session ends while working (API answers 401) | Banner: "Your session has ended. Sign in again to carry on. Anything you had not saved is not kept." Sign in again reloaded into the same skeleton; still there after 30 s. The page body also said "Check your connection", which names the wrong cause | Observed on H2 | Partly; the banner is honest about unsaved work, the way back fails | UXF-016, UXF-094 |
| Guest session ends | The room says "Sign in again", but guests have no sign-in; the way back is their invitation email. The Sign in button opens the demo picker | Static; signed-out page observed | No | UXF-029 |
| Service restart | Signing keys are empty by default on every profile, so a restart refuses every staff token, and with UXF-016 the next reload sticks | Static | No | UXF-054 |
| Boot | 20 of 120 room loads logged an aborted sign-in or session call; the main frame navigated twice during boot. All rendered | Observed on H2 | Not visible to the person | UXF-108 |
| Concurrent edit | Two evaluators on Choose features: the second save got a 412, a toast said "A colleague changed the selection. We have loaded the latest." and was gone between 5.3 and 6.3 s. Their own tick was dropped and nothing marked it | Observed on H2 | Briefly; their change is lost | UXF-049 |
| Stale record elsewhere | Five areas reload and say so (UXS-040). Pursuit, meetings, commercial, engagement, enablement, knowledge and submission show the server text and keep the old version, so the next save fails too. The promised page-level conflict banner has no subscriber | Static | Inconsistent | UXF-050, UXF-048 |
| Validation error | Room brand page: an empty name and a bad colour each got a 422 naming the field. Only a toast, gone at about 6 s, no inline message. The studio invite disables Preview with "Fill in name, email and role" | Observed on H2 | Briefly; nothing on the field | UXF-049 |
| Over-long change note | Refused with the empty-note message; no limit shown | Static | Misleading | UXF-092 |
| Accidental navigation inside an undo window | Closing the tab 3 s after a bulk accept sent nothing and gave no warning; on reopening, the lines were still waiting. Leaving inside the app (clicking Home) sent the approvals at once | Observed on H2 | No (tab close) | UXF-037 |
| Undo after the window | Undo toast at 0.35 s; with the pointer on it, approvals were sent at 10.14 s but Undo stayed on screen; Undo at 15.0 s said "Too late to undo" | Observed on H2 | Told honestly, but late | UXF-037 |
| Duplicate submission | Creates carry one idempotency key per user action across retries, and pages guard with a busy flag. An invite retried after a restart returns a link that does not open | Static | Yes, except the restart edge | UXS-063, UXF-054 |
| Expired or revoked invitation | Plain, routine message naming the inviter ("This link expired on 6 Jan 2027. Ask Sam Okafor for a new one."); token removed from the address bar. No button or contact detail | Observed on H2 | Yes; no action offered | UXS-099, UXF-103 |
| Unknown, unbuilt or not-granted page | One neutral "This page isn't available to you" page | Observed on H2 | Yes; no hint of who grants access | UXS-098 |
| Unexpected server error | "Something went wrong on our side. Try again." Unmapped database refusals (for example, Oracle byte limits) would get the same text, inviting a retry that cannot work | Static | Misleading for that case | UXF-053 |
| Missing data | Empty states explain what will fill them (UXS-094, UXS-030) | Observed on H2 | Yes | |
| Partial processing | Bulk accept reports what it accepted and what it held back ("Accepted 4 lines under policy. 2 held back.") | Observed on H2 | Yes | UXS-035 |
| Failed panel on knowledge and admin pages | One load state for a whole multi-panel page, so one failure blanks all of it | Static, noted by TECH, not raised | Not tested | |
| Sandbox provisioning failure | Studio lifecycle has fail, retry, extend and expire; the prospect page still says ready | Static | The prospect is misled | UXF-002 |
| Slow network, failed upload, failed background job, permission change mid-session | Not tested | None | Not tested | |
| AI service unavailable | Not applicable: no AI | | | |

## 4. Recoverability in plain terms

- **Can people tell their work was saved?** On core pages, yes: saves confirm and failures show. On the 34 legacy kit screens the result is a plain paragraph at the bottom of the page (UXF-046). After a conflict in the room, no.
- **Can they recover without retyping?** After a conflict in the room, no: the tick is dropped. After session expiry, no: the app does not start.
- **Can they retry safely?** Yes for creates (idempotency keys). Not after a stale version in seven areas, where the retry fails the same way.
- **Can they carry on with other work?** After session expiry, no.
- **Are duplicates avoided?** Yes, except the invite retried after a restart.

## 5. Strengths to keep

UXS-061 one problem format with codes and plain sentences. UXS-062 optimistic concurrency wired end to end. UXS-063 double submits prevented twice. UXS-064 an honest "too late" message after the undo window. UXS-065 lazy loading inside the bundle budget. UXS-066 a shared state component that keeps loading, empty and error apart. UXS-084 stale writes refused, not overwritten. UXS-087 zero console errors and zero failed calls on 74 studio loads. UXS-095 all 13 room pages loaded for every granted guest with zero console errors. UXS-099 invite refusals that read as routine.

## 6. Oracle: static comparison only

Oracle was not exercised. TECH compared 20 behaviours between H2 and Oracle (`30_ENVIRONMENT_EQUIVALENCE_REGISTER.csv`, from `work/TECH/environment_equivalence.csv`). The schema is shared and H2 runs in Oracle mode, so SQL dialect is low risk. The real differences are:

| Risk | Effect on people | Finding |
|---|---|---|
| Four time sources, and database host time on Oracle | A newly approved access grant may not work for the length of the zone offset; ages and audit times can disagree | UXF-051 |
| Text limits counted in characters, columns in bytes | Names and notes with accented or non-Latin characters near a limit pass on H2 and fail on Oracle as "Try again" | UXF-053 |
| Signing keys empty on every profile | Every restart signs everyone out; with UXF-016 they then stick on the skeleton | UXF-054 |
| No automated test on Oracle | None of the above is caught before release | UXF-053 |

Each row in the register names a read-only check that would settle it.

## 7. Recommendations (from the backlog)

| Backlog | What | Findings |
|---|---|---|
| UXR-007 | An expired session never strands a person on the loading screen; correct wording; stable keys; quiet boot | UXF-016, UXF-094, UXF-054, UXF-108 |
| UXR-006 | Guests get a clear way back into the room, not a staff sign-in | UXF-029, UXF-103 and others |
| UXR-018 | One inline error and conflict pattern: failures stay on screen, conflicts reload and say so | UXF-049, UXF-048, UXF-050, UXF-092 |
| UXR-020 | Bulk accept sends when the Undo toast closes, and warns before the tab closes | UXF-037 |
| UXR-021 | One time policy | UXF-051, UXF-060, UXF-091 |
| UXR-046 | Measure on a production build and test on Oracle before release (engineering backlog) | UXF-102, UXF-053 |

For UXR-046 we suggest a lab pass on a production build with a fixed device and network profile, recording LCP, INP and CLS at the 75th percentile across repeated runs, then field measurement once real users exist. Lab figures alone do not show field compliance.

## 8. Open decisions

- Q-TECH-002: is the Oracle environment what real prospects will use this release? If yes, UXF-053 and UXF-054 are current-release work.
- Q-TECH-003: when a session ends, should staff go straight to sign-in and guests to link help, with the address kept, or first to a page that explains what happened? Needed to fix UXF-016 in a way that suits prospects.
- Q-TECH-001: in a demo with a pinned business date, should access grants and record ages also follow the business date?
