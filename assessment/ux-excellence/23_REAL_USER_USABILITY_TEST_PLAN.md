# 23 Real-user usability test plan

Deal Studio (internal studio) and Deal Room (prospect room). Plan written 10-Dec-2026.

## Summary

- **No real-user testing has happened yet.** Every learnability, efficiency and memorability rating in this assessment is heuristic. Our runtime work was scripted browser runs on an isolated in-memory H2 copy with synthetic data. Scripts tell us whether a path exists and how many clicks it takes; they do not tell us whether people find it, understand it or trust it.
- This plan tests the findings that **most need a human answer**: discoverability (UXF-007, UXF-006), context (UXF-008), knowing what is waiting (UXF-013), the decision moment for the prospect sponsor (UXF-033), recovery from errors (UXF-049, UXF-029) and the honesty of simulated states (UXF-011). It also checks that the strengths we want to keep really work for people (UXS-018, UXS-019, UXS-020, UXS-035).
- Proposed shape: **two rounds** of moderated, think-aloud sessions. Round 1 on the current build to set a baseline. Round 2 after the first remediation wave, on the same tasks.
- Proposed sample: **about 40 participants per round** across sales, presales, bid, commercial, leadership, product line owners and the four prospect roles, plus a small accessibility group. Sample sizes are our recommendation, not a finding.
- Measures follow the brief's proposed targets: task completion at least 95 percent, first-attempt completion at least 90 percent, SUS at least 80, plus time on task, errors and confidence per task.

## 1. What this plan must and must not do

| Must | Must not |
|---|---|
| Use synthetic data only, on an isolated copy | Use any live pursuit, real bank or client data |
| Test the product as built, including its known defects, so the baseline is honest | Count a task that fails because of a known defect as a usability result; record it as defect-blocked |
| Tie every task to a finding or a strength by its UXF or UXS id | Add new tasks during sessions without recording why |
| Keep human results separate from scripted runtime results | Quote dev-server load times as user wait times |

Known defects that block tasks today. A studio-made room never reaches the prospect room (UXF-001), and the room access link opens the seeded room (UXF-010). All prospect tasks therefore use the one seeded room. The room set-up task stops at Check and send in Round 1 and runs end to end in Round 2 once UXF-001 is fixed.

## 2. Participants

Proposed recruitment per round. Internal participants are our own staff who do or have done the role. Prospect participants are proxies: people who have sat on a bank's vendor evaluation team, recruited under NDA, with no live pursuit material shown. We pilot each prospect task with two internal staff first.

| Segment | Personas | Proposed number | Profile to recruit | Why |
|---|---|---|---|---|
| Sales | SEL | 6 | Sales leads with at least one live pursuit this year; mix of new and experienced | Most findings land here (60 tagged in the register) |
| Presales | FNL, TEC | 5 | Functional and technical presales who answer RFPs | Workbench strengths and bid context |
| Bid management | BID | 3 | Bid managers who run RFP responses end to end | Set-up, cockpit and kit |
| Commercial | COM, CMO | 3 | Deal desk and commercial owners | Pricing, discounts, authority |
| Leadership and approvers | BUH, FAP | 4 | BU or regional heads, final approvers | Leadership entry, approvals queue |
| Product line group | PLA, PLP, CED | 4 | Product line admins, approvers, content editors | Readiness and knowledge forms |
| Prospect: business evaluator | PBE | 4 | Bank business or operations staff who have evaluated vendors | Room hub, feature choice, conflicts |
| Prospect: sponsor | PSP | 3 | Senior bank staff who have signed off a vendor | Proposal decision moment |
| Prospect: IT and security | PIT | 3 | Bank architects or security evaluators | Hosting, NDA, sandbox honesty |
| Prospect: procurement | PPR | 2 | Bank procurement or vendor management | Rail, documents and proposal |
| Accessibility | Mixed internal personas | 3 | Screen reader, keyboard-only and magnification users | UXF-015, UXF-046, UXF-065 |
| **Total** | | **40** | | |

Not in scope for Round 1: ADM, SEC, OPS, SOP, ENB, MKT, PAR, SBO, RGO and EXC. Their menus are small and their findings are mostly about data and configuration, not interaction. EXC has no built experience (UXF-071).

## 3. Method

