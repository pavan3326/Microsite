# Deal Studio: journeys by persona, traced to the brief

A working check for the design team: are we building what was asked, and where have we added to it or drifted?
Sources:
- **R:** the 7-Dec briefing call.
- **DR:** the Deal Room 2.0 sample demoed on that call.
- **E:** our evidence from five pursuit packs and the research.

Status:
- **Covered:** in the concept page and the design so far.
- **Thin:** mentioned, but not designed.
- **Missing:** not in our design.

## 1. What the brief actually centres on

1. A salesperson enters a prospect: name, website, opportunity type, region, what they know, and the RFP if there is one. A private, branded microsite is generated in seconds. (R)
2. **The prospect does the work in the room.** They upload an RFP, explore journeys for their type of business, pick features ("try it now"), set brand colours, choose infrastructure, get a proposal with cost, and open a sandbox. (R, DR)
3. The salesperson approves. A request goes to the sandbox team, and a sandbox comes up with only the chosen features, in the prospect's brand. It is one shared sandbox, with each room as an entity. (R)
4. Leadership sees prospects, value by country and engagement, so sellers know who to call. (R, DR)
5. Sellers learn through an LMS link, so they don't wait on architects. There are roles and an audit log. (R)
6. Spatial-graph and room templates come from a fixed set, chosen at generation. Three BRDs (functional, technical, commercial) are drafted from proposal samples. (R)
7. Later, a won deal's sandbox becomes the Day 0 environment within 24 hours: onboard in two weeks, live in six, with no changes. (R)
8. The segment is small and mid deals, around 400 to 500K, on the base product. Big custom deals stop after the sandbox or proposal and run on a separate track. (R)
9. P0 to P4 is run by hand in a spreadsheet today, and the playbook is the common first step for every seller. (R)

## 2. Where we stand against it

| | Finding |
|---|---|
| Kept | Items 1, 3, 4, 5 and 7 are on the concept page and in the architecture. |
| Drifted | **The first slice.** We made the formal-RFP workbench (200 to 2,500 lines) the first build. The brief's segment is small and mid base-product deals, and big formal bids are a separate track. The workbench is valuable, but it is the formal-bid track, not the brief's opening move. |
| Drifted | **The prospect as an active participant.** In the brief and the demo, the prospect configures: features, brand, infrastructure, cost. Our room design leaned toward "seller composes, buyer reads". |
| Thin | Templates (item 6), the three BRDs, "who is in your team" by region, and the "why now" and campaign messages. |
| Added, and better | P0 to P5 with gates (item 9 asks for exactly this); named approval before anything reaches a prospect; cited claims; the fit scale in the bank's own codes with cost shown; the answer library and name scrub; one room that becomes the delivery room. |
| Added, with a caution | Engagement scoring per person. Bank mail scanners open links automatically, and tracking named individuals has privacy limits. We keep the score, but filter out scanners, show interest by topic and role, and record consent. |

## 3. The shape we recommend

Two tracks on one platform, sharing the room, library, sandbox and approvals.

- **Track 1, Quick room (the brief, built first).** Small and mid deals. Seller intake, generated room, prospect self-serve configuration, seller approval, sandbox, engagement, and Day 0 later.
- **Track 2, Formal bid (from the pursuit packs).** Large RFPs. The fit workbench, kit assembly and bid cockpit. Its output feeds the same room's RFP view.

The workbench options being built now belong to Track 2. A light version of the same fit view (an uploaded RFP becomes a matrix) is the RFP block inside Track 1.

## 4. Journeys by persona

Slice: **1** = first build (Track 1 core), **2** = next, **F** = formal-bid track, **L** = later.

