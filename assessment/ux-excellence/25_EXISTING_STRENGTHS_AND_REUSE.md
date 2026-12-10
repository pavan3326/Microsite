# 25 Existing strengths and reuse

Deal Studio (internal studio) and Deal Room (prospect room). Baseline master at 6c2a495, assessed 10-Dec-2026. Assessment only: no application file was changed.

## Summary

- The register holds **102 strengths** (UXS-001 to UXS-102, `work/RECON/strengths.json`, count from `work/RECON/summary.json`). 79 came from the nine static workstreams and 23 from the three runtime workstreams.
- The challenge sampled strengths against the code and found **no inflated claim** (`work/CHAL/challenge.md`, part 6).
- **What to protect above all:** one generated screen policy enforced on the server, the room publisher that shares only signed-off text, human-in-charge approval rules, version checks on every write, and the prospect room's role-aware home and plain second-person copy.
- **Most remediation can be built from what exists.** The bid picker, the room publisher, the bid sign-off decision screen, the reason-confirm dialog, the readiness fix-link pattern, the shared form field and the shared state component are each the right base for one or more backlog items (table in part 3).
- **Six strengths carry a caveat.** Each is a sound pattern with a confirmed defect next to it. Keep the pattern and fix the defect; do not read the strength as a pass (part 2).

How to read this. "Runtime" means seen on the isolated in-memory H2 copy with synthetic data. Everything else is static analysis of code, configuration and documents. A strength is a reason to keep something, not a claim that it is defect-free.

## 1. Strengths by group

Every UXS id appears once, in the group where it matters most. The source workstream is in brackets. Full evidence paths are in `work/RECON/strengths.json`.

### A. Access and policy enforced in one place

| Id | Strength | Basis |
|---|---|---|
| UXS-001 | One generated screen policy, identical across scope, both apps and the database (DISC) | Static |
| UXS-002 | The server enforces screen policy and versions on almost every endpoint (DISC) | Static |
| UXS-022 | One policy drives menu, Home, routes and server checks for 29 personas; access fixes become one-line scope changes (PER) | Static |
| UXS-026 | Guest and staff APIs are separate, and every guest call is checked for session, own room, screen policy and read-only mode (ROOM) | Static |
| UXS-032 | Role filtering happens on the server: IT sees only technical requirements; the next step goes only to roles that may open the plan (ROOM) | Static |
| UXS-070 | Refusals do not disclose what a person may not see: another room or meeting answers "not found" (TECH) | Static |
| UXS-098 | One not-available page for unknown, unbuilt and not-granted room addresses, so a guest cannot probe what exists (RUN-ROOM) | Runtime |

**Preserve:** the single policy and the server-side checks. Several serious findings (UXF-006, UXF-007) are fixed by changing policy data, not code, because of this design.

### B. Prospect-safe publishing

| Id | Strength | Basis |
|---|---|---|
| UXS-013 | The room publisher shares only signed-off lines, never our internals (BIZ) | Static |
| UXS-025 | Published requirement content is built from an allowlist: other-client names held back; our fit, cost, owners, sources and flags never leave (ROOM) | Static |
| UXS-072 | Publishing shares only signed lines, in the bank's codes, with versions frozen (AI) | Static |
| UXS-027 | A guest-copy layer rewrites every screen and role in the second person, and a test fails if a screen has no guest wording (ROOM) | Static |

**Preserve:** the allowlist publisher. It is the governance core of the room and the model for the room pages that still bypass it (UXF-031, UXR-012).

### C. Human-in-charge decisions

| Id | Strength | Basis |
|---|---|---|
| UXS-004 | Bid line lifecycle with four eyes and a locked submission, enforced in the database update with the version read (DISC) | Static |
| UXS-014 | Bid decision recommended by the Sales lead and confirmed by the BU head; a changed recommendation clears the confirmation (BIZ) | Static |
| UXS-036 | Four eyes is explained, not just enforced: the person is told who signs instead (INT) | Static |
| UXS-073 | Costed, dated and partner lines always stay with a person; approval is lost on change; bulk accept only under policy (AI) | Static |
| UXS-080 | Bid sign-off is a model decision screen: six named checks, "What happens when you sign off", a confirmation tick, then a locked state with who and when (RUN-CONFIRM) | Runtime |
| UXS-047 | Destructive admin actions ask for a reason in a shared dialog and handle stale versions (DSY) | Static |

