# 00 Executive summary

Deal Studio (internal studio) and Deal Room (prospect room). Baseline master at commit 6c2a495, assessed 10-Dec-2026. Assessment only: no application file was changed.

## In one paragraph

We have built a well-governed formal bid product and a well-written prospect room, but the quick room that the 7-Dec brief puts first does not yet work end to end. A room a Sales lead builds and gets approved never becomes a room a prospect can open (UXF-001, the one blocker, confirmed at runtime). Following the next obvious link puts a new guest into another client's seeded room (UXF-010). Most serious problems share one cause: rooms, opportunities, proposals, sandbox state, answers and product lines each live in two places that are never joined (theme TH-01). One data decision unblocks most of them. We are not ready for real prospects. The formal bid track is close to ready for internal use.

## What the product is

- Two web apps on one service and one database. The studio serves 23 internal and partner personas across 10 consoles. The room serves four prospect roles: business evaluator, sponsor, IT and security evaluator, and procurement.
- 93 screens inventoried: 74 studio, 19 room. Two room pages are documented but not built. One studio page exists but is not routed (`03_SCREEN_INVENTORY.csv`).
- 240 service endpoints. Almost every write checks the screen policy, and 90 take a version check (01).
- No AI runs in the product today. What is automated is deterministic. MSOCK and the Spatial Graph are not connected (16, 33).

## Actual maturity

| Area | Maturity | Basis |
|---|---|---|
| Formal bid track (set-up, RFP import, workbench, sign-off, lock) | The most complete part. Main path driven on H2 | Runtime and static |
| Prospect room shell | Strong. All 13 built pages loaded for every granted guest, 120 of 120 loads, zero console errors | Runtime |
| Quick room track (intake, approve, invite, sandbox, proposal) | Mostly stand-in. Does not close | Runtime and static |
| Engagement and leadership figures | Fixtures in code | Static |
| Screens by static label | 53 in code, 21 partial, 16 on mock or simulated data, 2 not built, 1 placeholder | `03_SCREEN_INVENTORY.csv` |
| Screen scores | Mean 59.5 at 64.1 percent coverage (studio 58.3, room 64.7). 9 good, 71 needs work, 3 poor, 7 blocked, 3 not assessed | `11_SCREEN_WISE_UX_ASSESSMENT.csv` |

The register holds **110 findings: 1 blocker, 16 high, 49 medium, 42 low, 2 future**, and **102 strengths** (`work/RECON/summary.json`). By environment, 33 were observed on H2, 73 rest on static analysis and 4 depend on the environment. 34 carry a runtime verdict, one of them partial.

## Major strengths

- **Access is decided in one place.** One generated policy drives menus, routes and server checks for 29 personas (UXS-001, UXS-022).
- **The room shares only what we have signed off.** An allowlist publisher holds back other clients' names and never sends our fit, costs or notes (UXS-013, UXS-025).
- **People stay in charge of consequential decisions.** Four eyes, approval lost on change, bulk accept only under a stated policy, and an insert-only audit (UXS-073, UXS-075). Bid sign-off is a model decision screen (UXS-080).
- **The prospect room reads well.** A role-aware home, second-person copy and a plain reason on every read-only control (UXS-018, UXS-027, UXS-097).
- **The foundation is sound.** Symphony tokens, a skip link and focus handling in the shell, and version checks on writes (UXS-044, UXS-051, UXS-062).

Full list and reuse map: 25.

## Major risks

| Risk | Findings | Basis |
|---|---|---|
| A new room never reaches a prospect | UXF-001 (blocker) | Confirmed on H2 |
| A new guest can be invited into another client's room | UXF-010 (high) | Confirmed on H2 |
| The proposal a sponsor accepts keeps changing after acceptance; accept is one click | UXF-009 (high), UXF-033 | Confirmed on H2 |
| The room says the sandbox is ready, whatever happened | UXF-002 (high) | Observed on H2 |
| Checks show as passed when they never ran; readiness says "Ready to publish" at 3 of 6 | UXF-003 (high), UXF-061 | Static; runtime |
| An expired sign-in strands people on the loading screen | UXF-016 (high) | Confirmed on H2 |
| Studio people cannot find screens they are granted, and nothing shows what is waiting | UXF-006, UXF-007, UXF-013 (high) | Confirmed on H2 (006, 007); static (013) |
| 34 studio screens label fields with placeholder text only | UXF-015 (high), theme TH-02 | Static; confirmed on 18 screens at runtime |

## Business alignment issues