| Item | Proposal |
|---|---|
| Format | One-to-one moderated sessions, think-aloud, remote with screen share or in person |
| Length | 60 minutes internal; 45 minutes prospect proxies; 75 minutes accessibility |
| Environment | Isolated copy with synthetic data, reset between sessions; production-like build if available, so that load times are not the dev-server times we measured |
| Sign-in | Persona sign-in for internal staff; invitation link for prospect proxies, so the first visit is real |
| Moderation | Scenario read aloud and given in writing; no hints in the first 3 minutes of a task; one standard assist allowed after that, recorded |
| Observers | One note-taker per session using the observation template in section 6 |
| Rounds | Round 1 baseline on the current build; Round 2 on the same tasks after the first remediation wave |
| Order | Tasks in journey order within a segment; the SUS questionnaire last |

## 4. Tasks

Each task names the finding or strength it tests. "Success" is what the observer marks as complete. Scenarios use the seeded synthetic names.

### Sales lead (SEL)

| # | Scenario | Start | Success | Tests |
|---|---|---|---|---|
| S1 | "You start your day. Find the deals that need you today." | Home | Opens My day or the deal view and names one deal needing action | UXF-013; documented SEL landing |
| S2 | "Your prospect asked when their sandbox expires. Find out." | Home | Reaches sandbox lifetime for the right room | UXF-007, UXF-026 |
| S3 | "Check whether the bid for this deal is on track." | My day | Reaches bid cockpit or submission blockers | UXF-007, UXF-040 |
| S4 | "Create a room for Northwind Test Bank and send it for approval." | Home | Reaches Check and send with the new room submitted | UXS-043, UXF-028, UXF-003 |
| S5 | (Round 2 only) "The room is approved. Invite their head of operations." | Check and send | Invite created in the new room | UXF-001, UXF-010 |

### Presales (FNL, TEC)

| # | Scenario | Start | Success | Tests |
|---|---|---|---|---|
| P1 | "Work the lines that need you on the current bid." | Home | Opens the workbench on the intended bid and clears one line | UXS-019, UXF-008 |
| P2 | "Accept the confident lines in one go. Then change your mind about one." | Workbench | Uses bulk accept and Undo correctly, or reopens a line | UXS-035, UXF-037 |
| P3 | "Find a named requirement reference in this bid of 412 lines." | Workbench | Finds the line | UXF-039 |
| P4 | "This line has no source. Get an expert to answer it, then use the answer." | Workbench | Raises the query and gets the answer onto the line | UXF-038 |
| P5 | "Switch to the other bid you are working on." | Workbench | Reaches the second bid's workbench | UXF-008 |
| P6 | "Explain to the moderator why this line was banded the way it was." | Workbench | Gives a correct reason based on the screen | UXF-056 |

### Bid manager (BID)

| # | Scenario | Start | Success | Tests |
|---|---|---|---|---|
| B1 | "Set up the bid for the deal the BU head just agreed." | Home | Bid created for the right opportunity, owners assigned | UXF-025, UXF-004, UXS-021 |
| B2 | "Import this RFP file." | Set-up done | Lines created with counts confirmed | UXS-077, UXS-082 |
| B3 | "Two sections are behind. Chase them and confirm they were told." | Cockpit | Chases both and states what happened | UXF-040, UXF-034 |

### Commercial (COM, CMO)

| # | Scenario | Start | Success | Tests |
|---|---|---|---|---|
| C1 | "Price the deal for the room you are working on." | Home | Proposal built for the intended room | UXF-005 |
| C2 | "The client wants 20 percent off. Get it approved." | Pricing | Raises the right request and can say who decides and when | UXF-035, UXF-014 |

### Leadership and approvers (BUH, FAP)

| # | Scenario | Start | Success | Tests |
|---|---|---|---|---|
| L1 | (BUH) "See how the pipeline looks this quarter." | Home | Reaches the pipeline | UXF-006 |
| L2 | (BUH, FAP) "Find everything waiting for your decision." | Home | Lists all waiting items within the session | UXF-013 |
| L3 | (FAP) "Approve the submission for this bid if it is ready." | Home | Approves or returns with a correct reason | UXS-080, UXF-027 |
| L4 | (BUH) "Approve or reject the pending discount." | Home | Decides with a note | UXF-036 |

### Product line group (PLA, PLP, CED)

| # | Scenario | Start | Success | Tests |
|---|---|---|---|---|
| K1 | (PLA) "Is Wealth ready to open to rooms? If not, fix what you can." | Home | States the true readiness and uses a fix link | UXS-020, UXF-061 |
| K2 | (PLP) "Publish the line if it is ready." | Readiness | Publishes only when 6 of 6 | UXS-086, UXF-061 |
| K3 | (CED) "Add a feature to the Wealth line." | Home | Saves to the intended line | UXF-042, UXF-015 |

