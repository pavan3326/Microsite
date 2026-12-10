# Deal Studio scope: items to journeys and events

156 scope items, 86 journeys, 84 events. Built from the scope data; do not edit by hand.

## Platform foundation

| Item | What | Journeys | Events |
|---|---|---|---|
| SC-A01 | Scope ladder and organisation set-up | UJ-A01 Stand up the organisation and scope ladder | config.change.drafted, config.version.published |
| SC-A02 | Users, roles and permissions by scope | UJ-A02 Manage users, roles and access | user.provisioned, role.assigned, role.revoked |
| SC-A03 | Workforce single sign-on (OIDC, SAML) | UJ-A02 Manage users, roles and access | user.provisioned |
| SC-A04 | Owner group assignment per product line | UJ-A02 Manage users, roles and access, UJ-B01 Register a product line and its owner group | role.assigned |
| SC-A05 | Metadata and list-of-values maintenance | UJ-A03 Maintain metadata and lists of values | config.change.drafted, config.change.approved, config.version.published |
| SC-A06 | Metadata store (lists, values, scope, version) | UJ-A03 Maintain metadata and lists of values | config.version.published |
| SC-A07 | Workflow and approval chain designer | UJ-A04 Design workflows and approval chains | config.change.drafted, config.version.published |
| SC-A08 | Workflow engine (steps, thresholds, escalation, timeouts) | UJ-A04 Design workflows and approval chains, UJ-C02 Review, approve and publish the room, UJ-D07 Sign off what binds us, UJ-E03 Approve a discount over the limit, UJ-F01 Request a sandbox | room.submitted_for_approval, room.approved, discount.requested, discount.decided, sandbox.requested, sandbox.approved, line.sent_for_signoff |
| SC-A09 | Access and prospect sign-in policy | UJ-A05 Set security, privacy and retention policies | link.expiring, link.expired, config.version.published |
| SC-A10 | Privacy, consent and retention policy | UJ-A05 Set security, privacy and retention policies | data.deleted, config.version.published |
| SC-A11 | Residency packs by region | UJ-A05 Set security, privacy and retention policies, UJ-B09 Maintain infrastructure and sizing | config.version.published |
| SC-A12 | AI governance settings (thresholds, redaction, models) | UJ-A06 Set AI governance | config.version.published |
| SC-A13 | Model gateway (policy, logs, redaction) | UJ-A06 Set AI governance | audit.recorded |
| SC-A14 | Languages and terminology register | UJ-A07 Maintain languages and terminology | config.change.drafted, config.version.published |
| SC-A15 | Notification and communication templates | UJ-A08 Maintain notification and communication templates | config.change.drafted, config.version.published |
| SC-A16 | Notification engine (email, SMS, in-app, digests) | UJ-A08 Maintain notification and communication templates, UJ-C03 Manage the prospect team's access, UJ-C13 Work the deal | prospect.invited, digest.sent, line.assigned, content.review_due |
| SC-A17 | Integration hub and health board | UJ-A09 Connect and monitor integrations | - |
| SC-A18 | Integration layer through iTurmeric | UJ-A09 Connect and monitor integrations | - |
| SC-A19 | Configuration release: versions, impact preview, promotion, rollback | UJ-A10 Release configuration safely | config.change.drafted, config.change.approved, config.version.published, config.version.rolled_back, config.impact.previewed |
| SC-A20 | Sales stage ladder and gate criteria | UJ-A11 Set the sales stage ladder and gates | config.version.published, opportunity.stage.changed |
| SC-A21 | Bank response-scale library | UJ-A12 Maintain bank response scales, UJ-D04 Map the bank's scale | scale.published |
| SC-A22 | Engagement rules and scoring weights | UJ-A13 Set engagement rules and measures | config.version.published, signal.raised |
| SC-A23 | Audit search and evidence export | UJ-A14 Review audit and export evidence | evidence.exported |
| SC-A24 | Immutable audit store (7 years by default) | UJ-A14 Review audit and export evidence | audit.recorded |
| SC-A25 | Shared corporate annexures | UJ-A15 Maintain shared corporate content | content.review_due |

## Product line setup