**Preserve:** the bid sign-off screen and the reason-confirm dialog. They are the pattern the room's binding acts lack today (UXF-033) and the base for one approval pattern (UXF-036).

### D. The formal bid track

| Id | Strength | Basis |
|---|---|---|
| UXS-011 | Win probability follows the company's own P3 rule exactly (BIZ) | Static |
| UXS-012 | Closing a deal asks for close date, revenue, analysis and lost reason (BIZ) | Static |
| UXS-019 | The workbench opens on what needs the person: Needs you for workers, Held by for readers (PER) | Static |
| UXS-021 | Bid set-up wizard shows each gap under Next and keeps the bank deadline in the bank's time zone (PER) | Static |
| UXS-023 | Dead ends replaced by a bid picker (PER) | Static |
| UXS-035 | Bulk accept is bounded by a stated policy and reports what it held back (INT) | Static |
| UXS-037 | Bid screens keep the bid in the address and never guess (INT) | Static |
| UXS-038 | Bid set-up from the tracker template flows straight into RFP import (INT) | Static |
| UXS-043 | New room flows into Check and send on that room, the one pursuit page that carries the record id (INT) | Static |
| UXS-064 | Bulk accept has an undo window, with "too late to undo" said plainly (TECH) | Static, see caveat |
| UXS-071 | The matcher is deterministic, states its basis and leaves gaps blank (AI) | Static |
| UXS-074 | The minutes reader is a rules stand-in behind an interface, tied to source lines and labelled honestly (AI) | Static |
| UXS-077 | RFP import reconciles counts and makes the bid manager confirm any difference (AI) | Static |
| UXS-078 | The submission check is a pure function with blockers grouped by holder (AI) | Static |
| UXS-082 | RFP import guesses columns and reconciles counts per section: 3 synthetic lines created in under 1 s and 4 clicks (RUN-CONFIRM) | Runtime, dev server |
| UXS-083 | Bulk accept explains the policy and lists every line before acting (RUN-CONFIRM) | Runtime |

**Preserve:** the workbench lanes, bulk accept policy, import stepper and submission check. This chain is the strongest part of the product and the right seam for any future AI drafter (16, 33).

### E. Readiness worked out, with a fix link per gap

| Id | Strength | Basis |
|---|---|---|
| UXS-006 | Readiness check is computed, with a fix link per gap (DISC) | Static, see caveat |
| UXS-020 | Readiness checks are derived from data and each gap links to its fix, on the right line, only for people who may fix it (PER) | Static |
| UXS-039 | Readiness gaps link to the screen that fixes them, or name who does (INT) | Static |
| UXS-076 | Publish is refused with the missing areas named (AI) | Static |
| UXS-086 | Readiness hides Publish until every check passes, and fix links carry the line (RUN-CONFIRM) | Runtime |

**Preserve:** the pattern of derived status plus a fix link. It is the model for cross-role hand-offs. The data it reads and its status wording need fixing (UXF-018, UXF-061, UXF-062, UXR-011).

### F. The prospect room experience

| Id | Strength | Basis |
|---|---|---|
| UXS-003 | The room never offers a page that is not built: one list drives menu, home cards and tabs (DISC) | Static, see caveat |
| UXS-015 | Room rights match each prospect role (BIZ) | Static |
| UXS-018 | The room home is a role-aware hub listing every page a guest may open, in order of value (PER) | Static |
| UXS-028 | The invitation page refuses bad links in one plain sentence that names the inviter and strips the token from the address bar (ROOM) | Static |
| UXS-030 | Every room page has a loading skeleton, an error state with retry and meaningful empty states (ROOM) | Static |
| UXS-031 | Overdue is honest about us and polite to the client (ROOM) | Static |
| UXS-033 | Questions say the whole team sees them, and asks are safe to retry (ROOM) | Static |
| UXS-034 | Responsive groundwork: breakpoints, reduced motion and a phone bottom bar (ROOM) | Static |
| UXS-081 | Invite flow previews the email and shows the personal link once (RUN-CONFIRM) | Runtime |
| UXS-095 | All 13 built room pages load for every granted guest, both themes and widths, with zero console errors: 120 of 120 loads (RUN-ROOM) | Runtime |
| UXS-096 | No horizontal overflow at 390 px on any room page (RUN-ROOM) | Runtime |
| UXS-097 | Read-only guests get disabled controls with a plain reason naming who decides (RUN-ROOM) | Runtime |
| UXS-099 | Invite refusals read as routine and name the inviter (RUN-ROOM) | Runtime |
| UXS-102 | Prospect-facing language is warm and plain; no internal scores or notes seen (RUN-ROOM) | Runtime |

