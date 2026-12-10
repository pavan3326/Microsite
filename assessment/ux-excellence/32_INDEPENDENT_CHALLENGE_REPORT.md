# 32 Independent challenge report

Deal Studio (internal studio) and Deal Room (prospect room). Baseline master at 6c2a495, assessed 10-Dec-2026.

Id note. This report is about how draft findings became the final register, so draft ids (F-...) appear where the challenge's own record needs them. Each one sits next to the final UXF id it maps to in `work/RECON/id_map.json`. Everywhere else in the pack, only final ids are used.

## Summary

- A separate challenge workstream (CHAL), which wrote none of the findings, re-read the static work of nine workstreams: **119 draft findings and 79 strengths**. It gave **55 verdicts** (all 2 blockers, all 30 highs and 23 others) and proposed **21 merges** folding 31 drafts into the ones they repeat (`work/CHAL/`).
- **No finding was refuted.** Of the 55 verdicts: 48 upheld, 5 downgraded or narrowed, 2 needing runtime. Both runtime questions were then confirmed on H2.
- **Runtime then tested the challenge.** RUN-CONFIRM drove nine checks on the isolated H2 copy with synthetic data: eight confirmed (one of them while refuting a challenge guess) and one partly confirmed. Runtime also refuted three sub-claims: one of the challenge's own guesses, part of a static finding, and one static responsive finding.
- **The coordinator added 9 merges after runtime and made 2 severity overrides**, each with a stated reason. The final register is 150 drafts (119 static, 31 runtime) less 40 absorbed by merges, which gives **110 findings** (`work/RECON/summary.json`).
- **The challenge named the two themes** the register now uses: TH-01 two stores per object and TH-02 legacy page kits bypassing shared components.
- **Residual issues remain and are listed in part 7.** The most visible: some runtime confirmations from the visual and room sweeps were not written into the register's runtime field, and one finding (UXF-077) stays in the register although runtime refuted it.

## 1. How the challenge worked

| Item | Detail |
|---|---|
| Who | A separate workstream with no findings of its own |
| Input | Every findings.json, strengths.json and owned CSV from DISC, BIZ, PER, ROOM, INT, DSY, A11Y, TECH and AI |
| Method | Opened the cited files, read the code and ran small read-only scripts. Nothing was built or run |
| Scope of verdicts | All blockers and highs, plus a sample of 23 others |
| Outputs | `work/CHAL/challenge.md`, `verdicts.json` (55), `merges.json` (21) |
| Questions asked | Is the evidence conclusive? Is the severity right? Is it a duplicate? Is the remediation a fix or a feature? Are ids consistent? What did nobody cover? |

The challenge ran before runtime. It said so, and it gave runtime an ordered list of what to check (part 4).

## 2. Verdicts

### Blockers and highs (32 drafts)

| Result | Count |
|---|---|
| Upheld (some with a wording or confidence correction) | 27 |
| Downgraded | 4 |
| Needs runtime | 1 |
| Refuted | 0 |

### Sample of others (23 drafts)

21 upheld, 1 narrowed, 1 needs runtime. Spot checks that held up exactly include: error toasts close after 6,000 ms; a divider border at about 1.26:1; brand tokens set and never read; a conflict event with no subscriber; an empty handover checklist can be baselined; Advance at P4 skips closure; validity never checked on accept; the "(assisted)" tag shown to guests.

### Verdicts that were not a plain uphold

| Draft | Final | Challenge verdict | Reason (short) | Where it ended |
|---|---|---|---|---|
| F-ROOM-002 | UXF-010 | Downgraded High to Medium (latent) | No prospect saw another client's content, because only the demo room exists for guests | Returned to UX-HIGH by the coordinator after runtime reached the exposure (part 5) |
| F-BIZ-010 | UXF-009 | Downgraded, narrowed | The claim that the IT evaluator must not see prices is refuted: the policy grants Read "once shared". The rest merged into F-ROOM-001 | UX-HIGH, as part of UXF-009 |
| F-INT-008 | UXF-038 | Downgraded High to Medium | The expert route works by hand, with no data loss or trust risk | UX-MEDIUM; remediation marked Valuable enhancement |
| F-INT-011 | UXF-041 | Downgraded High to Medium | Screens still complete their task; the impact is data quality | UX-MEDIUM; runtime later saw one product line carry three names |
| F-ROOM-010 | UXF-033 | Narrowed (Medium) | One-click accept confirmed. The claim that the NDA does not capture the guest is partly refuted: the audit event records guest id and name | UX-MEDIUM; confirmed on H2 |
| F-TECH-001 | UXF-016 | Needs runtime | Code path real; the stuck skeleton needed reproducing | Confirmed on H2 |
| F-INT-007 | UXF-037 | Needs runtime | Undo timing is a runtime question | Confirmed on H2 |

