# 09 Strategic vision alignment

Assessment only. Baseline master at commit 6c2a495, read on 10-Dec-2026. Sources: the BIZ, ROOM, AI and PER workstreams, the challenge, and runtime checks on an isolated in-memory H2 copy with synthetic data.

## Summary

- The 7-Dec briefing centres on a quick room: a sales lead enters a prospect, a branded room is drafted in seconds, and the prospect does the work in it. The design team's own trace (design note 03, section 5) recommended building that track first.
- The build went the other way. The formal bid track is the deepest and best governed part of the product. The quick-room track, which the brief made central, is the shallowest. A room made in the studio never becomes a room a prospect can open (UXF-001, UX-BLOCKER, confirmed on H2).
- The prospect-facing room itself is well made: warm second-person copy, server-side role filtering, a publisher that shares only signed-off lines. But it runs on one seeded demo room, and its sandbox, proposal and brand pages do not do what they say (UXF-002, UXF-009, UXF-045).
- The automation in the vision is mostly not present yet. There is no AI in the product today, no MSOCK connection and no Spatial Graph. What is automated is deterministic and, in the formal bid track, well governed.
- We present the inverted depth as an open product decision, not a defect. The build order may have been a deliberate call. Its consequence is that the brief's opening move does not work end to end.

## Sources and how we used them

| Source | Role in this assessment | Read by |
|---|---|---|
| 7-Dec briefing call transcript | Original strategic intent | BIZ (paragraph-level trace in `work/BIZ/requirement_traceability.csv`) |
| Design note 03, persona journeys traced to the brief | The team's own reading of the brief, nine centre items, and the two-track recommendation | BIZ, PER, AI |
| Deal Room 2.0 sample demoed on the call | Experience reference for the prospect room, not a production specification | ROOM (as text) |
| Lakshya deck with the Selatara microsite and Deal Room 2.0 prototypes | Broader sales reimagination vision | Not read in depth by any workstream. We rely on the brief's own summary of the vision (section 2 of the assessment brief) |
| Assessment brief, section 2 objectives and phase 5 checklist | The vision list we check against | All |

Limits on traceability: the assessment brief names 36 journeys (BJ-01 to BJ-36). The challenge found that nobody mapped them, because they were absent from the seed. This document traces to the nine brief items and the phase 5 checklist instead.

## The nine items the brief centres on

From design note 03, section 1, each traced to the briefing transcript.

| # | Brief item | As built | Maturity | Findings and strengths | Current or future |
|---|---|---|---|---|---|
| 1 | Sales lead enters prospect, website, opportunity type, region, what they know and any RFP; a branded room is drafted in seconds | Intake takes two fields and lands on Check and send in four clicks (runtime, H2). It asks engagement type, not opportunity type, and not region. The RFP is a file name. The draft never becomes a guest room | Implemented using mock or simulated data | UXF-001, UXF-028, UXF-059, UXS-043, UXS-085 | Current |
| 2 | The prospect does the work: uploads an RFP, explores journeys for their business, picks features, sets brand colours, chooses infrastructure, gets a proposal with cost, opens a sandbox | All pages except RFP upload exist and load for every granted guest (runtime, H2). Features and hosting save. Brand saves but is not applied. Proposal and sandbox run on fixed data. Only the seeded room exists | Partially implemented | UXF-059, UXF-045, UXF-009, UXF-002, UXF-011, UXS-095 | Current |
| 3 | Sales lead approves; request goes to the sandbox team; a sandbox comes up with only the chosen features, in the prospect's brand; one shared sandbox | A request form and a tidy operations lifecycle exist, with no provisioning by design. The request page is tied to the demo room. The room never reads the request | Partially implemented | UXF-005, UXF-002, UXF-026, UXS-008 | Request: current. Provisioning: not frozen in the brief |
| 4 | Leadership sees prospects, value by country and engagement | Pipeline by stage and value exists. Engagement scores are fixtures. The BU head has no menu entry to the leadership pages | Partially implemented | UXF-006, UXF-017 | Current |
| 5 | Sales leads learn through an LMS link; roles and an audit log | Roles and an insert-only audit log are strong. The LMS link is Wave 3; a playbooks page exists | Roles and audit: implemented. LMS: documented, not implemented | UXS-007, UXS-068, UXF-093 | LMS future |
| 6 | Room and spatial-graph templates from a fixed set; three BRDs drafted from proposal samples | Four room templates hard-coded. No spatial-graph templates. No BRDs (Wave 2) | Partially implemented / documented only | UXF-022, UXF-110 | Templates current; graph W3; BRDs W2 |
| 7 | A won sandbox becomes the Day 0 environment within 24 hours | Handover baseline exists. Day 0 conversion is Wave 5 and "not now" in the brief | Partially implemented | UXF-058 | Future |
| 8 | Segment is small and mid base-product deals; big custom deals run on a separate track | The separate formal track is the deepest build. The quick track is the shallowest | Partially implemented | UXF-001, see below | Open decision |
| 9 | P0 to P4 run by hand today; a common first step for every sales lead | The ladder exists and follows the corporate stages, fixed in code | Implemented in code, not runtime verified | UXF-022, UXF-023, UXS-011 (see 08_P0_P5_BUSINESS_ALIGNMENT.md) | Current |