**Preserve:** the room home hub, the guest-copy layer and the tone. The room home is also the best model in the product for a studio Home that shows what matters (UXF-013, UXR-014).

### G. Concurrency, errors and empty states

| Id | Strength | Basis |
|---|---|---|
| UXS-029 | Versions and ETags on every room write, with "A colleague changed this. We have loaded the latest" (ROOM) | Static, see caveat |
| UXS-040 | Version clashes reload and say so in the bid screens (INT) | Static |
| UXS-061 | One problem format with codes and plain sentences, and no internals in replies (TECH) | Static |
| UXS-062 | Optimistic concurrency wired end to end, with stale-version API tests (TECH) | Static |
| UXS-063 | Double submits prevented twice: busy guards and one idempotency key per user action (TECH) | Static |
| UXS-066 | A shared state component keeps loading, empty and error visibly different (TECH) | Static |
| UXS-084 | Stale writes are refused, not overwritten: 412 with a plain message (RUN-CONFIRM) | Runtime |
| UXS-094 | Empty states explain what will fill them (RUN-VISUAL) | Runtime |

**Preserve:** If-Match, the problem format and idempotency keys. The detection is right. The presentation needs one inline pattern (UXF-049, UXR-018).

### H. Honest limits

| Id | Strength | Basis |
|---|---|---|
| UXS-005 | Single sign-on and demo sign-in fail honestly, with no silent fallback (DISC) | Static |
| UXS-008 | Sandbox operations says plainly that no cloud is provisioned (DISC) | Static |
| UXS-016 | Studio demo limits are stated plainly on review and sign-in (BIZ) | Static |
| UXS-024 | Honest notes where the chain is not wired (PER) | Static |
| UXS-079 | "A prompt for a conversation, not a forecast" on leadership signals (AI) | Static |
| UXS-085 | Quick room screens say they are a demo (RUN-CONFIRM) | Runtime |

**Preserve:** this wording habit. It is why the challenge softened the wording of UXF-001 while keeping its severity. Extend it to the room proposal, the room sandbox and the engagement figures (UXR-008, UXR-022).

### I. Design system foundation

| Id | Strength | Basis |
|---|---|---|
| UXS-044 | Symphony token layer is faithful, and every departure is justified by measured contrast (DSY) | Static |
| UXS-045 | Every routed page uses the shared page header (DSY) | Static |
| UXS-046 | Loading and empty states go through the shared skeleton and state components (DSY) | Static |
| UXS-048 | Icons are Lucide throughout (DSY) | Static |
| UXS-049 | Dark theme derived from Symphony ramps and honest about being beta (DSY) | Static |
| UXS-050 | Application stylesheets almost never use hex colours (DSY) | Static |
| UXS-093 | Explicit Dark theme: 18 of 20 studio screens with no contrast failure (RUN-VISUAL) | Runtime |
| UXS-100 | Dark theme renders every room page cleanly; light stays the default (RUN-ROOM) | Runtime |

**Preserve:** the token layer and the shared header, state and skeleton. The debt is in the legacy page kits (TH-02), not in the foundation.

### J. Accessibility foundation

