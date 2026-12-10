# BIZ: business alignment

Workstream BIZ. Static analysis only, 10-Dec-2026, baseline master @ 6c2a495. We read files and ran small read-only scripts with `python -I`. No builds, servers, browsers or network calls.

Outputs in this folder: `requirement_traceability.csv` (41 rows), `findings.json` (15), `strengths.json` (7), `questions.json` (5). The two `build_*.py` files only write those outputs.

## 1. What we read

- Briefing pack: the call transcript (docx), the P0 to P5 stage definitions (pptx), the pack README. Client and individual names are left out here on purpose. We did not open the two html decks in depth; the design notes already summarise them and we found no requirement in them that the transcript and design/03 do not carry.
- Design: 01 strategy, 02 architecture, 03 persona journeys, 04 rationale.
- Functional page (docs/Deal_Studio_Functional.html, 9 Dec), parsed to text.
- Scope masters: scope/data/scope_items.py, screen_policy.py, and the seed CSVs.
- Code: studio and deal-room routes, the pursuit, room, commercial, sandbox, engagement, enablement and bid set-up services, and the migrations that seed them.

## 2. What the product is meant to do

From the brief and the design notes, in one paragraph. A sales lead enters a prospect (name, website, opportunity type, region, what they know, any RFP). A private room in the prospect's brand is drafted in seconds from our product knowledge, checked, approved by a named person and sent with an expiring link. The prospect works in the room: sees journeys for their kind of business, shares the RFP, picks features, sets brand colours, chooses hosting, gets a proposal and opens a sandbox with only the chosen features. Leadership sees the pipeline and who is engaged. Later, a won sandbox becomes the Day 0 environment. The segment is small and mid base-product deals; big formal bids run on a separate track (design/03 sections 1 and 3).

Design/03 section 5 recommended that the first build be this quick-room track. The formal bid workbench was to follow as Track 2.

## 3. What we found, in short

Every studio policy screen and twelve room pages now route to a built page. Depth varies a lot.

- The formal bid track is the deepest: real tables, four-eyes rules, a publisher that shares only signed-off lines. This is good work and worth keeping (S-BIZ-003, S-BIZ-004).
- The quick-room track, which is the brief's centre, is the shallowest. A room made in the studio never becomes a room a prospect can open (F-BIZ-001). Its guard checks are canned (F-BIZ-002). The sandbox request and pricing screens are tied to the demo room (F-BIZ-012). The room's sandbox and proposal pages run on fixed data (F-BIZ-010, F-BIZ-011).
- The lead on the P0 to P5 ladder, the bid and the room are three separate records (F-BIZ-005). The stage model does not drive anything downstream.

So depth is inverted against the brief's own priority. We raise that as an open product decision (Q-BIZ-001), not as a defect, because the build order may have been a deliberate call.

## 4. The P0 to P5 stage model against what the studio lets each persona do

Source: the company stage deck (slides 1 to 7) and the Functional page's own stage strip.

| Stage | Company definition (owner, what it needs) | What the studio lets people do | Verdict |
|---|---|---|---|
| P0 Discovery | Marketing, partner or sales originate. Account, contact, topic, source, BU, lead category, line of business | Only SEL can create a lead (DS-SEL-04). MKT runs campaign rooms but cannot raise a lead. A partner registration (DS-PTR-01) does not create one. Line of business is fixed to Private Banking in the form | Partial. F-BIZ-007, F-BIZ-009 |
| P1 Demo | Product heads drive. Category and pillar, scheduled and actual demo dates, type, pain points, how we are better, DDR report | Only SEL edits. One demo date, pillar, pain points, DDR as a tick box. No product-head role | Partial. F-BIZ-007, F-BIZ-009 |
| P2 RFI and qualify | Sales owns. Deal type, close date, revenue, competitor. Qualify button | Matches. "Qualify" label at P2. Bid decision available (SEL recommends, BUH confirms) | Good |
| P3 Proposal and RFP | Can start here. DWP from four factors, 10 to 40. RFP process | Matches the DWP rule exactly and allows starting at P3 (S-BIZ-001). Leaving P3 needs a Bid verdict. But the formal bid (DS-BID-01) cannot be set up from this lead: it reads a different opportunity table | Good rule, broken link. F-BIZ-005 |
| P4 Negotiate | References, SOW, contract, legal. Close date in proportion to the stage | SOW and legal status as free text. Contract papers (DS-DSK-04) and discounts (DS-DSK-03) exist but are not tied to the stage. No close-date rule | Partial. F-BIZ-009 |
| P5 Close | Won or lost with close date, revenue, description; lost reasons | Won or lost (DS-SEL-06) is complete (S-BIZ-002). But "Advance to P5" at P4 skips it and leaves the deal open at P5 | Defect. F-BIZ-008 |
| After the win | Day 0, onboard and grow on the same link | Handover baseline (DS-SEL-08) lists P3, P4 and won deals. Room pages for the existing client (DR-ROOM-14, -15) are not routed. Wave 5 | As planned |

Two cross-cutting points:

- The ladder, its gates and the lost reasons are constants in code. The admin Lists table holds an outcome list with different values from the ones the close action checks (F-BIZ-006).
- The register says the stage should unlock room pages (SC-A20). Nothing does. The room does not know its stage.

## 5. Known placeholders, judged against the original requirement