## Against the phase 5 checklist

Status words: **Yes** (works for a real deal), **Demo only** (works on the seeded room or on fixed data), **Partial**, **No** (not built), **Future** (planned in a later wave, and correctly not promised).

### Sales empowerment

| Intent | Status | Evidence |
|---|---|---|
| Minimal-input prospect creation | Partial | Two fields and four clicks to Check and send on H2 (RUN-CONFIRM). Missing opportunity type and region (UXF-028) |
| Automatic prospect research | No | No research agent. SC-C02 is a later item |
| Automated extraction of website branding | Partial, and mislabelled | Colours come from a hash of the domain. The server does fetch the site's theme colour and title for the preview, while the page says we do not crawl (UXF-057). The brand guard says colours were "extracted" (UXF-003). The fetch is well guarded against private addresses (UXS-009) |
| Product and template recommendations | No | Four fixed templates, no recommendation (UXF-022) |
| Automatic room draft generation | Demo only | A draft is created from a template but never becomes a guest room (UXF-001) |
| Preview and approval | Partial | Named approval by the final approver works and the demo notice is honest (UXS-085). Guard checks report pass for checks that never ran (UXF-003) |
| Secure publication and invitation | Demo only | The invite flow previews the email and shows the link once (UXS-081), for the seeded room only. In the production build an invite link cannot open the room (UXF-012, environment-dependent, not runtime verified) |
| Self-service product knowledge | No for the sales lead | The sales lead has no knowledge entry in the menu (runtime, H2; UXF-007) |
| Less dependence on presales and architects | Not established | No usage data; no user testing |
| LMS or enablement integration | Future | Wave 3 |

### Prospect empowerment

| Intent | Status | Evidence |
|---|---|---|
| Personalised welcome | Yes for the seeded room | Home greets by first name, shows what we heard, the team and role-tagged cards (UXS-018). Other rooms inherit the demo room's content (UXF-010, confirmed on H2) |
| Relevant business context | Partial | No "why now", commitment line or stage tracker on home (UXF-075, an enhancement) |
| Journeys for their type of business | Partial | Journeys come from seeded room parts; no opportunity type on the quick room (UXF-028) |
| Capability exploration | Demo only | The capability map page (DR-ROOM-03) runs on the room document, outside the approved snapshot (UXF-031) |
| RFP upload when relevant | No | UXF-059 |
| Flexible feature selection | Yes for the seeded room | Dependency rule with a plain refusal, versioned saves, assisted mode audited. Selection is not frozen on acceptance (UXF-009) |
| Brand Studio | Partial | Saves and previews; nothing else reads the colours (UXF-045) |
| Infrastructure configuration | Demo only | Live estimate from constants; UK regions, regulator and currency only (UXF-030, UXF-055) |
| Proposal review | Demo only | Priced live from hard-coded rates; accepted figures change afterwards (UXF-009, observed on H2) |
| Mutual action planning | Yes for the seeded room | Plan page works; overdue is honest about us and polite to the client (UXS-031) |
| Document collaboration | Demo only | Downloads are short text stubs (UXF-011); the NDA is accepted by typing any name with one click (UXF-033) |
| Questions and answers | Yes for the seeded room | Team visibility stated, retries safe (UXS-033) |
| Sandbox access | Demo only | Always "ready, 100 percent" (UXF-002, observed on H2); launch opens nothing (UXF-011) |