| Id | Strength | Basis |
|---|---|---|
| UXS-051 | Shell gives a skip link, one main landmark, heading focus and a route announcement (A11Y) | Static |
| UXS-052 | Dialogs, panels and drawers trap and restore focus (A11Y) | Static |
| UXS-053 | Icon buttons cannot ship without a name and meet target sizes (A11Y) | Static |
| UXS-054 | Light theme token pairs pass AA, with ratios recorded in the tokens (A11Y) | Static |
| UXS-055 | Reduced motion handled at token level (A11Y) | Static |
| UXS-056 | Core pages have complete text keys and a clean heading outline (A11Y) | Static |
| UXS-057 | Single-key shortcuts can be turned off and never fire in text fields (A11Y) | Static |
| UXS-058 | Room fit summary never relies on colour; section tabs use the right pattern (A11Y) | Static |
| UXS-059 | No click-only custom controls in feature code (A11Y) | Static |
| UXS-060 | Sign-in forms use the shared field and autocomplete tokens (A11Y) | Static |
| UXS-088 | Every studio screen has one visible page heading that names the task (RUN-VISUAL) | Runtime |
| UXS-089 | Skip link is the first Tab stop on all 8 keyboard-walked studio screens (RUN-VISUAL) | Runtime |
| UXS-090 | Focus visible on 196 of 200 studio Tab stops, in layout order (RUN-VISUAL) | Runtime |
| UXS-091 | Side panels, the user menu and the phone More sheet trap focus and return it on Escape (RUN-VISUAL) | Runtime |
| UXS-092 | 70 of 73 studio screens reflow at 390 px with a bottom bar (RUN-VISUAL) | Runtime |
| UXS-101 | Visible focus on all 335 room Tab stops walked (RUN-ROOM) | Runtime |

**Preserve:** the shell and the shared field. A11Y's serious findings sit in the screens that bypass them (UXF-015, UXF-044, UXF-046).

### K. Admin patterns

| Id | Strength | Basis |
|---|---|---|
| UXS-041 | People and access keeps the four-eyes pair on one page (INT) | Static |
| UXS-042 | Lists explain impact before change: "used by" counts, retired values kept readable (INT) | Static |

### L. Engineering and audit base

| Id | Strength | Basis |
|---|---|---|
| UXS-007 | The audit trail screen reads the real insert-only audit table (DISC) | Static |
| UXS-009 | Website brand read is guarded against private addresses and redirects (DISC) | Static |
| UXS-010 | Business date is configurable, not the machine clock (DISC) | Static |
| UXS-017 | Design notes trace the build to the brief and record drift (BIZ) | Static |
| UXS-065 | Every screen loads on demand; an existing build sits inside the bundle budget (indicative only) (TECH) | Static |
| UXS-067 | H2 is set up to behave like Oracle where it matters (TECH) | Static |
| UXS-068 | The audit trail is insert-only on both databases (TECH) | Static |
| UXS-069 | Stand-in versus live parity and refactor replays exist (TECH) | Static |
| UXS-075 | Insert-only audit of every change and every refusal, with actor kind (AI) | Static |
| UXS-087 | 0 console errors and 0 failed calls on 74 studio loads (RUN-VISUAL) | Runtime |

## 2. Strengths with a confirmed defect beside them

These are kept as strengths because the pattern is right. The defect is real and is in the register.

| Strength | What is right | Confirmed defect beside it | Backlog |
|---|---|---|---|
| UXS-006, UXS-020, UXS-086 readiness | Status is derived and each gap links to its fix | Status reads "Ready to publish" at 3, 4 or 5 of 6 (UXF-061, runtime); a typed file name clears a gap (UXF-062, runtime); checks read the wrong store (UXF-018) | UXR-011 |
| UXS-064 bulk accept undo | Approvals held during the window; in-app leave sends them | Undo can still show after the send; closing the tab drops the accept (UXF-037, confirmed) | UXR-020 |
| UXS-029, UXS-084 concurrency | Stale writes are refused with a plain message | The person's own change is dropped and the notice vanishes in about 6 s (UXF-049, confirmed) | UXR-018 |
| UXS-085, UXS-016 honest demo wording | The quick room says approval makes a reserved demo link | The journey still does not close (UXF-001, blocker, confirmed) | UXR-001 |
| UXS-003 nothing unbuilt offered | One list drives menu, cards and tabs | Help lists a "Go to Proposal" shortcut to guests who cannot open it (UXF-104, runtime) | UXR-006 |
| UXS-028, UXS-099 invite refusals | Plain, routine, names the inviter | No button or contact detail to act on (UXF-103, runtime) | UXR-006 |

## 3. Shared capabilities that support remediation

Each row is an existing capability we recommend reusing rather than replacing. Recommendations, not requirements.