### Corrections attached to upheld verdicts

- **UXF-001** (blocker). The studio does not show a misleading live link: it shows a demo notice and labels the link "Published demo private link". The UI is honest. The journey still does not close, so the blocker stands. Confidence raised to High.
- **UXF-009.** The class should be Business requirement gap, not Security or privacy concern. (Not applied in the register; see part 7.)
- **UXF-003.** Kept at High because the screen presents checks that never ran as passed, and the scope item is Wave 1.
- **UXF-008.** "Approve the wrong room" is a plausible risk, not a proven defect, because the page shows a named room selector.
- **UXF-006.** Possibly worse than written: a typed address might land on no-access. Runtime refuted this guess (part 4).
- **UXF-007.** The count of 60 of 74 unreachable Read grants comes from a hand-resolved link search. Treat it as approximate. Runtime sampled 10 grants and found 1 reachable.

## 3. Merges

### Challenge merges (21, folding 31 drafts)

The largest:

| Kept as | Absorbed | One root cause |
|---|---|---|
| UXF-001 | F-PER-006, F-AI-001, F-BIZ-001 | The studio room never becomes a guest room |
| UXF-009 | F-AI-002, F-BIZ-010, F-DISC-004 | The room proposal is a live calculation, not a frozen desk version |
| UXF-002 | F-AI-003, F-BIZ-011 | The room sandbox view is hard-coded as ready |
| UXF-005 | F-AI-005, F-PER-007 | Pricing, sandbox request and assisted mode tied to the demo room |
| UXF-003 | F-DISC-012, F-AI-008 | Self-attested guard list |
| UXF-018 | F-AI-004, F-PER-009 | Readiness reads duplicate tables and gates nothing |
| UXF-017 | F-DISC-005, F-BIZ-013 | Engagement scores and triggers are fixtures |
| UXF-008 | F-INT-003, F-DISC-013 | No shared record context |
| UXF-049 | F-A11Y-004 | Error toasts close after 6 s |

The other twelve each fold one draft: UXF-004 (F-DISC-007), UXF-013 (F-PER-003), UXF-007 (F-INT-013), UXF-014 (F-DISC-010), UXF-035 (F-PER-011), UXF-043 (F-DISC-011), UXF-046 (F-DSY-004), UXF-045 (F-ROOM-008), UXF-020 (F-BIZ-014), UXF-083 (F-TECH-011), UXF-028 (F-BIZ-003), UXF-057 (F-BIZ-004). Full reasons are in `work/CHAL/merges.json`.

### Coordinator merges after runtime (9)

A runtime finding that reproduced a static one became its runtime corroboration (`tools/reconcile.py`).

| Kept as | Absorbed | Reason |
|---|---|---|
| UXF-010 | F-RUNC-001 | From a just-published room, Manage access opens another client's seeded room, and an invite there shows it to the new guest |
| UXF-009 | F-RUNC-002 | Year 1 total moved from 578,600 to 610,600 after acceptance, still marked accepted (synthetic data) |
| UXF-049 | F-RUNC-007 | A 412 conflict drops the person's own change and reports it only in a toast |
| UXF-006 | F-RUN-VISUAL-009 | No Leadership entry on the BU head rail; typed addresses open the pages |
| UXF-002 | F-RUN-ROOM-002 | Proposal and sandbox show ready while the room plan says still to come |
| UXF-033 | F-RUNC-009 | Binding acts confirmed inconsistently; accept is one click |
| UXF-041 | F-RUNC-006 | One product line carries three names on three screens |
| UXF-099 | F-RUN-ROOM-006 | Same landmark defect in both apps (shared shell) |
| UXF-102 | F-RUN-ROOM-009 | Same dev-server load-time limitation in both apps |

### Arithmetic

| Step | Count |
|---|---|
| Static drafts | 119 |
| Runtime drafts (RUN-CONFIRM 10, RUN-VISUAL 11, RUN-ROOM 10) | 31 |
| Total drafts | 150 |
| Absorbed by challenge merges | 31 |
| Absorbed by coordinator merges | 9 |
| Refuted | 0 |
| Final findings | 110 |

The challenge expected 88 after its merges. That was before runtime added 31 drafts, 9 of which merged into existing findings.

## 4. Runtime confirmations and refutations

### RUN-CONFIRM (the challenge's list, in its order)

All on the isolated in-memory H2 copy with synthetic data (`work/RUN-CONFIRM/confirmations.csv`).