| Item | What | Journeys | Events |
|---|---|---|---|
| SC-B01 | Product line registry | UJ-B01 Register a product line and its owner group | productline.registered |
| SC-B02 | Knowledge adapter to the MSOCK | UJ-B02 Connect the line's knowledge source, UJ-B03 Take in a new release | msock.release.imported, source.changed |
| SC-B03 | Standard upload template for lines without an MSOCK | UJ-B02 Connect the line's knowledge source | msock.release.imported |
| SC-B04 | Release diff review | UJ-B03 Take in a new release | msock.release.imported, source.changed, productline.version.published |
| SC-B05 | Change impact on answers, lines and rooms | UJ-B03 Take in a new release, UJ-D06 Work the lines | source.changed, line.approval.reset |
| SC-B06 | Journey curation by opportunity type | UJ-B04 Curate journeys by opportunity type | productline.version.published |
| SC-B07 | Feature catalogue curation (groups, dependencies, flags, price effect) | UJ-B05 Curate the feature catalogue | productline.version.published |
| SC-B08 | Answer and security library | UJ-B06 Build and curate the answer and security library, UJ-B14 Keep content fresh | answer.approved, content.review_due |
| SC-B09 | Past-response import, split and scrub | UJ-B06 Build and curate the answer and security library | line.flagged |
| SC-B10 | Proof library with consent and expiry | UJ-B07 Maintain the proof library | proof.consent.expired |
| SC-B11 | Collateral and media assets | UJ-B04 Curate journeys by opportunity type, UJ-B07 Maintain the proof library | - |
| SC-B12 | Price book, pricing models and discount limits per line | UJ-B08 Maintain commercials for the line | config.version.published |
| SC-B13 | Pricing adapter | UJ-B08 Maintain commercials for the line | - |
| SC-B14 | Hosting options and sizing template | UJ-B09 Maintain infrastructure and sizing | config.version.published |
| SC-B15 | Template and page-block library | UJ-B10 Manage templates | template.published |
| SC-B16 | Document templates (proposal, BRDs, SOW, MSA, NDA, technical proposal) | UJ-B10 Manage templates, UJ-E04 Generate the BRDs and contract papers | template.published |
| SC-B17 | Sandbox mapping: flags, demo personas, data packs, lifetime, cost caps | UJ-B11 Map the line to its sandbox | config.version.published |
| SC-B18 | Sandbox adapter (workspace, flags, data, brand, Day 0 export) | UJ-B11 Map the line to its sandbox, UJ-F02 Fulfil a sandbox request, UJ-F06 Convert a won sandbox to Day 0 | sandbox.ready, day0.packaged |
| SC-B19 | Demo adapter (try-it components, guided tours) | UJ-C05 Explore journeys for our business, UJ-C07 Pick features and try them | - |
| SC-B20 | Team by region | UJ-B12 Set the team shown by region | - |
| SC-B21 | Readiness check, persona preview and publish of a line version | UJ-B13 Check readiness, preview and open the line, UJ-B03 Take in a new release | productline.version.published, productline.ready |
| SC-B22 | Library health: expiring, conflicting, unowned, unused | UJ-B14 Keep content fresh, UJ-H03 See what content works | content.review_due, proof.consent.expired |

## Quick room