- **Build depth is the inverse of the brief.** The brief starts with the quick room; the design team's own trace recommended building it first. The build went deepest on the formal bid track (09). We treat this as a product decision, not a defect (24, D-02).
- **Lead, bid and room are three unlinked records**, so a deal does not flow from P0 to the bid (UXF-004).
- **P2 and P3 rules match the corporate deck exactly** (UXS-011), but only the Sales lead can create or move a lead (UXF-023), and "Advance to P5" at P4 skips the closing details (UXF-024).
- **Discount authority is set in three places and only the hard-coded one is used** (UXF-014).

## Highest-impact recommendations

From `20_UX_REMEDIATION_BACKLOG.csv` (49 items: 8 P1, 20 P2, 18 P3, 3 P4).

| Priority | Item | What it fixes |
|---|---|---|
| P1 | UXR-001 Approving a room creates the prospect room from a neutral template, and invites go to that room | UXF-001, UXF-010 |
| P1 | UXR-002 The room proposal is the deal desk version, frozen on acceptance, with a confirmed decision | UXF-009, UXF-033, UXF-072 |
| P1 | UXR-003 Sandbox status, launch and downloads come from the real request | UXF-002, UXF-011, UXF-026 |
| P1 | UXR-004 Pre-publish checks run for real | UXF-003 |
| P1 | UXR-005, UXR-006, UXR-007 Guest sign-in in every build, a guest profile for the shell, and session recovery | UXF-012, UXF-016, UXF-066 and others |
| P1 | UXR-008 Engagement figures labelled as samples; guests told what we record | UXF-017, UXF-032 |
| P2 | UXR-009, UXR-010, UXR-011 The rest of TH-01: one record context, one opportunity parent, readiness on the canonical store | UXF-004, UXF-005, UXF-008, UXF-018 |
| P2 | UXR-013, UXR-014 Every persona reaches their screens; Home shows what is waiting | UXF-006, UXF-007, UXF-013 |
| P2 | UXR-017 Move the legacy page-kit screens onto shared components (TH-02, one programme) | UXF-015, UXF-043, UXF-044, UXF-046, UXF-047, UXF-042 |
| P2 | UXR-018 One inline error and conflict pattern | UXF-049, UXF-048 |

None of these needs a new module. Most reuse what exists: the publisher, the bid picker, the sign-off screen, the shared form field and state components (25).

## Release readiness

| Dimension | Verdict |
|---|---|
| Functional maturity | Ready with conditions for the formal bid track. Not ready for the quick room |
| Internal user experience | Needs work; ready with conditions inside the bid workbench |
| External prospect experience | Not ready for a real prospect; strong as a shell on the seeded room |
| Persona readiness | Not ready for Sales lead, Commercial, BU head and Marketing; conditional for most others |
| Critical journey readiness | Not ready: 1 of 10 does not close, 4 cannot yet be trusted |
| Accessibility | Not ready; no conformance claim. Foundation good, legacy-kit screens fail |
| Performance | Not assessable: dev-server timings only |
| Trust and governance | Not ready. Governance core strong; figures and checks overstate |
| Enterprise adoption | Not ready: no Oracle verification, staff sign-on a stub, no notifications, no user testing |

Gates and evidence: 22.

## Limitations

- **Runtime was an isolated in-memory H2 copy with synthetic data**, on development builds. Load times (cold medians about 4.6 s in both apps) are dev-server measures, never production figures.
- **Oracle was not exercised.** Only a static comparison of 20 behaviours exists (30).
- **No real users.** Every persona and journey judgement is heuristic. Plan 23 sets out how to test with people.
- **Not tested:** screen reader, 200 percent zoom, tablet widths, forms behind add and edit buttons, production builds, real invitations, AI calls, three of the brief's 36 journeys, and the system persona.
- The readiness check (DS-KNW-11) was built on 10-Dec by the coordinator's own session. Its findings (UXF-018, UXF-061, UXF-062) are reported like any other.

## Decisions needing product-owner approval

From 24. The first two decide most of the rest.

1. **D-01 One record per business object (TH-01).** Approval creates the prospect room; one opportunity is the parent of bid and rooms; one product-line and answer master. Unblocks the eight TH-01 findings and more.
2. **D-02 Which track is this release.** Quick room for real prospects, or formal bid with the room kept as a labelled demo.
3. **D-03 Is acceptance binding.** We recommend deal-desk versions only, frozen on acceptance.
4. **D-05 Discount authority** owner and the route above the BU limit.
5. **D-06 Guest tracking notice and engagement shape.**
6. **D-12 and D-13 Guest sign-in and session landing, and whether Oracle is the release environment.**
