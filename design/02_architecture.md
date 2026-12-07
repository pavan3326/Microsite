# Deal Studio, first slice: architecture

Stage: ARCHITECTURE. Information architecture and interaction model, decided before any visual design.
Inputs: [01_strategy.md](01_strategy.md) and the three research reports in [research/](research/).

## Decisions

**1. The bid is the workspace.** Everything in the first slice lives inside one bid: Overview (the cockpit), Requirements (the workbench), Kit, Room, Commercial. A "My work" strip on the home screen gathers a person's lines across bids.
Rejected: one global queue of every line across all bids. People work one bid at a time under a 3 to 7 day deadline, and a global queue loses the bank's context and scale.

**2. The workbench answers "what needs me now", not "show me all 412 lines".** Lines are sorted by what they need: no source, check, costed or dated, confident, done. The commercial view is a filter of the same workbench, not a separate tool.
Rejected: one long table in RFP order as the only view. It treats the 92% of standard lines and the few risky ones the same.

**3. One line model under three views.** One status ladder, one source panel, one keyboard map, whichever view is used. The options below decide which view leads.

**4. Approval is earned per line, and lost on change.** An approved line goes back to "Changed" when its draft or its source changes, and shows a diff. Bulk accept only works under a stated policy, shows how many lines it held back, and is one undoable event. Costed and dated lines are never bulk accepted.

**5. Flagged, not guessed.** A line with no source is left blank and routed to a person. The AI never fills it in.

**6. Our fit is the source; the bank's code is derived.** People pick our fit (Standard, Configure, Extend, Roadmap, Partner, Not supported). The bank's code, its score and the commercial consequence follow from it, and are shown beside it.

**7. Design system.** The studio uses Symphony (Lato, Forest Green header, Aurum for actions, Slate neutrals, Lucide icons). Symphony has no dark theme, so the dark theme is derived from its ramps. The prospect's room keeps Symphony's structure with a declared brand layer.

## The fork the options test

How the volume of lines is worked:

| Option | Leads with | Wins when |
|---|---|---|
| A. Grid | A dense, sortable table in RFP order, with a side panel for the line | People want control, bulk edits and to see everything |
| B. Triage | Lanes by what each line needs, one line at a time in a focused pane, keyboard verdicts | Speed under deadline, and attention on the risky few |
| C. Sections | The RFP read as a document by section, each line a suggestion card with track changes | Narrative answers, and the final read as the bank will see it |

Our recommendation before seeing them rendered: B leads, A is a toggle on the same data, C is the read before submission.