### Salesperson (primary user in the brief)
| # | Journey | Steps | Source | Status | Slice |
|---|---|---|---|---|---|
| S1 | Create a room in minutes | Enter prospect, website, type, region, needs, optional RFP, template. Studio reads the website and drafts the room. Review, approve, send expiring credentials | R, DR | Covered | 1 |
| S2 | Work the deal | See who is engaged and on what, get a suggested next step, answer questions, move the P stage | R, DR, E | Covered | 1 |
| S3 | Request the sandbox | Prospect's choices become the scope. Approve, send the request to the sandbox team, get "ready" with the URL | R | Covered | 1 |
| S4 | Run a session with the prospect | Configure features, brand and infrastructure live in a meeting, on the prospect's behalf | E (rooms are often not opened by buyers) | Missing | 1 |
| S5 | Manage access | Extend, expire or reissue credentials, add the prospect's colleagues | R, DR | Thin | 1 |
| S6 | Learn without waiting on an architect | Open the LMS module for this product from the room | R | Thin | 2 |
| S7 | Hand over a win | Accepted scope becomes the Day 0 baseline, and the sandbox is converted | R | Covered | L |

### Prospect business evaluator or sponsor
| # | Journey | Steps | Source | Status | Slice |
|---|---|---|---|---|---|
| P1 | First visit | Sign in, see a greeting in their own brand, our understanding, our commitment, why now, the plan and the team | R, DR | Covered | 1 |
| P2 | See journeys for our business | Journeys change with opportunity type (trust, private banking, retail, Islamic) | R | Covered | 1 |
| P3 | Share our RFP | Upload the RFP, see it analysed: requirements, fit, and what goes beyond it | R, DR | Covered (light) | 1 |
| P4 | Pick what we want, and try it | Select features, see the scope update, "try it now" | R | Thin | 1 |
| P5 | See it in our brand | Brand studio: primary and secondary colours, carried into the sandbox | R, DR | Covered | 1 |
| P6 | Use the sandbox | Open the sandbox with demo personas and guided tours, starting from a requirement ("show me") | R, DR, E | Covered | 1 |
| P7 | Review the proposal and decide | Proposal with scope, infrastructure, commercials, plan and assumptions. Ask questions, request changes, accept | R, DR | Covered | 1 |
| P8 | Share inside the bank | Invite colleagues by role. Each lands on what they care about | E | Missing | 2 |

### Prospect IT and security
| # | Journey | Steps | Source | Status | Slice |
|---|---|---|---|---|---|
| T1 | Choose the infrastructure | Hosting, region and regulation, database, scale, resilience, environments, with an estimated cost. Upload the technical RFP | R, DR | Covered | 1 |
| T2 | Check it is safe | Architecture, security answers, data residency, and a security documents pack | DR, E | Thin | 2 |

### Sandbox and platform team
| # | Journey | Steps | Source | Status | Slice |
|---|---|---|---|---|---|
| O1 | Fulfil a sandbox request | Request arrives with features and brand. Create the entity in the shared sandbox, load data, mark ready | R, DR | Covered | 1 (by request) |
| O2 | Reclaim and extend | Expire idle sandboxes, extend on request | DR | Covered | 2 |
| O3 | Convert to Day 0 | Ship the won sandbox to the client's cloud within 24 hours | R | Covered | L |

### BU or country head
| # | Journey | Steps | Source | Status | Slice |
|---|---|---|---|---|---|
| B1 | See the pipeline | Prospects, value, stage and country, plus who is engaged and what needs attention | R, DR | Covered | 1 |
| B2 | Approve exceptions | Discounts over the limit, non-standard scope | DR | Covered | 2 |

### Presales and solution architect
| # | Journey | Steps | Source | Status | Slice |
|---|---|---|---|---|---|
| A1 | Sharpen the RFP analysis | Correct the generated fit before the prospect sees it | R, E | Covered | 1 (light) |
| A2 | Answer a formal bid | Full workbench: lines, fit in the bank's codes, cost and promise view, kit, submission check | E | Being designed | F |
| A3 | Draft the three BRDs | Functional, technical and commercial BRDs from samples, with placeholders | R | Thin | 2 |

### Deal desk
| # | Journey | Steps | Source | Status | Slice |
|---|---|---|---|---|---|
| D1 | Price and approve | Price book, discount rules, approve the proposal | DR | Covered | 2 |

### Product line owner group (prerequisite: nothing generates without it)
A room can only be generated for a product line that has been set up. Each product line has an **owner group**, not one person, and the group's roles split the work:

| Role in the group | Owns | Typical person |
|---|---|---|
| Product line admin | The setup as a whole, membership of the group, readiness | Product owner for the line |
| Content editor | Journeys, features, answers, media, uploads | Product manager or presales lead |
| Approver | Publishing a new version of the line's content to sellers | Product head |
| Commercial owner | Price book, licence model, discount rules | Deal desk for the line |
| Sandbox owner | Mapping features to sandbox flags, demo personas, data sets | Platform team |
| Regional owner | "Your team" by region, region-only content and rules | Regional sales operations |

What the group configures or uploads, per product line:

| # | Area | What goes in | How it arrives |
|---|---|---|---|
| 1 | Registration | Name, business unit, regions, opportunity types (trust, private banking, retail, Islamic), owner group | Form |
| 2 | Product knowledge | Capabilities, journeys, features and agents for each release | Connected to the line's MSOCK and refreshed each release. The MSOCK is generated from code, so it is never edited here. Sales-facing curation (hide, rename, add media) sits in the studio as a layer on top. A line without an MSOCK yet uses a standard upload template instead |
| 3 | Journeys by opportunity type | Which journeys show for each type, in what order, with screens, short videos, flow pictures, and "show me" links into the sandbox | Picked from the knowledge, with media uploaded |
| 4 | Feature catalogue | What a prospect can pick, groups, dependencies (A needs B), the matching sandbox flag, price effect | Picked from the knowledge, then curated |
| 5 | Answer and security library | Standard answers, security and privacy answers, each with an owner and a review date | Upload of past responses, then curated |
| 6 | Proof library | References and case studies (with client consent recorded), awards | Upload |
| 7 | Commercials | Price book, licence models, implementation estimates, discount limits | Upload or form, by the commercial owner |
| 8 | Infrastructure and sizing | Hosting options, regions, sizing template, cost rules | Upload of the sizing template, plus a form |
| 9 | Templates | Room templates, spatial-graph templates (a fixed set), proposal and BRD templates, the standard commitment lines | Upload, approved by the approver |
| 10 | Sandbox mapping | Which sandbox, demo personas, data sets, feature flags | Sandbox owner |
| 11 | Team by region | Who appears as "your Intellect team" in each region | Regional owner |
| 12 | Learning | LMS links per product and journey | Form |

Shared across all lines and owned centrally: Intellect company profile, certifications, financials, delivery governance and CVs (the standard annexures).

Rules for every area: changes go draft, then approved, then published as a version. Every change is audited. Settings follow the scope ladder (global, business unit, product line, region, opportunity type, template, room). The line shows a **readiness check**, and sellers can only generate rooms for it once the minimum set is in place (registration, knowledge, journeys, features, commercials, sandbox mapping). A **preview** shows a sample room for the line before anything is published.

| # | Journey | Steps | Source | Status | Slice |
|---|---|---|---|---|---|
| K0 | Set up a product line | Studio admin registers the line and names the owner group. The group connects knowledge, curates journeys and features, loads libraries, maps the sandbox, previews a sample room, passes the readiness check, publishes | R (journeys by type, features, templates), E | Thin: concept only, no screens | **1** |
| K1 | Keep product knowledge current | A new release arrives. The studio shows what changed (new, changed, retired features and journeys), and which answers and rooms are affected. The group reviews and publishes | R, E | Covered | **1** |
| K2 | Manage templates | Room, spatial-graph, proposal and BRD templates, a fixed set to pick from | R | Thin | 2 |
| K3 | Curate the answer library | Approve, merge duplicates, retire stale answers, scrub client names | E | Covered | 2 (F for the formal track) |

### Administrator
| # | Journey | Steps | Source | Status | Slice |
|---|---|---|---|---|---|
| M1 | Users, roles, audit | Add users, set roles, read the audit log | R, DR | Covered | 1 |
| M2 | Regions and teams | Who appears as "your team" for each region | R | Thin | 2 |

## 5. What changes in our plan if we agree

1. The first slice becomes Track 1: K0 and K1 for the pilot product line first, then S1 to S5, P1 to P7, T1, O1, B1, A1 and M1.
2. The workbench options carry on as the formal-bid track. Their fit view becomes the light RFP block in Track 1.
3. The next design pass covers the four hardest screens of Track 1: the seller intake and generated-room review (S1), the prospect room home and feature selection (P1, P4), the seller's engagement view (S2, B1), and the sandbox request (S3, O1).
