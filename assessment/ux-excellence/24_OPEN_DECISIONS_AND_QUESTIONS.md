# 24 Open decisions and questions

Deal Studio (internal studio) and Deal Room (prospect room). Baseline master at 6c2a495, assessed 10-Dec-2026.

## Summary

- The workstreams raised **41 questions** (`work/*/questions.json`: DISC 6, PER 6, AI 5, BIZ 5, INT 4, ROOM 4, A11Y 3, TECH 3, DSY 2, RUN-CONFIRM 2, RUN-VISUAL 1, RUN-ROOM 0). Many ask the same thing from different angles.
- We merged them into **14 material decisions** (D-01 to D-14) and **6 smaller scope calls** (D-15 to D-20). Every source question id is listed against the decision that absorbs it, so nothing is lost.
- **D-01 comes first because it unblocks the most.** Rooms, opportunities, proposals, sandbox state, answers and product lines each live in two places that are never joined (theme TH-01). One data decision, "one record per business object", unblocks the eight TH-01 findings and several others.
- **D-02 decides how the release is judged.** If real prospects will use the room in this release, the quick-room fixes are release gates. If the room stays a demo, they become labelled limitations.
- Each decision gives why it matters, the options, our recommendation and the findings it unblocks. Recommendations are ours. They are not requirements unless a document is named.
- None of these is a blocker to starting work. Each has a safe default the team can build towards while the decision is taken.

## Material decisions

### D-01 One record per business object (theme TH-01)

**Question.** For each object kept twice, which record is the master, and how do the others link to it?

| Object | Today (static, confirmed for rooms at runtime) | Question to settle |
|---|---|---|
| Room | The studio room and the prospect room are separate records. Approving a studio room never creates a prospect room. Only the seeded demo room exists for guests. | Does approval create (or link) the prospect room in this release? |
| Opportunity | The P0 to P5 lead and the formal bid opportunity are separate. The bid decision never reaches bid set-up. | Is there one opportunity register? May one opportunity have several rooms (for example discovery, then RFP), or exactly one? |
| Product line | Three lists with different names on readiness, product-line admin and room intake (seen at runtime). | Which list is the master? |
| Answers | The library answers used by the matcher and the knowledge answers counted by readiness are separate. | Which store is canonical? |
| Proposal and sandbox | The desk proposal and the room proposal, and the studio sandbox request and the room sandbox page, are not linked. | Settled by D-03 and the sandbox fix once the room record is single. |

**Why it matters.** This one pattern sits under the blocker and most of the high findings. A screen can move one copy while another screen reads the other. Fixing findings one by one without this decision would add more links between copies instead of removing them.

**Options.**
1. One canonical record per object, others retired or turned into views of it.
2. Keep both stores and add firm links between them (the alternative named in UXF-004).
3. Keep the demo pair for the pilot and label the quick room as demo-only (see D-02).

**Our recommendation.** Option 1. Approval creates the prospect room from a neutral template, never from the demo room, so the cross-room exposure (UXF-010) is fixed in the same change, as the challenge required. The pursuit opportunity becomes the parent of its bid and its rooms. We lean towards allowing several rooms per opportunity, each linked, because the link costs the same either way and a "one room only" rule can be enforced on top of it if the business wants it. The registered product-line list becomes the master, and readiness and room intake read it. The approved library answers become the canonical answer store.

**Unblocks.** UXF-001, UXF-002, UXF-004, UXF-005, UXF-009, UXF-010, UXF-018, UXF-067 (the TH-01 set), plus UXF-025, UXF-028, UXF-041 and UXF-061. Backlog UXR-001, UXR-003, UXR-009, UXR-010, UXR-011, UXR-044.

**Source questions.** Q-DISC-001, Q-DISC-002, Q-DISC-006, Q-BIZ-002, Q-RUNC-002.

### D-02 Which track is this release: quick room or formal bid?

**Question.** Is the quick room (the brief's opening move, which the design team's own trace recommended building first) in this release for real prospects, or is the formal bid track the release and the quick room a demo?