| Item | What | Journeys | Events |
|---|---|---|---|
| SC-C01 | Intake wizard | UJ-C01 Create a room from intake | room.intake.submitted |
| SC-C02 | Research agent and website reading | UJ-C01 Create a room from intake | room.drafted |
| SC-C03 | Brand reader | UJ-C01 Create a room from intake, UJ-C08 See it in our brand | room.drafted |
| SC-C04 | Rules-based assembly and generation engine | UJ-C01 Create a room from intake | room.intake.submitted, room.drafted |
| SC-C05 | Guardrail checker | UJ-C02 Review, approve and publish the room, UJ-D06 Work the lines | room.guard.failed, line.flagged |
| SC-C06 | Studio review, persona preview and approval | UJ-C02 Review, approve and publish the room, UJ-C15 Update the room | room.guard.failed, room.submitted_for_approval, room.approved |
| SC-C07 | Publisher: snapshot, release pointer, rollback | UJ-C02 Review, approve and publish the room, UJ-C15 Update the room | room.published, room.version.superseded |
| SC-C08 | Page renderer from JSON templates with runtime brand tokens | UJ-C04 First visit to the room, UJ-C08 See it in our brand | - |
| SC-C09 | Buying-team access: invite, extend, expire, reissue | UJ-C03 Manage the prospect team's access | prospect.invited, link.expiring, link.expired |
| SC-C10 | Prospect sign-in (magic link, code, password, MFA, device record) | UJ-C04 First visit to the room | prospect.signed_in |
| SC-C11 | Room home: welcome, understanding, why now, step tracker | UJ-C04 First visit to the room | room.viewed |
| SC-C12 | Journeys and agents pages | UJ-C05 Explore journeys for our business | room.viewed |
| SC-C13 | Spatial graph views | UJ-C05 Explore journeys for our business | room.viewed |
| SC-C14 | Requirements map and fit for the prospect | UJ-C06 Share our RFP and see the fit | room.viewed |
| SC-C15 | Feature selection with presets and dependencies | UJ-C07 Pick features and try them | room.viewed |
| SC-C16 | Brand studio | UJ-C08 See it in our brand | room.viewed |
| SC-C17 | Self-serve infrastructure with a live estimate | UJ-C09 Choose the infrastructure | room.viewed |
| SC-C18 | Document room with NDA gate | UJ-C10 Check it is safe | nda.accepted, room.viewed |
| SC-C19 | Q&A threads and grounded room assistant | UJ-C12 Ask and answer questions | room.question |
| SC-C20 | Deal room assistant | UJ-C12 Ask and answer questions | room.question |
| SC-C21 | Mutual action plan | UJ-C17 Run a mutual action plan | - |
| SC-C22 | Sales lead workspace: needs attention, feed, deals by stage | UJ-C13 Work the deal | signal.raised, opportunity.stage.changed |
| SC-C23 | Assisted mode: configure on the prospect's behalf | UJ-C14 Run a session on the prospect's behalf | room.viewed |
| SC-C24 | Room versions and update | UJ-C15 Update the room | room.published, room.version.superseded, room.retired |
| SC-C25 | Learn link from room and workspace | UJ-C16 Learn without waiting on an architect | - |
| SC-C26 | Lead capture and opportunity record | UJ-C01 Create a room from intake, UJ-D01 Decide to bid | lead.captured, opportunity.stage.changed |

## Formal bid

| Item | What | Journeys | Events |
|---|---|---|---|
| SC-D01 | Bid or no-bid decision and strategy call | UJ-D01 Decide to bid | opportunity.stage.changed |
| SC-D02 | Bid set-up from the tracker template | UJ-D02 Set up the bid | bid.created |
| SC-D03 | RFP import and line split | UJ-D03 Import the RFP and split it into lines | rfp.ingested |
| SC-D04 | RFP extractor | UJ-D03 Import the RFP and split it into lines, UJ-C06 Share our RFP and see the fit | rfp.ingested |
| SC-D05 | Scale mapping for the bid | UJ-D04 Map the bank's scale | scale.published |
| SC-D06 | Fit matcher: match to library, draft from MSOCK, band | UJ-D05 First pass: match, draft and band | line.drafted, line.flagged |
| SC-D07 | First-pass assignment by section | UJ-D05 First pass: match, draft and band | line.assigned |
| SC-D08 | Requirements workbench: lanes, focus line, source panel | UJ-D06 Work the lines | line.fit.changed, line.approved, line.updated |
| SC-D09 | Claim check against source, with the source's wording | UJ-D06 Work the lines | line.flagged |
| SC-D10 | Client-name and internal-term check on lines | UJ-D06 Work the lines | line.flagged |
| SC-D11 | One approval rule and its reasons | UJ-D06 Work the lines, UJ-D07 Sign off what binds us | line.approved |
| SC-D12 | Fit-downgrade guard | UJ-D06 Work the lines, UJ-D07 Sign off what binds us | line.fit.downgraded |
| SC-D13 | Sign-off routing and returns | UJ-D07 Sign off what binds us | line.sent_for_signoff, line.returned, line.approved |
| SC-D14 | Bulk accept under policy, with one-step undo | UJ-D06 Work the lines | lines.bulk_accepted |
| SC-D15 | Ask an expert | UJ-D06 Work the lines | expert.asked |
| SC-D16 | Grid view with totals in days and money | UJ-D07 Sign off what binds us, UJ-D08 Track the bid and chase | - |
| SC-D17 | Who holds what and since when | UJ-D08 Track the bid and chase | line.stale |
| SC-D18 | Bid cockpit: readiness by section | UJ-D08 Track the bid and chase | line.stale |
| SC-D19 | Technical proposal, sizing and deviations from outlines | UJ-D09 Answer non-line parts of the bid | - |
| SC-D20 | Pre-bid questions | UJ-D10 Raise pre-bid questions | - |
| SC-D21 | Submission check and read as the bank | UJ-D11 Check and assemble the kit | bid.submission_checked |
| SC-D22 | Kit assembly (eight parts) | UJ-D11 Check and assemble the kit | - |
| SC-D23 | Export in the bank's format and lock | UJ-D12 Submit and lock | bid.submitted |
| SC-D24 | Clarifications after submission | UJ-D13 Handle clarifications after submission | - |
| SC-D25 | Promote bid answers into the library | UJ-D14 Feed the library back | answer.approved |

