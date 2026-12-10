# AI workstream: automation, analytics and the value chain

Workstream code: AI. Static analysis only, at the baseline commit named in METHOD.md. We read code, configuration, migrations, i18n and design documents. We ran no build, test, server, browser or AI call. Nothing here is runtime verified.

Outputs in this folder:
- `value_chain.csv`: one row per link, with automation level, evidence, hand-off, break points and disposition.
- `findings.json`: 14 draft findings, F-AI-001 to F-AI-014.
- `strengths.json`: 9 strengths to keep.
- `questions.json`: 5 open product-owner decisions.

## How we scored automation

The level in `value_chain.csv` is one number per link, 0 to 4.

| Level | Meaning |
|---|---|
| 0 | Not present. Documented or planned only. |
| 1 | Manual capture. A person types or ticks; the system stores, validates and audits. |
| 2 | Rules-assisted. Deterministic rules compute, check or propose; a person decides. |
| 3 | Automated with a human gate. The system produces the result from upstream data end to end; a named person approves. |
| 4 | Fully automated. No human step. |

We score what the code does for a real deal, not what the demo shows. Where a screen shows a computed-looking value that is a constant, we say so in the stand-in column and the maturity column.

## The headline

There is no AI in the product today. No code calls any model. The only outbound network call is a brand preview fetch (F-AI-009). "Written by AI" appears on demo seed lines only.

What is automated is deterministic and, in the formal-bid track, well governed. The RFP import, the library matcher, the approval rules, the room publisher and the submission check form a clean, audited chain from RFP to the room's fit page. That chain is the strongest part of the product and should be kept as the base for any AI drafter.

The quick-room track, which the brief puts first, is mostly stand-in. Intake, sandbox, sizing, proposal and analytics each run on constants or fixtures, and the links between them break in four places:
1. A room created in the studio never becomes a room a prospect can open (F-AI-001).
2. The prospect's proposal is not the one COM approved, and it is not frozen on accept (F-AI-002).
3. The prospect's sandbox page always says ready (F-AI-003).
4. The handover baselines a checklist, not the accepted scope (F-AI-011).

Two pages that carry the commercial and sandbox links work for the demo room only (F-AI-005).

## Link by link

### 1. Prospect intent (intake). Level 1.
Observed: the SEL types prospect, website, template, notes and an RFP file name (`PursuitService.java:149-187`). Brand colours come from a hash of the domain (`:693-707`). Templates are four hard-coded cases (`:713-720`). The four guard items are fixture content. G-BRAND is created as pass and says "AA contrast" without computing it, and names the hash colours even when the SEL picked others (`:176`, F-AI-008).
Hand-off: the room is written to the pursuit tables only. Nothing creates the relational room the deal room reads. The share URL is a placeholder (`:221`). Room visits reach the studio only for the fixture room pair (`RoomTelemetry.java:46-75`).
Documented requirement: brief item 1 and S1 (`03_persona_journeys.md:16`, `:53`).
Honesty: the intake page says "Demo preview only: we do not crawl websites". That is true of the palette, but the server does fetch the public site for theme colour and title (`PursuitService.java:80-117`). The private-address and redirect guards are careful work. The wording needs to match (F-AI-009).

### 2. MSOCK (product knowledge). Level 0.
Observed: "MSOCK" is a selectable knowledge source with nothing behind it (`ProductLineAdminService.java:44`). The technical page says plainly "Not wired" (`docs/build_technical.py:704`). The template upload records counts the person types (`KnowledgeService.java:100-113`).
The readiness check is the right pattern: worked out live, each gap names its fix screen, and publish is refused with the gaps named (`ReadinessCheck.java:38-77`, `KnowledgeService.java:269-298`). But it counts the knowledge workspace's own answer table, while the routed answer library and the matcher use the governed library table. So the fix link does not fix the gap, and a line can pass with an empty library (F-AI-004). Room creation never asks whether the line is ready, although the spec says rooms can only be generated once it is (`03_persona_journeys.md:135`).