**Why it matters.** The build went the other way from the brief. The formal bid track is the deepest and best governed part. The quick-room track is the shallowest (09). This decision sets whether UXF-001, UXF-002, UXF-009 and UXF-005 are release blockers or labelled next-wave items, and therefore most of the verdicts in 22.

**Options.**
1. Quick room is in this release: P1 backlog items UXR-001 to UXR-008 become release gates.
2. Formal bid is the release: the room stays on the seeded demo, every quick-room screen says so, and no real prospect is invited.

**Our recommendation.** Decide explicitly and write it down. If any real prospect will be invited, option 1 applies, because a prospect cannot open a room we build today and the proposal they accept keeps changing. If not, option 2 is honest and cheap, and the formal bid track can move ahead on its own.

**Unblocks.** The release verdicts in 22, and the priority of UXR-001 to UXR-008.

**Source questions.** Q-BIZ-001 (and the release side of Q-DISC-001).

### D-03 Is a prospect's acceptance binding, and what does the room show before it?

**Question.** Is the room proposal a frozen offer the deal desk publishes, or a live self-priced estimate? After a sponsor accepts, do room choices lock, or does a change create a new draft that needs a new acceptance?

**Why it matters.** At runtime the accepted proposal changed after acceptance: Year 1 total moved from 578,600 to 610,600 and still read "Accepted", with no new version (UXF-009, synthetic data). Acceptance is one click with no summary (UXF-033). Validity is shown but not enforced (UXF-072). The challenge refuted one claim here: the policy does let the IT evaluator read commercials "once shared", so that is not a defect.

**Options.**
1. The room shows only deal-desk approved versions. Acceptance freezes the version. Later choices show "Your choices differ from the offer. Ask for an updated proposal". The live figure stays on Hosting, labelled indicative.
2. Keep live self-pricing in quick rooms, label the whole proposal as indicative, and replace Accept with "Send for Intellect approval".

**Our recommendation.** Option 1. It keeps the human-in-charge model the formal bid track already has, and the confirmation pattern exists in the bid sign-off screen (UXS-080). Either option is valid; the current mix is not.

**Unblocks.** UXF-009, UXF-033, UXF-072, and with D-14 UXF-060. Backlog UXR-002.

**Source questions.** Q-AI-001, Q-ROOM-001, Q-RUNC-001, Q-BIZ-004.

### D-04 Which cost model is the source of truth?

**Question.** For hosting and sizing in the quick room, which wins: the line price book, the sizing template, or the sizing engineer's figures?

**Why it matters.** Three unconnected cost models price the same deal, with a hard-coded UK residency claim (UXF-055). Only one can be shown to a prospect.

**Options.** (1) Price book and sizing rules for all three. (2) The sizing engineer's figure overrides the room estimate once entered.

**Our recommendation.** Both together: the price book and sizing rules are the default, and the sizing engineer's figure replaces it once entered and approved. Until then, label room figures as indicative (the challenge's proportionate fix).

**Unblocks.** UXF-055, and part of UXF-009. Backlog UXR-022.

**Source questions.** Q-AI-002.

### D-05 Who owns discount authority, and what happens above the BU limit?

**Question.** Is discount authority set by the line's price book, by a central approval chain, or by one global matrix? Is there an executive approver above the BU limit in this release?

**Why it matters.** Authority is set in three places and only the hard-coded one is used (UXF-014). Requests above the BU limit stay pending with no way forward (UXF-035).

**Options.** Authority: (1) price book per line, (2) central chain per BU, (3) one global matrix. Above the limit: (a) name an escalation role per BU, (b) cap requests at the BU limit and say so.

