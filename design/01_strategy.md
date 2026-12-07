# Deal Studio, first slice: strategy

Working document for the Deal Studio design team. Stage: STRATEGY (roles, jobs, states). No visual design here.
Grounded in five recent pursuit packs (Oct to Dec 2026) and our P0 to P5 sales stages. Client and individual names are left out on purpose.

## 1. What the packs tell us about the job

| Fact from the packs | What it means for design |
|---|---|
| In 3 of 4 submitted bids, the deal strategy call was 3 to 7 days before submission. The fourth had about 5 weeks. | The workbench is used under deadline pressure. Speed of triage beats richness. |
| Every bid tracker repeats the same sections: strategy call, legal, technical proposal, sizing, final documentation, commercial. The security section splits into up to 8 sub-sheets. | Sections and owners are a template, not something set up by hand each time. |
| One response had 2,268 business lines: 92% standard, 5.5% modification, 1.9% customisation, 0.4% roadmap. | Most lines need a confident accept. A small minority needs real thought. The design must separate the two at once. |
| Five banks used five response scales, and some scales carry money: "C must be costed", "E needs a date, and a missed date becomes free". | The fit code is a commercial decision, not a label. The cost and promise views are first-class. |
| Responses are written in our product voice, but one submitted set mixed an old product name 18 times, and an internal strategy deck held another prospect's content. | Reuse needs a scrub check before anything leaves. |
| The same small team (bid manager, functional lead, technical lead, sizing, commercial, legal, final approver) appears on every tracker. | A handful of power users with repeat use. Design for expert speed: keyboard, bulk actions, saved views. |
| One live RFP asks for a working demo of account opening and buy, sell and switch, both self-service and agent-assisted, within three weeks of submission. | The room and the sandbox entry must be ready inside the same bid window. |

## 2. Roles

Studio side (internal). Hardest roles first: they carry the volume.

| Role | Where they appear today | Lands on | Top questions | Does | Never |
|---|---|---|---|---|---|
| Functional lead | Writes the functional line answers | Fit workbench, filtered to their sections | Which lines need me? Which drafts are weak? What did we say last time? | Accepts or edits drafts, sets fit, attaches source, raises a gap | Sets price. Approves their own edits. |
| Product reviewer | Reviews functional answers (product heads) | Review queue: changed lines, low confidence, Extend and Roadmap claims | Are we over-promising? Is that roadmap date real? | Approves or returns lines, signs off dated promises | Rewrites without the author seeing it |
| Technical and security lead | Technical lines, ISO and security sheets, container, CI/CD, privacy, AI security | Workbench scoped to technical sections, with the security library | Which answers can I reuse as they are? What is not applicable, and why? | Answers from the security library, marks not applicable with a reason | Answers functional lines |
| Bid manager | Owns the tracker and final documentation | Bid cockpit: sections, owners, dates, readiness | What is late or unassigned? Are we ready to submit? Has anything wrong slipped in? | Creates the bid, imports the RFP pack, assigns sections, runs the submission check, assembles the kit | Changes approved answer text |
| Commercial owner and deal desk | Commercial, commercial tracker | Cost and promise view: every Extend, Roadmap and Partner line | What does this fit cost us? Which dates are we promising? | Prices, approves discounts, accepts dated promises | Changes a fit code |
| Sizing engineer | Hardware sizing | Sizing input: volumes in, template out | What volumes did the bank give? Which environments? | Produces the sizing workbook and annexure | |
| Legal | Legal, deviations list, NDA and conflict-of-interest forms | Terms and deviations | Which clauses deviate? What must be signed? | Writes the deviations list | |
| Sales lead | Runs the deal strategy call | Deal view: stage, win probability, engagement | Where are we on P0 to P5? Should we bid? Who is engaged? | Runs the call, decides bid or no bid, publishes the room | Edits line answers |
| Final approver | Signs off final documentation | Submission review | What are we committing to? What is the risk? | Signs off submission and room publish | |
| Library owner | Product manager per product line (new role) | Library health: stale, conflicting, unowned, most reused | Which answers are out of date with this release? | Approves canonical answers, retires stale ones | |

Prospect side (in the room):

| Role | Lands on | Top questions | Sees | Never sees |
|---|---|---|---|---|
| Business evaluator | Room home, then fit view | Does it do what we asked? Show me. | Fit in their own codes, journeys, sandbox | Our internal fit, cost, other clients |
| IT and security evaluator | Architecture and security | Can we host it? Is it safe? | Architecture, security answers, sizing | Commercials (unless granted) |
| Procurement | Documents and dates | Is the submission complete and on time? | Submission documents, deadlines | Internal notes |
| Sponsor | Summary | Why them, what is the plan, who else uses it? | Summary, plan, references | Line detail unless they open it |

## 3. States

A requirement line: Imported, Drafted (by AI), In edit, Ready for review, Returned or Approved, Locked (submitted).
Flags on any line: low confidence, source out of date, another client's name found, dated promise (Roadmap), costed (Extend), not applicable.

A bid follows the sales stage: mostly P2 to P4. The room has its own publish states (draft, in review, published, frozen per version).

## 4. The first slice's screens, in priority order

1. Fit workbench (functional lead, product reviewer, technical lead): the volume screen.
2. Bid cockpit (bid manager): sections, owners, readiness, submission check.
3. Answer library (library owner, every author): reuse, owners, expiry.
4. Room as the bank evaluator sees it: fit in their codes, journeys, sandbox entry.
5. Room composer (sales lead): choose what goes in, preview, publish.

The cost and promise view (commercial) is a filtered mode of the workbench, not a separate product.

## 5. Open, with a working assumption

| Question | Assumption we design to |
|---|---|
| Do bank evaluators see our fit answers line by line, or only a summary? | Line by line in their codes, summary first. The sales lead chooses per room. |
| Is the library one store across product lines? | One store, each answer scoped to product line, region and release. |
| Who owns the library day to day? | One product manager per product line. |