### 3. Requirement mapping. Level 2 for formal bids, 0 for quick rooms.
Formal bid: import reads the sheet, maps columns, detects sections, supports merge and split, reconciles counts per section and makes the bid manager confirm any difference before lines are created (`RfpImportService.java:408-478`). Each new line is matched to the library in the same transaction. This is a strong hand-off.
Gap: the band totals (strong, check, none) go only to the audit row. The bid manager is not shown them after commit (F-AI-007).
Quick room: no requirement capture. The intake RFP is a file name. The prospect cannot share an RFP. The design doc lists this as slice 1 (P3, `:66`) and says the workbench's fit view should become the quick-room RFP block (`:44`) (F-AI-013).

### 4. Fitment. Level 3.
Observed: `LibraryMatcher` scores word overlap against approved library answers for the bid's business unit, line, region and release. Strong needs a high score, a clear winner, the current release, a review date not passed, and coverage of most of the requirement. Otherwise Check, or no match (`LibraryMatcher.java:107-139`). The comment states the known limit honestly. Thresholds and default fit are settings.
`ApprovalRule` keeps people in charge: four eyes, sign-off routing, approval lost on change, guarded fits need a reason, costed and dated lines never bulk accepted. Our fit derives the bank's code, score and money rule.
Explainability shown: band chip, a basis sentence, the cited passage, its release and the library reference (`workbench.page.html:262-266`, `:427-451`). This follows the rationale's advice to show basis, not a level (`04_design_rationale.md:40`).
Where it falls short (F-AI-007):
- The matcher knows which test made a line Check, but stores neither reason nor score (`BidSetupDao.java:391-397`). The UI then shows one generic sentence that starts "Written by AI".
- "No source" says we searched the release notes. The matcher reads only library answers.
- "Written by AI" labels exist on seed lines with no AI behind them.
Hand-off: approved lines flow to the room (link 11 in our sense of "shown to the prospect"). Costed days times the day rate show in the workbench but never reach commercials, although DS-DSK-02 says "Price from the selection or bid".

### 5. Spatial Graph. Level 0.
Not routed (DR-ROOM-03), planned W3 (SC-C13). The guest copy file deliberately keeps the term off guest pages (`guest-copy.ts:4-6`). Scope says delivery should start from "the same capability map" (`scope_items.py:384`), so the handover has no map to inherit. Future evolution, no action now beyond honest labels.

### 6. Scope (feature selection). Level 2.
Observed: dependency rule with a clear refusal ("X needs Y. Add both."), catalogue check, optimistic version, scope board with weeks and requirements covered (`RoomService.java:242-287`, `:356-393`). Assisted mode records the SEL as "(assisted)" and audits it.
Gaps: the catalogue comes from seeded room parts, not from the line's curated features. The selection is not frozen when the proposal is accepted (F-AI-002).

### 7. Demo (journeys). Level 1.
Room journeys come from seeded room parts and are filtered to shared requirements at publish. Journeys curated on DS-KNW-04 are stored as published at once, with no PLP step, and do not feed rooms (`KnowledgeService.java:127-139`). No "show me" link into the sandbox.

### 8. Sandbox. Level 1, with a simulated prospect view.
Observed: request validation and a tidy lifecycle (claim, fail, retry, extend to the 90-day cap, expire, reclaim) with a five-item Day-0 checklist that sets ready (`SandboxService.java:32-37`, `:143-155`). Provisioning is out of scope by design (`:24`). That is acceptable for this release if the UI says so.
Breaks:
- The request page is hard-wired to the demo room (F-AI-005).
- Features travel as display names from the client, not ids checked against the room. The feature-to-flag mapping on DS-SBX-01 is not used.
- The prospect's sandbox page always returns ready, 100 percent, a fixed URL and a fixed data pack (`RoomWorkspaceService.java:355-371`, F-AI-003). This is the most misleading stand-in we found, because a prospect sees it.

### 9. Sizing. Level 2 on constants.
Room estimate: constants in the service (`RoomWorkspaceService.java:385-404`), duplicated in the client mock. Bid sizing: a different formula (`BidWorkbenchExtService.java:194-195`). Neither reads the price book or a sizing template (SC-B14 is concept). The residency note says "satisfies your FCA and UK GDPR residency requirement" for every room. That is a UK regulatory claim in core logic, against the one-platform rule (F-AI-006).