### Automation

| Intent | Status | Evidence |
|---|---|---|
| Requirement extraction | Yes for formal bids, No for quick rooms | RFP import reconciles counts per section (UXS-077, UXS-082). Quick rooms have no requirement mapping (UXF-059) |
| MSOCK-grounded capability mapping | No | MSOCK is a selectable value with nothing behind it (UXF-110) |
| Fitment and gap identification | Yes, deterministic | The library matcher states its basis and leaves gaps blank (UXS-071). Its explanations are generic and partly over-claim (UXF-056) |
| Automated Spatial Graph | Future | Not built; planned W3 (UXF-110) |
| Functional, technical and commercial proposal artefacts | Partial | A desk proposal exists but never reaches the room (UXF-009). The three BRDs are Wave 2 |
| Scope-driven demonstrations | No | Journeys curated in the studio do not feed rooms |
| Sandbox configuration from selected features | No | Features travel as display names; nothing is provisioned, by design (UXS-008) |
| Background orchestration, progress and failure recovery | No for prospects | The room's sandbox progress bar is not driven by anything (UXF-002). The studio's operations lifecycle has fail and retry steps, worked by hand |

The full link-by-link view is in 33_AUTOMATION_VALUE_CHAIN_ASSESSMENT.md.

## The quick-room track is the shallowest, and the brief made it central

What the sources say:
- The briefing puts the sales lead's minimal-input room and the prospect's self-service at the centre (brief items 1 to 3).
- Design note 03, section 2, records the team's own drift: "We made the formal-RFP workbench (200 to 2,500 lines) the first build. The brief's segment is small and mid base-product deals, and big formal bids are a separate track." Section 5 recommends that the first slice become the quick-room track.

What the build shows:

| Measure | Quick-room track | Formal bid track |
|---|---|---|
| Value chain links that carry it (`work/AI/value_chain.csv`) | Intake level 1, sandbox level 1, sizing level 2 on constants, room proposal level 2 with no hand-off | Requirement mapping level 2 with a strong hand-off, fitment level 3 |
| End-to-end at runtime | Ends at Check and send. No prospect can open the new room (UXF-001, confirmed) | RFP import to first approved answer completed on a synthetic three-line file (RUN-CONFIRM J-RC-01). Bid readiness to submission completed (J-RC-02) |
| Records | Lead, room, proposal and sandbox each held separately (TH-01) | One bid record with lines, approvals and a locked submission (UXS-004) |
| Governance | Guard checks self-attested (UXF-003); price never approved (UXF-009) | Four eyes, approval lost on change, publisher shares only signed lines (UXS-073, UXS-013) |

Why this matters: the brief's segment is small and mid deals, where speed to a credible room is the whole point. Today a sales lead can draft a room in seconds and then cannot send it. The formal track is valuable and should be kept as the base; it is simply not the brief's opening move.

How to read it: the register treats this as a decision for the product owner, which track is the current release. If the quick room is demo-only for this release, UXF-001, UXF-002 and UXF-017 become "label it honestly", not "build it". If the quick room is the release, TH-01 is the first piece of work, because one data decision (a single deal record shared by the ladder, the room, the proposal and the sandbox) unblocks most of its serious findings.

## Against the original Deal Room prototype

The Deal Room 2.0 sample is an experience reference. ROOM compared it page by page.