## Decide and close

| Item | What | Journeys | Events |
|---|---|---|---|
| SC-E01 | Proposal queue and price builder | UJ-E02 Price the deal | proposal.drafted |
| SC-E02 | Pricing engine | UJ-E02 Price the deal, UJ-C07 Pick features and try them, UJ-C09 Choose the infrastructure | proposal.drafted |
| SC-E03 | Discount approval matrix in action | UJ-E03 Approve a discount over the limit | discount.requested, discount.decided |
| SC-E04 | Proposal writer | UJ-E02 Price the deal, UJ-E04 Generate the BRDs and contract papers | proposal.drafted |
| SC-E05 | Document generation (BRDs, SOW, MSA, NDA) | UJ-E04 Generate the BRDs and contract papers | - |
| SC-E06 | Versions and redlines | UJ-E04 Generate the BRDs and contract papers, UJ-E01 Review the proposal and decide | proposal.change_requested |
| SC-E07 | Proposal page: compare, ask, request change, accept | UJ-E01 Review the proposal and decide | proposal.published, proposal.validity.lapsed, proposal.change_requested, proposal.accepted |
| SC-E08 | E-signature integration | UJ-E05 Accept and sign | contract.signed |
| SC-E09 | Close won or lost with reason | UJ-E06 Close won or lost | opportunity.closed |
| SC-E10 | CRM sync (accounts, contacts, opportunities, stages) | UJ-E06 Close won or lost, UJ-C13 Work the deal, UJ-H01 See the pipeline | lead.captured, opportunity.stage.changed, opportunity.closed |

## Environments

| Item | What | Journeys | Events |
|---|---|---|---|
| SC-F01 | Sandbox request from the selection | UJ-F01 Request a sandbox | sandbox.requested, sandbox.approved |
| SC-F02 | Sandbox console: queue, provision, health | UJ-F02 Fulfil a sandbox request | sandbox.ready, sandbox.failed |
| SC-F03 | Provisioning orchestrator | UJ-F02 Fulfil a sandbox request, UJ-F06 Convert a won sandbox to Day 0 | sandbox.ready, sandbox.failed, sandbox.cost.cap_reached, day0.packaged |
| SC-F04 | Lifetime, extension, reclaim and cost per deal | UJ-F03 Extend, expire and reclaim | sandbox.expiring, sandbox.extended, sandbox.reclaimed, sandbox.cost.cap_reached |
| SC-F05 | Live provisioning tracker for the prospect | UJ-F02 Fulfil a sandbox request, UJ-C11 Use the sandbox | sandbox.ready |
| SC-F06 | Sandbox entry with demo personas and guided tour | UJ-C11 Use the sandbox | sandbox.used |
| SC-F07 | Developer kit: keys, API collection, SDKs | UJ-F04 Give developers a kit | - |
| SC-F08 | Branded mobile app builds | UJ-F05 Build a branded mobile app | - |
| SC-F09 | Day 0 conversion and export | UJ-F06 Convert a won sandbox to Day 0 | day0.packaged |