| Existing capability | Strengths | Reuse for | Findings | Backlog |
|---|---|---|---|---|
| Room publisher allowlist and frozen snapshot | UXS-013, UXS-025, UXS-072 | Create the prospect room on approval from a neutral template; move capability map, hosting, documents, proposal and sandbox under publish | UXF-001, UXF-010, UXF-031 | UXR-001, UXR-012 |
| Bid picker and "bid in the address" | UXS-023, UXS-037, UXS-043 | One record context and picker for room, deal and bid screens | UXF-008, UXF-005 | UXR-009 |
| Bid sign-off decision screen | UXS-080 | Confirmation for proposal accept and NDA; one approval pattern | UXF-033, UXF-036 | UXR-002, UXR-019 |
| Reason-confirm dialog with stale-version reload | UXS-047 | Return and reject actions across the nine approval points | UXF-036 | UXR-019 |
| Readiness derived status and fix links | UXS-006, UXS-020, UXS-039 | Correct the store and status wording; extend the hand-off pattern | UXF-018, UXF-061 | UXR-011 |
| Shared form field and autocomplete tokens | UXS-060, UXS-053 | Replace placeholder-only labels on the 34 legacy-kit screens | UXF-015, UXF-044 | UXR-017 |
| Shared state component and toast service | UXS-046, UXS-066 | One inline error and conflict pattern; announce results | UXF-049, UXF-046, UXF-048 | UXR-018, UXR-017 |
| Problem format, If-Match, idempotency keys | UXS-061, UXS-062, UXS-063 | Keep as is; change only the presentation of 412 and 422 | UXF-049, UXF-050 | UXR-018 |
| Generated screen policy | UXS-001, UXS-022 | BU head leadership entry and Read-grant reachability as policy data | UXF-006, UXF-007 | UXR-013 |
| Room home hub and workbench Needs you lane | UXS-018, UXS-019 | A "Waiting for you" block on studio Home | UXF-013 | UXR-014 |
| Invite page wording | UXS-028, UXS-099 | Guest session-end and refusal pages with one clear action | UXF-029, UXF-103, UXF-016 | UXR-006, UXR-007 |
| Guest-copy layer and its test | UXS-027 | A guest profile for the shared shell: no staff tools, no internal ids | UXF-066, UXF-073, UXF-107 | UXR-006 |
| Honest notes | UXS-008, UXS-024, UXS-079, UXS-085 | Label engagement figures, room estimates and unconnected integrations | UXF-017, UXF-055, UXF-110 | UXR-008, UXR-022, UXR-049 |
| Insert-only audit and room telemetry | UXS-007, UXS-068, UXS-075 | Real engagement events and a deal-level decision trail | UXF-017, UXF-093 | UXR-008, UXR-042 |
| Configurable business date | UXS-010 | One time policy for stamps, ages and grants | UXF-051, UXF-060 | UXR-021 |
| Lists "used by" pattern | UXS-042 | Configuration-driven screens that say what a change affects | UXF-041, UXF-021 | UXR-016 |
| Symphony tokens and dark ramps | UXS-044, UXS-049, UXS-054 | Border token swap, brand layer with a contrast guard, dark remaps | UXF-044, UXF-045, UXF-096 | UXR-017, UXR-028, UXR-038 |
| Parity tests and refactor replays | UXS-069 | Make them release gates; add screen-level tests | UXF-052 | UXR-043 |

## 4. What should not be changed

- The single generated policy and server enforcement (UXS-001, UXS-002).
- The allowlist publisher and the separate guest API (UXS-013, UXS-026).
- Four eyes, approval lost on change, and bulk accept only under policy (UXS-073).
- Version checks and idempotency keys on writes (UXS-062, UXS-063).
- The room home hub, guest copy and tone (UXS-018, UXS-027, UXS-102).
- The workbench lanes, import reconciliation and submission check (UXS-019, UXS-077, UXS-078).
- Light theme as the default until every screen passes AA in dark (UXS-049, UXS-100).
- Win probability kept separate from engagement signals (UXS-011, UXS-079).

## 5. Limits

- Most strengths (79 of 102) are static. The runtime ones were seen on synthetic data on a development server.
- No strength rests on a real-user test. None has been tested on Oracle.
- The challenge sampled strengths; it did not re-check all 102.