### Prospect team

| # | Persona | Scenario | Start | Success | Tests |
|---|---|---|---|---|---|
| R1 | All four | "You got this invitation. Open the room and find what matters to you." | Invitation link | Names the page most relevant to their role | UXS-018, UXS-028; brief target of relevant content within 60 seconds |
| R2 | PBE | "Choose the features your bank needs." (a colleague edits at the same time) | Room home | Ends with their intended selection saved, and knows if it was not | UXF-049, UXS-029 |
| R3 | PBE, PIT | "Try the sandbox." | Room home | Can say whether a sandbox is really available | UXF-011, UXF-002 |
| R4 | PSP | "Review the proposal and decide." | Room home | Can state what they agreed to, and whether it can change | UXF-033, UXF-009 |
| R5 | PIT | "Choose hosting for a bank outside the UK." | Room home | Makes a choice that fits their region, or says it is not possible | UXF-030 |
| R6 | PPR | "Find the proposal and the documents you need." | Room home | Reaches both | UXF-076, UXF-075 |
| R7 | All four | "Your session ended. Get back into the room." | Signed-out page | Gets back in, or knows how | UXF-029, UXF-103 |

### Accessibility group

Tasks S4, K3 and R2 with assistive technology. Success as above, plus: every field's purpose is announced (UXF-015, UXF-065), and action results are announced (UXF-046).

## 5. Measures

| Measure | How | Target (brief, proposed) |
|---|---|---|
| Task completion | Observer marks success, partial, fail or defect-blocked per task | At least 95 percent on critical tasks |
| First-attempt completion | Success with no wrong path and no assist | At least 90 percent |
| Time on task | From scenario read to success, human time | Room draft within five minutes; relevant content within 60 seconds of sign-in; simple approval within 60 seconds |
| Wrong paths and assists | Count of wrong screens visited; assists given | Tracked, no target |
| Single Ease Question | 7-point rating after each task | Tracked, no target |
| Confidence | "How sure are you it worked?" 1 to 5 after save, accept and approve tasks | Tracked; low confidence on a success is a finding |
| System Usability Scale | 10 items at session end, per segment | At least 80 |
| Errors seen and recovered | Observer notes each error message and whether the person recovered without help | Lost committed work: zero |

Analysis rules:
- Defect-blocked tasks are reported separately and do not count toward completion.
- Report results per segment. Do not average prospects and staff together.
- With these sample sizes we report counts (for example "4 of 6"), not percentages with false precision. Percentages against the targets are indicative until a larger confirmation round.
- RFP handling productivity (the brief's 30 percent target) needs a measured baseline of the existing process. That is outside this plan; we flag it as an open item.

## 6. Feedback collection

| Step | What we do |
|---|---|
| Consent | Written consent for recording; prospect proxies under NDA; right to stop at any time |
| Recording | Screen and audio; stored with the assessment evidence, access limited to the assessment team |
| Observation template | Per task: outcome, time, wrong paths, assists, quotes, emotion cues, and the UXF or UXS id tested |
| Debrief | Five minutes per session: what was hardest, what they would change, what they would keep |
| Severity | Each new issue rated with the assessment's scale (UX-BLOCKER to UX-FUTURE) by two reviewers |
| Synthesis | Within a week of each round: confirm, refute or adjust each tested finding; record a human verdict next to the existing runtime verdict; new issues get draft ids for the next reconciliation |
| Sharing | A short readout for the product owner, then the updated findings register and backlog |

## 7. Risks and limits

- Proxies are not live prospects. Their behaviour in a real pursuit, with money at stake, may differ.
- The seeded room is the only room a guest can open in Round 1 (UXF-001), so every prospect sees the same deal.
- The in-memory H2 copy is not Oracle. Oracle-only failures (UXF-053) and production sign-in (UXF-012) are outside this plan.
- Expired sign-in (UXF-016) leaves the app on a loading screen; we will not stage it with participants beyond task R7's signed-out start, to avoid a dead session.

## 8. Open items for the product owner

- Approve recruitment of prospect proxies under NDA, and who owns it.
- Confirm Round 2 timing against the remediation backlog.
- Decide whether a production-like build can be stood up for the sessions.
- Agree a baseline method for the RFP productivity target.
