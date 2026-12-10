# INT: internal productivity in the studio

Workstream INT. Static analysis only, baseline commit 6c2a495 on master. We read code, design documents and seeds. We ran no build, test, server or browser, so nothing here is runtime verified. Confidence is Medium unless stated: conclusive in code, not reproduced.

Scope: the daily work of the sales lead (SEL), bid manager (BID), functional and technical leads (FNL, TEC), product reviewer (PRV), commercial and deal desk (COM, CMO), legal (LEG), sizing (SIZ), final approver (FAP), BU head (BUH), product line owner group (PLA, CED, PLP, SBO, RGO), and platform admins (ADM, SEC, SOP, OPS).

## What we read

- Design intent: `design/01_strategy.md`, `02_architecture.md`, `03_persona_journeys.md`, `04_design_rationale.md`.
- Seeds: personas, screens, journeys, events and scope items in `work/seed_*.csv`.
- Studio code: routes, shell, Home, workbench and bulk accept, bid set-up, bid workbench extras, submission, pursuit, commercial, sandbox, admin (dedicated and generic pages), knowledge workspace, library, meetings.
- API: commercial, bid workbench extras, pursuit, knowledge, sandbox, admin governance, library promotion, and the list seeds in `app/db/migration`.

## The shape of the studio for internal users

Every policy screen is routed to a real component (`app.routes.ts:45-117`). There are no placeholder pages left in the studio. But the screens come in two tiers.

1. **House-standard screens.** The workbench, bid set-up, RFP import, scale mapping, submission, meetings, room access, the answer and proof libraries, and the dedicated admin pages (People and access, Lists, Owner groups, Product lines). These use shared wc-ui parts, translated text, record ids in the address, reasons on disabled buttons, version-clash handling and written design notes in their headers.
2. **Breadth screens.** The bid workbench extras (cockpit, expert queries, pre-bid, kit, deliverables, clarifications), most of pursuit and commercial, enablement, and two generic components that serve 18 screens (the knowledge workspace for DS-KNW-01 to 14 except 06, 07, 13, and the admin workspace for DS-ADM-04 to 10). These are thinner: English only, placeholder-only inputs, first record preselected, few links.

The biggest productivity issues sit at the seams between screens, not inside the best screens.

## Findings in brief

| ID | Finding | Severity |
|---|---|---|
| F-INT-001 | No My work strip and no notifications. Approvers have no queue. | UX-HIGH |
| F-INT-003 | Deal and room context is lost between screens; most open on the first record. An approver can act on the wrong room. | UX-HIGH |
| F-INT-004 | Discount authority is set in three places; only the hard-coded one is used. | UX-HIGH |
| F-INT-008 | Ask an expert is cut off from the line: retyped entry, no write-back, a promote box that goes nowhere. | UX-HIGH |
| F-INT-011 | Lists and the product line registry do not drive the screens that use them. A new line cannot be curated. | UX-HIGH |
| F-INT-002 | "Send chase reminder" only logs. | UX-MEDIUM |
| F-INT-005 | Discounts above the BU limit stay pending with no exit for the requester. | UX-MEDIUM |
| F-INT-006 | Nine approval points, at least five patterns. The shared decision panel is used once. | UX-MEDIUM |
| F-INT-007 | Bulk accept undo can expire while Undo is on screen; tab close drops the accept silently. | UX-MEDIUM |
| F-INT-009 | Large bids: no find, no section filter, "mine" not kept in the link. | UX-MEDIUM |
| F-INT-010 | Bid cockpit has no drill-through. | UX-MEDIUM |
| F-INT-012 | Generic knowledge and admin pages: placeholder-only fields, hidden defaults, a simulated upload, the line resets per screen. | UX-MEDIUM |
| F-INT-013 | Read screens are hidden from the menu and almost never linked. | UX-MEDIUM |

Full detail, evidence and acceptance criteria are in `findings.json`.

## Notes per area

### Home, queues and notifications

Observed. Home is a menu of the person's Work and Review screens with one line of purpose each (`home.page.ts:12-16`). Its own comment says it will be replaced by each persona's start page. The shell sets `showNotifications`, `showSearch` and `showAssistant` to false (`shell-layout.component.html:9-12`).

Documented. 02_architecture decision 1 puts a My work strip on Home. EV-BID-05 sends line.assigned to "Notifications (My work)". SC-A16, the notification engine, is in W1 Foundation.

Opinion. This is the largest single productivity gap for approvers. A proportionate first step does not need the engine: the server already returns, per record, whether this person may approve it. A read-only "Waiting for you" list on Home would cover FAP, BUH, PRV, PLP and SEC.

Related. The bid cockpit's "Send chase reminder" writes a log row and an audit event and nothing else (`BidWorkbenchExtService.java:127-137`). The label promises delivery.

### Record context across screens

Observed. The bid console is consistent: every screen reads `?bid=`, and without one shows a bid picker ("we never guess", `expert-queries.page.ts:91-95`). The workbench also keeps lane, line and view in the address. That is a real strength.

The deal and room screens are not consistent. Room changes, discounts, proposal builder, proposal versions, sandbox queue and lifetime, buying team, bid decision and handover each select their first record. Check and send links to Room changes and Room access without the room id (`studio-review.page.html:28-31`), and Room access then opens its own first room. Opportunity links to Bid decision and Close without the opportunity (`opportunity.page.html:119-122`).

Opinion. For the sales lead this means re-picking the same deal many times a day. For the final approver it is an error-prevention risk: following "versions" from the room in review can land on another room with its own draft version and an enabled Approve button.

### Approvals

Observed patterns:

| Approval | Note on approve | Return path | Disabled reason shown | Four-eyes shown |
|---|---|---|---|---|
| Requirement line (DS-BID-04) | No | Yes, note required | Yes | Yes, names the signer |
| Grant request (DS-ADM-01) | Optional, dialog | Reject, note required | Yes | Yes, sentence |
| Discount (DS-DSK-03) | Required, 4 characters | Reject, note required | No | No |
| Room publish (DS-STU-02) | No | Yes, note required | No | No |
| Room version (DS-STU-03) | No | None (no API) | No | No |
| Release diff (DS-KNW-03) | No, one click | None | No | No |
| Submission (DS-BID-11) | Shared decision panel | Yes | Yes | Yes |

Documented. SC-D11 "One approval rule and its reasons". 04_design_rationale line 126: a named person approves, the author cannot approve their own edit.

Opinion. Approvers such as the BU head and final approver use several of these. A single pattern, built from the existing `WcDecisionPanel` in wc-ui, would let them build one habit and would make every decision carry a reason where policy needs one.

Discount authority deserves its own note. Routing uses constants (5, 12, 18, 28, GBP) in `CommercialService.java:34-35` and `:407`. The price book has its own limit fields, which the commercial owner edits and the BU head approves, but routing never reads them. The approval chain designer stores free text that no service reads. The screen text repeats the constants. So three places look like they configure the same thing and two of them do nothing. Above the BU limit, requests wait for an executive chain that cannot be configured, and the requester cannot withdraw.

### The workbench and bulk accept

Strengths. Bulk accept is bounded by a clear policy: only your own strong Standard or Configure lines with no flags (`workbench.model.ts:264-279`). It reports what it held back, lets you spot-check a line first, sends one call and reports each refusal on its own. Four-eyes is explained by naming who signs instead. Version clashes reload and say so. This matches 02_architecture decision 4 closely.

Defect. The accept is held for a fixed 10 seconds, but the Undo toast pauses while hovered or focused and can queue behind earlier toasts. Undo can therefore answer "too late" while it is still on screen. Closing the tab inside the window drops the accept without a prompt. Both are fixed by sending when the toast closes and warning before unload.

Gap. There is no find by reference and no section filter. The strategy asks for the lead's view to be "filtered to their sections" and names 2,268-line responses. Lanes are the right primary model; a filter and a find box are the proportionate addition. Saved views can wait.

Gap. A line with no source has no "send to an expert" action. On Ask an expert, the lead types the line ref and the expert's name. The answer is not written back. The "promote to library" box sets a flag the promotion queue never reads.

### Bid cockpit and bid extras

The cockpit shows the right numbers (readiness, approved lines, open expert and pre-bid questions, kit parts, section flags) but none is a link. There are no links at all on the bid-extras pages. Chasing is one section at a time.

### Admin and configuration

Strengths. People and access keeps people, requests and the quarterly review on one page with tabs, so the four-eyes pair works in one place, and the header records the rejected alternative. Lists explain impact with a "used by" count, keep retired values readable, and say why fixed lists cannot change.

Gaps. Settings exist that the product does not read:
- Outcome reasons on Lists differ from the fixed set the close-deal screen and service use, and "Deal Lost" is preselected.
- The Knowledge studio offers three product lines fixed in code, so a line registered on Product lines never appears there. This blocks UJ-B01 to UJ-B13 for a new line through the UI.
- A second list store sits behind unreachable cases in the generic admin page.

The generic admin and knowledge pages use placeholder-only inputs, free-text codes (approval steps typed as "COM -> BUH -> FAP"), and defaults the person never sees. The knowledge upload records a typed file name and typed row counts; it reads no file. Switching product line is not kept in the address, so the line resets on each of the 11 knowledge screens even though `?productLine=` is already read on load.

The readiness check is a good design: each gap links to the screen that fixes it, carrying the line, or names the owner. The "Run readiness check" button is redundant, because the service computes the checks on every view (`KnowledgeService.java:239-245`).

Access review is one Keep click per grant. A "keep all remaining" with one confirm is reasonable for large estates, with removals still one at a time and security still confirming.

### Read screens

The policy grants 74 Read screens in the studio. By design they are not in the rail or Home and "open from the record". The sales lead's record screens link to very few of them, so grants such as "SEL: see whether the bid is on track" (DS-BID-08) or "see when your prospect's sandbox expires" (DS-SBX-03) have no in-app path.

## Owned registers

- `simplification_register.csv`: 14 proposals (eliminate 4, automate 4, prepopulate 2, consolidate 3, defer 1). Each is tied to evidence and a disposition. We kept them small: no new modules, mostly links, prefills and removal of dead paths.
- `config_vs_standard.csv`: 18 settings or behaviours. Our general rule:
  - Commercial facts are configurable per product line: limits, margin floor, currency, implementation weeks, sandbox caps, hosting options.
  - Organisational facts are configurable per business unit: escalation approver, outcome reasons, guest link maximum.
  - Safety and governance rules are standardised: bulk accept policy, four-eyes, the undo behaviour, the shape of approval chains, the stage ladder.
  - Registry data (product lines) is not a setting at all.

## What we did not assess

- Runtime behaviour, timings and screen rendering. The RUN workstream covers those.
- Accessibility detail of the generic pages (placeholder-only labels are noted only as friction). DSY and A11Y cover these.
- The deal-room side. ROOM covers it.
- Meetings and actions screens in depth. They look house-standard on a read-through; we raised nothing.
- Known placeholders from METHOD.md. We touched only the ones that bear on our findings: the executive chain message is honest, and the SBX-02 failure note was not reviewed.

## Questions for the product owner

See `questions.json`:
- Who owns discount authority?
- Executive escalation or a cap at the BU limit?
- Approval for pick-list edits, or apply at once with audit?
- Ship a "Waiting for you" block before the notification engine?