**Our recommendation.** Price book per line (INT's recommendation), and cap at the BU limit with a plain message until an escalation role is named.

**Unblocks.** UXF-014, UXF-035. Backlog UXR-015.

**Source questions.** Q-INT-001, Q-INT-002, Q-PER-004.

### D-06 What do we record about guests, and how do we show engagement?

**Question.** What notice and consent do guests get? Should engagement be a 0 to 100 score, bands with a stated basis by topic and role, or activity counts only?

**Why it matters.** Guests are tracked by name and email on every visit, click and download, with no notice in the room (UXF-032). The scores shown to Sales leads and leaders are fixtures in code (UXF-017). The design note asks for interest by topic and role and for consent.

**Options.** (1) Bands with a "because" line. (2) Activity counts only. (3) Keep a score with its basis. Consent: notice in the room, with or without an opt-in.

**Our recommendation.** Now: label current figures as samples and add a plain activity notice in the room. Next: bands by topic and role, built from events already recorded. A score can come later if it is still wanted.

**Unblocks.** UXF-017, UXF-032. Backlog UXR-008.

**Source questions.** Q-AI-003, Q-ROOM-003.

### D-07 May the brand preview contact the prospect's website?

**Question.** During a pursuit, may the service fetch the prospect's public website to suggest brand colours?

**Why it matters.** The server does it today while the intake page says we do not crawl (UXF-057). This is a discretion call, not a technical one.

**Options.** (1) No contact until a research agent exists with its own controls. (2) Allowed, disclosed in the notice, switchable per business unit.

**Our recommendation.** Stop the fetch or fix the wording now, whichever is faster. Our lean is option 2: the fetch is already guarded against private addresses and redirects (UXS-009) and saves the Sales lead time, provided the page says so.

**Unblocks.** UXF-057. Backlog UXR-023.

**Source questions.** Q-AI-005.

### D-08 Which markets must the first-release room support?

**Question.** UK only for the pilot, or GCC and others too? Is right-to-left and an Arabic room in this release? Which currency do leadership totals use?

**Why it matters.** The room fixes hosting regions, residency advice, sample data, currency and regulator to the UK (UXF-030). Leadership totals show pounds for every deal (UXF-086). Right-to-left is in scope, but the app styles are not ready and no Arabic bundle exists (UXF-109).

**Options.** Markets: (1) UK-only pilot, stated at intake. (2) Region-driven content now. Right-to-left: (a) this release, (b) convert styles as screens are touched. Currency: reporting currency with conversion, totals grouped by currency, or pounds labelled as the reporting currency.

**Our recommendation.** UK-only pilot, stated plainly on room intake, with region captured so the room can follow it later. Right-to-left as screens are touched, unless a GCC pursuit needs a room in this release. Label leadership totals with their reporting currency now.

**Unblocks.** UXF-030, UXF-086, UXF-109, and the urgency of UXF-047. Backlog UXR-022, UXR-039, UXR-048.

**Source questions.** Q-ROOM-004, Q-A11Y-001, Q-A11Y-002.

### D-09 Must readiness block room creation in the pilot?

**Question.** The documented rule says a room cannot be created until its product line passes readiness. Do we turn that on for the pilot?

**Why it matters.** Turning it on may block demo rooms until a line passes. Leaving it off breaks the documented rule. Today the readiness status is also unreliable: it reads "Ready to publish" at 3 of 6 (UXF-061, runtime).

**Options.** (1) Block room creation until the line has a published readiness version. (2) Warn only for the pilot, as a per-line setting.

**Our recommendation.** Option 2 now, switching to option 1 per line once the readiness check reads the canonical store (D-01) and its status wording is fixed.

**Unblocks.** UXF-018, UXF-061, UXF-062. Backlog UXR-011.

**Source questions.** Q-AI-004.

### D-10 How do people reach the screens they are granted?

**Question.** Should the BU head get Leadership on the rail? Do we keep the rule that Read screens open only from their record, and if so which record owns each unreachable Read grant?

**Why it matters.** 60 of 74 studio Read grants have no entry point (UXF-007; the count is a static estimate, and a runtime sample found 1 of 10 reachable). The BU head reaches leadership only by typing the address (UXF-006, confirmed).

**Options.** BU head: (1) change the mode on the leadership screen to Review, a policy data change; (2) show consoles whose screens are all Read on the rail, a menu rule change for everyone. Read screens: (a) keep the record rule and add the missing record links; (b) add Read screens to the console menu as a quieter group.

**Our recommendation.** Option 1 for the BU head. For Read screens, record links where a record exists and a quiet "See also" group where none does.

**Unblocks.** UXF-006, UXF-007, UXF-076. Backlog UXR-013.

**Source questions.** Q-PER-001, Q-PER-002.

### D-11 Can a "Waiting for you" block ship before the notification engine?

**Question.** Should studio Home show each person what is waiting for them now, from data the server already returns, or wait for notifications?

**Why it matters.** Nobody is told when work is waiting for them (UXF-013). Every wait in every internal journey is discovered by the next person opening a screen (27).

**Options.** (1) Ship now. (2) Wait for the notification work.

**Our recommendation.** Ship now. It needs no new data and fixes the biggest cross-journey friction.

**Unblocks.** UXF-013, and supports UXF-026 and UXF-034. Backlog UXR-014.

**Source questions.** Q-INT-004, Q-PER-006.

### D-12 Where does a person land when a session ends, and how do guests sign in in production?

**Question.** When a staff or guest session ends, should the person go straight to sign-in (staff) or link help (guest), or first to a page that explains what happened? What is the guest sign-in path in a production build?

**Why it matters.** An expired saved sign-in strands both apps on the loading skeleton, and "Sign in again" leads back to it (UXF-016, confirmed). Guests are told to sign in but have no sign-in (UXF-029). In the production build an invitation link hands guests to the staff single sign-on stub, which refuses (UXF-012, static).

**Options.** (1) Straight to sign-in or link help. (2) An explanation page with one action.

**Our recommendation.** Staff go straight to sign-in with the address kept. Guests get a short page that says the session ended and offers one action: reopen your invitation link, or ask the named inviter for a new one. Guest link sign-in must work in every build, separate from staff single sign-on.

**Unblocks.** UXF-012, UXF-016, UXF-029, UXF-103. Backlog UXR-005, UXR-006, UXR-007.

**Source questions.** Q-TECH-003.

### D-13 Is the Oracle schema the environment real prospects will use this release?

**Question.** Will prospects use the Oracle environment in this release, or only the H2 workspace?

**Why it matters.** Nothing is verified on Oracle automatically (UXF-053). Signing keys are new at every start, so a restart signs everyone out (UXF-054). Four time sources can disagree, and on Oracle a new grant may not work for hours (UXF-051). We did not exercise Oracle at all.

**Options.** (1) Yes, this release. (2) No, H2 only for now.

**Our recommendation.** If yes, Oracle verification and stable signing keys are release gates. If no, they go on the pilot readiness list.

**Unblocks.** UXF-051, UXF-053, UXF-054. Backlog UXR-007, UXR-021, UXR-046.

**Source questions.** Q-TECH-002.

### D-14 Which dates follow the pinned business date?

**Question.** In a demo or pilot with a pinned business date, should grants, "last updated" times, decision stamps and record ages follow it too, or only lateness and link expiry?

**Why it matters.** At runtime a proposal was stamped accepted on the real clock, before the version it accepts existed on the business date (UXF-060). Different clocks make demo stories read badly (UXF-051).

**Options.** (1) Business date for every day-level check. (2) Only lateness and links (today). (3) No pinned date outside local demos.

**Our recommendation.** Option 1.

**Unblocks.** UXF-051, UXF-060. Backlog UXR-021.

**Source questions.** Q-TECH-001.

## Smaller scope calls

These matter for scope and sizing but carry less risk.

| Id | Decision | Options | Our recommendation | Unblocks | Source questions |
|---|---|---|---|---|---|
| D-15 | Do the six governance screens take effect this release, and do pick-list edits need approval? | Wire them now, or label "recorded, not yet applied". Lists at once with audit, or approval for everything | Label now. Lists apply at once with audit; policy settings need approval | UXF-021, UXF-022, UXF-041; UXR-016 | Q-DISC-005, Q-INT-003 |
| D-16 | Who may create and move P0 and P1 leads, and should room pages unlock by stage? | Sales lead only as a stated pilot simplification, or marketing, partners and product heads too. Stage unlocking now or later | State "Sales lead only" as a pilot simplification. Make the ladder configurable now (the register puts it in Wave 1); stage unlocking later | UXF-022, UXF-023; UXR-016, UXR-032 | Q-BIZ-003, Q-BIZ-005 |
| D-17 | Does a bid need an agreed bid decision before set-up, and is kit readiness part of the submission check? | Gate or not; kit in the check or not | Gate bid set-up on the agreed decision (comes with D-01). Kit readiness only if the business confirms it is required; otherwise an enhancement | UXF-004, UXF-025, UXF-027; UXR-010, UXR-033 | Q-PER-003, Q-PER-005 |
| D-18 | How far does the prospect brand reach this release? | Header band, accent and logo with Symphony interaction colours; preview only with honest copy; sandbox and documents only | Header band, accent and logo, with a contrast guard, as UXR-028 proposes. If that does not fit, make the preview honest | UXF-045; UXR-028 | Q-DSY-001 |
| D-19 | Do staff-only admin and content screens need translation, and must the studio work on phones? | English-only for staff, or every screen through bundles. Phone support for My day, Prospect brief and Actions, or 390 px as a nice-to-have | Labels need fixing either way. Staff screens may stay English-only if stated. Support phones on the three Sales lead screens, since those are used on the move | UXF-047, UXF-064; UXR-017, UXR-027 | Q-A11Y-003, Q-RUN-VISUAL-001 |
| D-20 | Where do the shared library, the IT evaluator's sandbox keys and the static demo build belong? | Library: keep the copy or publish as a package. Keys: a room page, or a request operations fulfils. Demo build: whole studio or the bid and meeting slice | Decide the library first, because the status vocabulary, dark theme and shell move there. Keys stay roadmap (UXR-047). Narrow the demo build claim unless it is used to sell | UXF-079, UXF-082, UXF-020, UXF-071, UXF-019; UXR-038, UXR-040, UXR-047, UXR-043 | Q-DSY-002, Q-DISC-003, Q-DISC-004 |

## Not carried as decisions

- **Q-ROOM-002 (public citations on answers).** A valuable enhancement, not a gap: the publisher correctly keeps internal sources private today (UXS-025). Worth a design spike for a client-safe citation field.
- **Brief journeys BJ-03, BJ-11, BJ-23** (demo planning, Spatial Graph exploration, proposal comparison) have no documented journey and were not assessed. Whether they are in scope is a planning question, recorded in 31 as a coverage gap.

## Source question index

| Source question | Decision |
|---|---|
| Q-DISC-001 | D-01, D-02 |
| Q-DISC-002, Q-DISC-006 | D-01 |
| Q-DISC-003, Q-DISC-004 | D-20 |
| Q-DISC-005 | D-15 |
| Q-BIZ-001 | D-02 |
| Q-BIZ-002 | D-01 |
| Q-BIZ-003, Q-BIZ-005 | D-16 |
| Q-BIZ-004 | D-03 |
| Q-PER-001, Q-PER-002 | D-10 |
| Q-PER-003, Q-PER-005 | D-17 |
| Q-PER-004 | D-05 |
| Q-PER-006 | D-11 |
| Q-ROOM-001 | D-03 |
| Q-ROOM-002 | Not carried (enhancement) |
| Q-ROOM-003 | D-06 |
| Q-ROOM-004 | D-08 |
| Q-INT-001, Q-INT-002 | D-05 |
| Q-INT-003 | D-15 |
| Q-INT-004 | D-11 |
| Q-AI-001 | D-03 |
| Q-AI-002 | D-04 |
| Q-AI-003 | D-06 |
| Q-AI-004 | D-09 |
| Q-AI-005 | D-07 |
| Q-A11Y-001, Q-A11Y-002 | D-08 |
| Q-A11Y-003 | D-19 |
| Q-DSY-001 | D-18 |
| Q-DSY-002 | D-20 |
| Q-TECH-001 | D-14 |
| Q-TECH-002 | D-13 |
| Q-TECH-003 | D-12 |
| Q-RUNC-001 | D-03 |
| Q-RUNC-002 | D-01 |
| Q-RUN-VISUAL-001 | D-19 |