| Check | Final | Verdict | What runtime showed |
|---|---|---|---|
| 1 Quick room to guest | UXF-001, UXF-010 | Confirmed | Room created, submitted and approved to a labelled demo link. Manage access opened the seeded room of another client; the invite went there; the new room's address showed "not available" |
| 2 Expired saved sign-in | UXF-016 | Confirmed | Both apps stayed on the loading skeleton past 15 s; "Sign in again" led back to it |
| 3 BU head types a leadership address | UXF-006 | Confirmed, challenge guess refuted | No Leadership entry; typed addresses open the full pages, not a no-access page |
| 4 Bulk accept undo window | UXF-037 | Confirmed | Undo still showed 4.8 s after the accept was sent; closing the tab inside the window dropped the accept with no warning |
| 5 Read grant reachability | UXF-007 | Confirmed (sample) | 1 of 10 sampled Read grants reachable by clicking |
| 6 Readiness and fix links | UXF-018, UXF-061, UXF-062 | Partly | The fix link carried the line and cleared the check (5 of 6 to 6 of 6), which refutes part of the static claim. But status read "Ready to publish" at 3, 4 and 5 of 6, the "upload" is a typed file name, and three screens show three different product-line lists |
| 7 Proposal accept as sponsor | UXF-033, UXF-009, UXF-060 | Confirmed | One click accepts; accepted figures changed after an evaluator's tick; the stamp used the real clock |
| 8a Stale-version conflict | UXF-049 | Confirmed | 412 refused the stale write; the person's own tick was dropped; the toast was gone by about 6 s |
| 8b Validation error | UXF-049 | Confirmed | The server named the field; the UI showed only a vanishing toast, no field marked |

### Visual and room sweeps (RUN-VISUAL, RUN-ROOM)

These sweeps also confirmed static findings in their notes:

| Static finding | Final | Runtime verdict |
|---|---|---|
| Placeholder-only labels | UXF-015 | Confirmed, partly measured: 18 screens on first view; forms behind buttons not opened |
| Field border 1.25:1 | UXF-044 | Confirmed: 45 studio screens below 3:1 |
| System theme warning text | UXF-085 | Confirmed, narrowed to two knowledge screens |
| Small off-token text | UXF-081, UXF-089 | Confirmed |
| Guest session end, UK-only room, internal ids in Help, room home, procurement rail, colour-only dots, plural forms, brand hex fields | UXF-029, UXF-030, UXF-073, UXF-075, UXF-076, UXF-084, UXF-087, UXF-088 | Confirmed (RUN-ROOM) |
| Brand preview contrast | UXF-045 | Confirmed for the preview |
| Sandbox always ready | UXF-002 | Confirmed |
| Two room grids may overflow at 390 px | UXF-077 | **Refuted**: no overflow on any of 60 room phone loads |
| Guest sign-in in production, assisted banner | UXF-012, UXF-074 | Unable to verify (no production build; needs a staff assisted write) |

### Sub-claims refuted

| Claim | Refuted by | Effect |
|---|---|---|
| The IT evaluator must not see prices | Challenge (policy grants Read once shared) | Dropped from UXF-009 |
| The NDA does not capture the guest | Challenge (audit records guest id and name) | UXF-033 narrowed |
| A typed leadership address may land on no-access | Runtime check 3 | UXF-006 stands as written |
| Readiness fix links cannot change what the check counts | Runtime check 6 | UXF-018 lowered to Medium (part 5) |
| Room grids overflow at 390 px | RUN-ROOM | Not applied in the register (part 7) |

## 5. Severity overrides by the coordinator

Two, recorded in `tools/reconcile.py` (COORD_SEVERITY) with these reasons:

| Final | Draft | Challenge | Coordinator | Reason |
|---|---|---|---|---|
| UXF-010 Every new pursuit room inherits the demo room's proposal, terms, documents and sandbox logins | F-ROOM-002 (High) | Medium, latent | **UX-HIGH** | Runtime (F-RUNC-001) reached the exposure today: Manage access from a newly published room opens another client's seeded room, and an invite there shows it to the new guest. The latent downgrade no longer applies |
| UXF-018 The readiness check counts tables its own fix links cannot change | F-DISC-002 (High) | Not separately rated | **UX-MEDIUM** | Runtime: the Knowledge fix link opens the upload screen with the line chosen and the fix cleared the check (5 of 6 to 6 of 6). The registration mismatch between line lists still holds |

The challenge also asked that UXF-010 ship inside the UXF-001 fix, because fixing the room pipeline alone would expose another client's content to prospects. The backlog does this: both sit in UXR-001.

## 6. Over-reach dispositions

The challenge found nine remediations that go past the UX fix. The register applies its dispositions (`tools/reconcile.py`, OVERREACH).

