# Deal Studio build plan

Written 8 Dec 2026. Scope ids (SC-xx) refer to the scope register. Sizes are our judgement, not estimates.

## How we build

- Screens first against the contract and the in-browser stand-in API, then the service behind the same contract.
- Every slice ends on screen: driven by a person, at 1440 and 390 px, light and dark, no console errors.
- Database changes only through migrations. Nothing is created by hand.
- Each slice updates the scope register's design status (Prototype to Built).

## Slice 0: Foundation (now)

| Piece | Scope |
|---|---|
| Web workspace: Studio app and Deal room app, shared libraries, demo sign-in, rail by permission | SC-J08, SC-A02 (demo) |
| Studio API skeleton: modules, health, demo auth seam, three access checks | SC-A02, SC-A08 (start) |
| Oracle baseline: configuration, people and access, audit, outbox and jobs | SC-A01, SC-A05, SC-A06, SC-A24 |
| Bid tables and endpoints, the approval rule on the server | SC-D11, SC-D13 (start) |

## Slice 1: Formal bid workbench, end to end

The reviewed prototype, on real data.

| Piece | Scope |
|---|---|
| Bid set-up from the tracker template, sections, owners, sign-off people | SC-D02 |
| RFP import from a spreadsheet and line split (document import later) | SC-D03 |
| Response-scale library and mapping for the bid | SC-A21, SC-D05 |
| Workbench: lanes, focus line, source panel, grid, bulk accept, ask an expert | SC-D08, SC-D14, SC-D15, SC-D16 |
| Claim, name and downgrade checks; sign-off routing and returns | SC-D09, SC-D10, SC-D12, SC-D13 |
| Who holds what, submission check, read as the bank | SC-D17, SC-D21 |
| Export into the bank's own template and lock | SC-D23 |
| Meeting notes on the deal, upload and check, my actions, decision log | SC-K01 to SC-K04 |
| Minutes reader (rules-based first, AI when the gateway is ready), action reminders and escalation | SC-K05, SC-K06 |

The fit matcher (SC-D06) starts as a library lookup with Oracle Text. AI drafting comes when the AI gateway is available.

## Slice 2: Knowledge and library

Product line registry and owner groups, answer and security library with import and scrub, proof library, templates, readiness and publish (SC-B01, SC-B06, SC-B08 to SC-B10, SC-B15, SC-B21, SC-A04).

## Slice 3: Quick room

Intake, generation from templates, guard, approval and publish, guest sign-in, the room pages, Q&A, seller workspace (SC-C01 to SC-C12, SC-C19, SC-C22, SC-C24).

## Slice 4: Sandbox and proposal

Sandbox request, console and lifetime, the Wealth sandbox adapter with data packs; proposal, pricing and discount approval (SC-F01, SC-F02, SC-F04, SC-B17, SC-B18, SC-E01 to SC-E03, SC-E07).

## What we need from others (none of it blocks us)

| Need | From | Until then |
|---|---|---|
| A runtime database login limited to our tables | Database administrators | MICROSITE is used only for migrations and local checks on our own tables; nothing is deployed with it |
| Company identity provider and app registration | Corporate IT | Demo sign-in behind the same seam |
| Hosting account for the pilot | Platform operations | Local |
| Purple Fabric endpoint and budget | AI platform team | Library lookup and stand-ins |
| Email and SMS service | Corporate IT | Messages to a test mailbox |
| A real past RFP response to import (names scrubbed) | Presales | The prototype's 412-line bid |