## After the win

| Item | What | Journeys | Events |
|---|---|---|---|
| SC-G01 | Handover: baseline the accepted scope | UJ-G01 Hand over to delivery | contract.signed |
| SC-G02 | Onboard mode with live deployment tracker | UJ-G02 Onboard on the same link | - |
| SC-G03 | Grow mode: release notes, health, upsell rooms, renewal | UJ-G03 Grow and renew | - |

## Insight and enablement

| Item | What | Journeys | Events |
|---|---|---|---|
| SC-H01 | Event tracking (views, questions, sandbox use) | UJ-C13 Work the deal, UJ-H01 See the pipeline | room.viewed, room.question, sandbox.used |
| SC-H02 | Scoring engine and signals | UJ-C13 Work the deal | signal.raised, score.updated |
| SC-H03 | Next best action | UJ-C13 Work the deal | signal.raised |
| SC-H04 | Leadership command centre | UJ-H01 See the pipeline | score.updated |
| SC-H05 | Win and loss learning | UJ-H02 Learn from wins and losses, UJ-D14 Feed the library back | opportunity.closed |
| SC-H06 | Content performance | UJ-H03 See what content works | - |
| SC-H07 | Pilot measures and baselines | UJ-H06 Measure the pilot, UJ-A13 Set engagement rules and measures | - |
| SC-H08 | Enablement hub: playbooks and battle cards | UJ-H04 Get sales leads ready | - |
| SC-H09 | Sales lead certification as a publish gate | UJ-H04 Get sales leads ready | - |
| SC-H10 | LMS integration | UJ-H04 Get sales leads ready, UJ-C16 Learn without waiting on an architect | - |
| SC-H11 | Practice rooms and deal coaching | UJ-H04 Get sales leads ready | - |
| SC-H12 | Campaign and event rooms | UJ-H05 Run a campaign or event room | prospect.invited, lead.captured |
| SC-H13 | Prospect intelligence panel (firmographics, triggers, prospect team, incumbent) | UJ-C13 Work the deal, UJ-D01 Decide to bid | - |

## Partner

| Item | What | Journeys | Events |
|---|---|---|---|
| SC-I01 | Partner portal: deal registration and co-branded rooms | UJ-I01 Register a partner deal | lead.captured |
| SC-I02 | Multi-product composition | UJ-I02 Two product lines, one room | - |

## Platform engineering

| Item | What | Journeys | Events |
|---|---|---|---|
| SC-J01 | Room isolation: own data scope, row-level security, no cross-room search | - | - |
| SC-J02 | Edge: CDN, WAF, bot protection, own link per room | - | - |
| SC-J03 | Data stores: relational, graph, vector, object, cache, search, lakehouse | - | - |
| SC-J04 | Event stream | - | room.approved, room.viewed, room.question |
| SC-J05 | Retrieval with citations and the MSOCK graph per line | UJ-C01 Create a room from intake, UJ-D05 First pass: match, draft and band | - |
| SC-J06 | Agent orchestration | - | - |
| SC-J07 | Search service | UJ-B08 Maintain commercials for the line, UJ-D06 Work the lines | - |
| SC-J08 | Micro-frontends on Symphony, WCAG 2.2 AA, right-to-left | - | - |
| SC-J09 | Regional deployments for residency | - | - |
| SC-J10 | Observability, backup and recovery (15 min data loss, 4 h recovery) | - | - |
| SC-J11 | Performance and scale targets (2,000 rooms, 20,000 external users, under 2 s on 4G, 99.9%) | - | - |
| SC-J12 | Automated quality and NFR gates in the release pipeline | - | - |
| SC-J13 | Secrets vault, Kubernetes, Terraform, GitOps | - | - |

## Deal team collaboration