| Placeholder | Original requirement | Current behaviour | Approved as out of scope? | Release | UI honest? | Critical-journey impact | Production ready? | Alternative path |
|---|---|---|---|---|---|---|---|---|
| Single sign-on | SC-A03, Wave 1, reuse the corporate stack; depends on corporate IT | Demo sign-in page (DS-GLB-00), removed at integration | Yes. Functional page lists it under "what we need from others" with a fallback | Current release dependency | Yes. Sign-in says it is not real security | None for demo; blocks production | No | None needed for pilot on our machines |
| IT evaluator sandbox keys (DS-SBX-04) | SC-F07, Wave 3; keys scoped to the prospect's workspace | Studio page; only a PIT role on a staff account can issue; key not tied to a room; nothing in the room | Wave 3, so not current. Placement in the studio was not approved anywhere we found | Future | Partly. The Functional page lists "Get keys" under the IT evaluator as if it works | None today (Wave 3) | No | OPS could issue keys to a guest by hand. F-BIZ-014 |
| Demo clock "N days old" against 2027-01-11 | Not a requirement; a demo device so overdue items read the same every time | Business date pinned in config and in the room service and studio pages | Not a scope item; a stated demo choice (BusinessDate.java header) | Demo only | Internally yes; prospects see dates computed from it | Low. Room plan dates and "today" are fixed | No: must follow the real clock outside demo | Config switch already exists for the API; the room service and some studio pages hard-code it too |
| SEL-07 past requests | S3: sales lead gets "ready" with the URL | Request page shows only the request just made; the API can list requests | No | Current | Silent | Medium. Sales lead cannot follow a request | No | DS-SBX-03 lifetime (SEL Read). Folded into F-BIZ-012 |
| SBX-02 failure note | O1: fulfil a request | Failure needs a note of 4+ characters; retry offered | n/a | Current | Yes for staff. The room still says ready (F-BIZ-011) | High through F-BIZ-011 | Partly | None for the prospect |
| SEL-03 opens newest room | S4: run a session on the prospect's behalf (design/03 marked it Missing, later added) | Assisted mode opens the newest pursuit room, which is usually a draft no prospect has seen | No | Current | Silent | Medium | No | Room picker on the page. F-BIZ-012 |
| ADM-03 restored order | SC-A05 lists as data | Not assessed at business level | n/a | n/a | n/a | Low | n/a | Defer to INT and RUN |
| MTG-01 201 vs 200 | API contract detail | Not a business question | n/a | n/a | n/a | None | n/a | Defer to TECH |
| LEG/SIZ approve message | Workbench: legal and sizing answer their own lines | Not assessed in depth here | n/a | n/a | n/a | Low | n/a | Defer to INT |
| KNW-07 read-only SEL can pick proof | Policy says SEL Read on Proof; the page comment says a sales lead picks proof for a room | Picking is a write under a Read grant | No decision found | Current | n/a | Low | The product intent (sales lead picks proof) is right; the policy mode should say Work for that action, or picking should live in room composition | Policy change, not UI |
| Knowledge save test ids | Test hooks | No business impact | n/a | n/a | n/a | None | n/a | Defer to TECH |

## 6. Findings (draft ids)

UX-HIGH
- F-BIZ-001 A room made in the studio never becomes a room the prospect can open.
- F-BIZ-002 Pre-publish checks on a new room report pass for checks that never ran.
- F-BIZ-005 Lead, bid and room are three unlinked records.
- F-BIZ-010 The room's proposal shows unapproved prices to every guest, and the sponsor can accept them.
- F-BIZ-011 The room tells every prospect their sandbox is ready, whether or not one exists.
- F-BIZ-012 Sandbox request, pricing and assisted mode are tied to the demo room.

UX-MEDIUM
- F-BIZ-003 Intake does not ask for opportunity type or region.
- F-BIZ-004 Intake notice says we do not read websites, but the server fetches the site.
- F-BIZ-006 Stage ladder, gates, outcome reasons and templates are fixed in code.
- F-BIZ-007 Only the sales lead can create or move a lead.
- F-BIZ-008 Advance to P5 at P4 skips closing details.
- F-BIZ-013 Engagement score is fixed per demo room and ignores the privacy cautions.

UX-LOW
- F-BIZ-009 Stage fields capture part of each gate.
- F-BIZ-014 The prospect developer kit sits in the studio.
- F-BIZ-015 Status pages and the register disagree with the code.

Observed fact, requirement and opinion are kept apart in each finding: `actual` is what the code does, `expected` cites the paragraph, and `ux_principle` is our heuristic.

## 7. Brief items that are future, and correctly so

LMS link (Wave 3), the three BRDs (Wave 2), Day 0 conversion (Wave 5, and "not now" in the brief), multi-product rooms and the partner portal (Wave 4). The UI does not promise these to prospects. They are in the traceability CSV as documented but not implemented, with no finding.

## 8. Limits

- Static only. Nothing here is runtime verified. Where we say "no code creates X" we searched `app/api/src/main/java` and the migrations; a path outside those folders would change the verdict.
- We did not judge visual design, accessibility or performance; other workstreams own those.
- The 10-Dec sweep items that are technical (ADM-03 order, MTG-01 status code, test ids, LEG/SIZ message) are passed to INT, RUN and TECH.