### 10. Commercials. Level 2.
Observed: a real discount workflow with versions, approval levels and audit (`CommercialService.java:162-220`). The refusal messages name the rule.
Stand-ins: margin is a constant 46.8. Discount bands and floor are constants, not the approved limits from DS-DSK-01 or the chains on DS-ADM-04. The price check uses the first price book, not the room's line. The proposal builder is hard-wired to the demo room.

### 11. Proposal in the room. Level 2, broken hand-off.
The room proposal is recomputed from the live selection and formula on every read. Accept stores who and when, not the figures. Version 2 in the history is rewritten with today's total. The studio proposal, with its approved discount, is never read by the room (`RoomWorkspaceService.java:225-242`, `:319-352`). A prospect can accept a price no one approved, and see it change later (F-AI-002).

### 12. Delivery baseline. Level 1.
Observed: the handover lists P3, P4 and won deals, needs a delivery lead and a full checklist, and locks after baseline. For won deals it pre-ticks "Accepted feature selection locked" and "Commercial proposal and discount approvals signed off" without checking either. The request body replaces the checklist, so an empty list passes the "every item done" test (`PursuitService.java:475-502`). The baseline stores no selection, proposal version or sandbox (F-AI-011). Medium confidence on the empty-list case, since we did not run it.

## Analytics and audit visibility for managers

Engagement (DS-SEL-02, DS-SEL-09, DS-LDR-01). Scores for the two demo rooms are constants (82 and 34) plus a small boost. Other rooms get 22 plus 8 per guest who visited. "Signals to explore" depend on whether the account name contains "Meridian". One section gets two extra visits. Questions and actions are constants in the service (`EngagementService.java:34-52`, `:216-274`). The prospect brief shows "82/100" with no basis. The design doc's caution on mail scanners, consent and topic-and-role views (`03_persona_journeys.md:35`) is not built (F-AI-010).
To its credit, the leadership page says "Signals use room activity and are a prompt for a conversation, not a forecast." That sentence is the right model for every stand-in figure.

Pipeline: count and value by stage, unweighted. No win probability, though the strategy doc lists it on the SEL's deal view. We do not raise that as a finding; it is feature scope, not UX.

Audit. Capture is strong: insert-only, every workflow change and every refusal, actor kind STAFF, GUEST or SYSTEM, in the same transaction as the change (`AuditService.java:13-63`, `WorkflowStore.java:52-62`). Presentation for managers is weak. SEC search returns 100 rows of raw codes. Export is a browser-side file, not audited, with no evidence.exported event (F-AI-012). BUH has meeting decisions but no per-deal timeline of approvals, fit changes and discounts. The matcher's per-line basis is not recorded at all.

## Placeholders from METHOD.md that touch this workstream

| Placeholder | Requirement | Current behaviour | UI honest? | Impact |
|---|---|---|---|---|
| AI drafting and AI minutes reader | AI behind the drafting and reader seams (technical page) | Library lookup and a rules reader stand in | Minutes: yes, "Drafted automatically". Workbench: no, "Written by AI" on seed lines and in the Check explanation | Medium. Fix wording; the seams are right |
| Demo clock "N days old" against 2027-01-11 | Business date drives overdue | Room and engagement code also hard-code dates (sandbox target date, fallback visit date) | Not stated | Low for this workstream |
| Sandbox keys (DS-SBX-04 in the room) | PIT gets keys and API collection | Not traced here; room sandbox page itself is fixture | No | Covered by F-AI-003 in spirit |

## What we did not assess

- Runtime behaviour of any link. Every finding is from code. The RUN workstream should confirm F-AI-001, F-AI-002, F-AI-003 and the empty-checklist case in F-AI-011 on the H2 stack.
- Matcher quality on real RFP text. We did not run it, and the confidential packs are out of bounds. Precision of the strong band is unmeasured, as the design rationale already admits.
- The Oracle profile.

## Separation of fact, requirement and opinion

- Observed fact: everything cited with file and line.
- Documented requirement: the design docs, seed policy purposes and scope items quoted in each finding's `source_requirement`.
- Heuristic opinion: severities, the automation levels, and our view that the formal-bid chain is the base to build AI on.
- Assumption: that the quick-room track is meant for real prospects in this release (the design doc's section 5 says Track 1 comes first). If the product owner treats the quick room as demo-only for this release, F-AI-001, F-AI-003 and F-AI-010 drop to "label it honestly", not "build it".