| Area | Prototype | As built | Read |
|---|---|---|---|
| Brand | Themes the whole room in the prospect's brand | Brand page saves colours that nothing reads (UXF-045) | Weaker |
| Home | Six-step stage tracker | No tracker, no "why now" (UXF-075) | Weaker, enhancement |
| RFP | Prospect uploads their RFP | Not built (UXF-059) | Weaker |
| Proposal | Prospect submits; Intellect approval follows; acceptance "subject to contract" | One-click accept, no approval step on price, no subject-to-contract wording (UXF-009, UXF-033) | Weaker |
| Sandbox | Shows set-up progress | Always ready (UXF-002) | Weaker on honesty |
| Answers | Source document beside each answer | Signed text only; sources deliberately held back from guests (UXS-025) | Different by design |
| Requirement governance | Simulated data | Allowlist publisher, other-client names held back, internals never leave (UXS-025, UXS-013) | Stronger |
| Guest copy and refusals | Not a focus | Second-person guest copy enforced by a test (UXS-027); invite refusals routine and named (UXS-028) | Stronger |
| Concurrency | Not a focus | Versioned writes with a kind reload message (UXS-029) | Stronger |
| Access control | Simulated | Separate guest and staff APIs, every guest call checked on the server (UXS-026) | Stronger |

So the build kept the prototype's shape and added real governance underneath. It lost the prototype's sense that the room belongs to the prospect (their brand, their RFP, their tracker) and the honest approval step on price.

## Where the build adds to the brief, and is better

Design note 03 lists additions the team judged better than the brief. The evidence supports them:

| Addition | Evidence |
|---|---|
| P0 to P5 with gates | The ladder follows the corporate stages and the P3 rule exactly (UXS-011, UXS-012) |
| Named approval before anything reaches a prospect | Real for room publish and bid submission (UXS-080); not yet for price (UXF-009) |
| Cited claims and the fit scale in the bank's own codes | Matcher basis and source shown (UXS-071); publisher maps to the bank's codes (UXS-072) |
| Answer library and name scrub | Publisher holds back lines naming another client (UXS-025) |
| Engagement scoring, with a privacy caution | The score is built; the caution (scanner filter, consent, topic-and-role view) is not, and the scores are fixtures (UXF-017) |

## Strategic boundaries

The brief asks us not to treat future aspirations as current defects.

| Capability | Wave or status | Does the UI promise it? |
|---|---|---|
| Day 0 conversion | Wave 5, "not now" in the brief | No |
| LMS link | Wave 3 | No |
| Three BRDs | Wave 2 | No |
| Spatial Graph | W3 | No. Guest copy deliberately keeps the term off guest pages |
| Multi-product rooms, partner portal | Wave 4 | No |
| Existing client pages (DR-ROOM-14, DR-ROOM-15) | Wave 5 | No |
| MSOCK knowledge source | Not wired | Yes. The admin page offers it as a selectable source (UXF-110) |
| Developer kit for the prospect's IT evaluator | Wave 3 | Partly. The Functional page lists "Get keys" as if it works; the persona cannot sign in to it (UXF-020, UXF-071, UXF-101) |
| Real sandbox provisioning | Out of scope by design | Partly. Operations says so plainly (UXS-008); the room says ready (UXF-002) |

Only the last three cross the line between honest future and present promise.

## Recommendations (ours, not documented requirements)

1. Decide which track is the current release. Everything else in this document depends on it.
2. If it is the quick room, start with the single deal record (TH-01), and ship the demo-content fix (UXF-010) inside the room-creation fix, as the challenge warned: fixing creation first would expose the demo prospect's content to new prospects.
3. Whatever the decision, make every stand-in say what it is. The leadership page already does this well: "Signals use room activity and are a prompt for a conversation, not a forecast." The room's sandbox, proposal and downloads need the same honesty now.
4. Keep the formal bid chain as the base for any future AI drafter. Do not rebuild it.

## What was not tested

- No human user testing. Nothing here measures whether a sales lead finds the quick room fast, or whether a prospect finds the room useful.
- The Lakshya deck and the Selatara prototype were not read in depth.
- The brief's 36 journeys were not mapped.
- The five-minute room-draft target in the brief was not measured: the runtime run counted clicks and fields but did not time the journey end to end.
- Runtime was on an isolated H2 copy with synthetic data. Oracle was not exercised; only a static comparison exists (`work/TECH/environment_equivalence.csv`).
- The production build was not run, so UXF-012 rests on code.