| Item | What | Journeys | Events |
|---|---|---|---|
| SC-K01 | Meeting notes on the deal: type, attendees, notes, decisions, actions | UJ-E07 Record an internal meeting | meeting.recorded, minutes.confirmed |
| SC-K02 | Upload minutes or a transcript and check the drafted result | UJ-E07 Record an internal meeting | meeting.recorded, minutes.drafted, minutes.confirmed |
| SC-K03 | My actions and the deal's action list | UJ-E08 Work and close my actions, UJ-E09 Review decisions and open actions on a deal | action.assigned, action.overdue, action.closed |
| SC-K04 | Decision log on the deal | UJ-E09 Review decisions and open actions on a deal | decision.recorded |
| SC-K05 | Minutes transposer: summary, decisions, actions, owners and dates from a document | UJ-E07 Record an internal meeting | minutes.drafted |
| SC-K06 | Action engine: reminders, overdue escalation, links to who holds what | UJ-E08 Work and close my actions | action.assigned, action.overdue, action.closed |
| SC-K07 | Meeting types, default agendas and visibility rules | UJ-E07 Record an internal meeting | - |
| SC-K08 | Calendar and meeting transcript import | UJ-E07 Record an internal meeting | meeting.recorded |

## Journeys and the items that carry them

| Journey | Items |
|---|---|
| UJ-A01 Stand up the organisation and scope ladder | SC-A01 |
| UJ-A02 Manage users, roles and access | SC-A02, SC-A03, SC-A04 |
| UJ-A03 Maintain metadata and lists of values | SC-A05, SC-A06 |
| UJ-A04 Design workflows and approval chains | SC-A07, SC-A08 |
| UJ-A05 Set security, privacy and retention policies | SC-A09, SC-A10, SC-A11 |
| UJ-A06 Set AI governance | SC-A12, SC-A13 |
| UJ-A07 Maintain languages and terminology | SC-A14 |
| UJ-A08 Maintain notification and communication templates | SC-A15, SC-A16 |
| UJ-A09 Connect and monitor integrations | SC-A17, SC-A18 |
| UJ-A10 Release configuration safely | SC-A19 |
| UJ-A11 Set the sales stage ladder and gates | SC-A20 |
| UJ-A12 Maintain bank response scales | SC-A21 |
| UJ-A13 Set engagement rules and measures | SC-A22, SC-H07 |
| UJ-A14 Review audit and export evidence | SC-A23, SC-A24 |
| UJ-A15 Maintain shared corporate content | SC-A25 |
| UJ-B01 Register a product line and its owner group | SC-A04, SC-B01 |
| UJ-B02 Connect the line's knowledge source | SC-B02, SC-B03 |
| UJ-B03 Take in a new release | SC-B02, SC-B04, SC-B05, SC-B21 |
| UJ-B04 Curate journeys by opportunity type | SC-B06, SC-B11 |
| UJ-B05 Curate the feature catalogue | SC-B07 |
| UJ-B06 Build and curate the answer and security library | SC-B08, SC-B09 |
| UJ-B07 Maintain the proof library | SC-B10, SC-B11 |
| UJ-B08 Maintain commercials for the line | SC-B12, SC-B13, SC-J07 |
| UJ-B09 Maintain infrastructure and sizing | SC-A11, SC-B14 |
| UJ-B10 Manage templates | SC-B15, SC-B16 |
| UJ-B11 Map the line to its sandbox | SC-B17, SC-B18 |
| UJ-B12 Set the team shown by region | SC-B20 |
| UJ-B13 Check readiness, preview and open the line | SC-B21 |
| UJ-B14 Keep content fresh | SC-B08, SC-B22 |
| UJ-C01 Create a room from intake | SC-C01, SC-C02, SC-C03, SC-C04, SC-C26, SC-J05 |
| UJ-C02 Review, approve and publish the room | SC-A08, SC-C05, SC-C06, SC-C07 |
| UJ-C03 Manage the prospect team's access | SC-A16, SC-C09 |
| UJ-C04 First visit to the room | SC-C08, SC-C10, SC-C11 |
| UJ-C05 Explore journeys for our business | SC-B19, SC-C12, SC-C13 |
| UJ-C06 Share our RFP and see the fit | SC-C14, SC-D04 |
| UJ-C07 Pick features and try them | SC-B19, SC-C15, SC-E02 |
| UJ-C08 See it in our brand | SC-C03, SC-C08, SC-C16 |
| UJ-C09 Choose the infrastructure | SC-C17, SC-E02 |
| UJ-C10 Check it is safe | SC-C18 |
| UJ-C11 Use the sandbox | SC-F05, SC-F06 |
| UJ-C12 Ask and answer questions | SC-C19, SC-C20 |
| UJ-C13 Work the deal | SC-A16, SC-C22, SC-E10, SC-H01, SC-H02, SC-H03, SC-H13 |
| UJ-C14 Run a session on the prospect's behalf | SC-C23 |
| UJ-C15 Update the room | SC-C06, SC-C07, SC-C24 |
| UJ-C16 Learn without waiting on an architect | SC-C25, SC-H10 |
| UJ-C17 Run a mutual action plan | SC-C21 |
| UJ-D01 Decide to bid | SC-C26, SC-D01, SC-H13 |
| UJ-D02 Set up the bid | SC-D02 |
| UJ-D03 Import the RFP and split it into lines | SC-D03, SC-D04 |
| UJ-D04 Map the bank's scale | SC-A21, SC-D05 |
| UJ-D05 First pass: match, draft and band | SC-D06, SC-D07, SC-J05 |
| UJ-D06 Work the lines | SC-B05, SC-C05, SC-D08, SC-D09, SC-D10, SC-D11, SC-D12, SC-D14, SC-D15, SC-J07 |
| UJ-D07 Sign off what binds us | SC-A08, SC-D11, SC-D12, SC-D13, SC-D16 |
| UJ-D08 Track the bid and chase | SC-D16, SC-D17, SC-D18 |
| UJ-D09 Answer non-line parts of the bid | SC-D19 |
| UJ-D10 Raise pre-bid questions | SC-D20 |
| UJ-D11 Check and assemble the kit | SC-D21, SC-D22 |
| UJ-D12 Submit and lock | SC-D23 |
| UJ-D13 Handle clarifications after submission | SC-D24 |
| UJ-D14 Feed the library back | SC-D25, SC-H05 |
| UJ-E01 Review the proposal and decide | SC-E06, SC-E07 |
| UJ-E02 Price the deal | SC-E01, SC-E02, SC-E04 |
| UJ-E03 Approve a discount over the limit | SC-A08, SC-E03 |
| UJ-E04 Generate the BRDs and contract papers | SC-B16, SC-E04, SC-E05, SC-E06 |
| UJ-E05 Accept and sign | SC-E08 |
| UJ-E06 Close won or lost | SC-E09, SC-E10 |
| UJ-E07 Record an internal meeting | SC-K01, SC-K02, SC-K05, SC-K07, SC-K08 |
| UJ-E08 Work and close my actions | SC-K03, SC-K06 |
| UJ-E09 Review decisions and open actions on a deal | SC-K03, SC-K04 |
| UJ-F01 Request a sandbox | SC-A08, SC-F01 |
| UJ-F02 Fulfil a sandbox request | SC-B18, SC-F02, SC-F03, SC-F05 |
| UJ-F03 Extend, expire and reclaim | SC-F04 |
| UJ-F04 Give developers a kit | SC-F07 |
| UJ-F05 Build a branded mobile app | SC-F08 |
| UJ-F06 Convert a won sandbox to Day 0 | SC-B18, SC-F03, SC-F09 |
| UJ-G01 Hand over to delivery | SC-G01 |
| UJ-G02 Onboard on the same link | SC-G02 |
| UJ-G03 Grow and renew | SC-G03 |
| UJ-H01 See the pipeline | SC-E10, SC-H01, SC-H04 |
| UJ-H02 Learn from wins and losses | SC-H05 |
| UJ-H03 See what content works | SC-B22, SC-H06 |
| UJ-H04 Get sales leads ready | SC-H08, SC-H09, SC-H10, SC-H11 |
| UJ-H05 Run a campaign or event room | SC-H12 |
| UJ-H06 Measure the pilot | SC-H07 |
| UJ-I01 Register a partner deal | SC-I01 |
| UJ-I02 Two product lines, one room | SC-I02 |