| Draft | Final | Over-reach | Disposition in the register |
|---|---|---|---|
| F-AI-013 | UXF-059 | Running the intake RFP through import and matcher | Valuable enhancement. Current fix: a real upload and honest wording (UXR-034) |
| F-BIZ-007 | UXF-023 | New rights for marketing, partners and product heads at P0 and P1 | Valuable enhancement; needs a decision (24, D-16) |
| F-BIZ-013 | merged into UXF-017 | Engagement weights from a Wave 3 setting | Not applied separately, because the draft was merged. UXF-017 stays a current-release gap; its backlog item (UXR-008) is the labelling fix the challenge proposed |
| F-ROOM-014 | UXF-075 | Stage tracker and "why now" on room home | Valuable enhancement (UXR-035) |
| F-INT-008 | UXF-038 | Suggested expert and answer write-back | Valuable enhancement; prefill is the proportionate fix (UXR-029) |
| F-PER-010 | UXF-027 | Kit readiness as a seventh submission check | Valuable enhancement, unless the business confirms it (24, D-17) |
| F-AI-006 | UXF-055 | One estimate service across three cost models | Recorded as Partially satisfied; the current fix is to label room figures as indicative (UXR-022) |
| F-TECH-009 | UXF-053 | Automated Oracle suite before release | Not applicable as a UX finding; engineering backlog (UXR-046) |
| F-BIZ-006 | UXF-022 | Stage-based page unlocking | Split: the configurable ladder is a current-release gap; page unlocking is an enhancement (UXR-016) |

The challenge found no placeholder dressed up as a defect. The known placeholders (single sign-on, sandbox keys, demo clock, the 10-Dec sweep items) are logged with the method's questions answered.

## 7. Residual issues in the register

We report these plainly. None changes a severity above Medium, but a reviewer should know them.

| Issue | Detail | Suggested handling |
|---|---|---|
| Class not changed on UXF-009 | The challenge reclassed it as Business requirement gap; the register still says Security or privacy concern. The count of 5 security or privacy findings includes it | Reclass at the next reconciliation |
| UXF-077 retained after refutation | RUN-ROOM found no overflow on 60 phone loads (UXS-096). The finding stays as a static Low | Close or mark refuted at the next reconciliation |
| Runtime field incomplete | Reconciliation reads runtime verdicts only from RUN-CONFIRM. Confirmations in the RUN-VISUAL and RUN-ROOM notes (UXF-015, UXF-044, UXF-085, UXF-029, UXF-030 and others in part 4) show as static in the register. The runtime count of 34 is therefore a floor | Feed the sweep verdicts into reconciliation |
| UXF-007 count approximate | 60 of 74 is a static estimate; runtime sampled 10 | Walk all 74 grants |
| PER schema gap | The challenge found 7 of 13 PER drafts without code references or root cause. 4 final PER findings still lack one of the two | Fill before the backlog is estimated |
| Partial-confirm wording | UXF-018 carries runtime verdict "partly" | Keep; the remaining claim (line list mismatch) was observed directly |

## 8. Independence

- CHAL wrote no findings and did not see runtime results when it gave its verdicts.
- The readiness check (DS-KNW-11) was built on 10-Dec by the coordinator's own session. Its findings (UXF-018, UXF-061, UXF-062) were raised by the static and runtime workstreams and are reported like any other. Two of them are runtime observations of defects in that screen.
- The coordinator's two severity overrides moved one finding up and one down, each on runtime evidence.

## 9. Residual coverage gaps

From the challenge, updated after runtime (`31_ASSESSMENT_COVERAGE_MATRIX.csv`):

| Gap | Status after runtime |
|---|---|
| No rendered layout, 390 px, dark mode, keyboard or performance | Now measured on H2: all studio routes and all built room pages rendered at 1440 and 390 px, dark on a subset, keyboard on a sample. Performance is dev-server only |
| Brief journeys BJ-01 to BJ-36 not mapped | Mapped by name in 06; BJ-03, BJ-11 and BJ-23 not covered |
| Seed journeys UJ-A15, UJ-B11, UJ-H03, UJ-H06 | Screens rendered; journeys not assessed |
| Studio no-access and signed-out pages had no finding | Rendered by RUN-VISUAL; still no static finding |
| Persona SYS as an actor | Not covered |
| Meetings, enablement, partner, submission kit, security sub-sheets, LEG and SIZ four-eyes flows | Thin; partner and enablement reviewed for accessibility only |
| Room accessibility depth | Improved: axe on 120 room loads and 335 keyboard stops; still no screen reader |
| Oracle | Not exercised. Static comparison of 20 behaviours only (30) |
| Real users, production build, tablet widths, forms behind add and edit buttons, real invitations and AI calls | Not done |
