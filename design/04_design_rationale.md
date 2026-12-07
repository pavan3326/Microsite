# Deal Studio fit workbench: why these designs

For the design team and reviewers: the method we followed, the principles applied, and the evidence behind each one, including what is not yet proven.

## Method

| Step | What we did | Output |
|---|---|---|
| Discover | Read the briefing call and the Deal Room 2.0 sample in full. Read the five pursuit packs (117 documents). Ran three desk research tracks with honesty tags (confirmed with a link, inferred, unknown) | Research reports in `research/` |
| Define | Built roles from the people who actually appear on our bid trackers, not invented personas. Wrote each role's landing, top questions, what it does and what it must never do. Wrote the line state ladder | `01_strategy.md` |
| Decide the structure first | Information architecture and interaction model decided, and the rejected alternatives written down, before any visual design | `02_architecture.md` |
| Develop | Three options that differ on one nameable axis only (how the lines are worked), with the same data, features and design system, so the comparison is fair | `options_workbench/` |
| Verify | Rendered at 1440 and 390 px, light and dark. Interactions driven by script. Console errors, overflow and internal terms checked. Screenshots looked at | All three pass |

This follows the double diamond (discover, define, develop, deliver) as run by our UI/UX pipeline. The options exist so the choice is made by reacting to real screens, not to descriptions.

## Principles, where they show, and the evidence

| Principle | Where it shows | Evidence |
|---|---|---|
| Design for the real job: triage under deadline | Lanes by what each line needs (option B); "what needs me now" before "all 412 lines" | Our packs: in 3 of 4 bids the strategy call was 3 to 7 days before submission; 92% of a 2,268-line response was standard. Linear Triage and Superhuman Split Inbox use the same model |
| Confidence decides what you see first, shown as named bands, not percentages | "Strong match", "Check", "No source"; the confident lane sits apart | Elicit flags low confidence "so reviewers know which rows should be reviewed carefully". Stripe Radar shows Normal, Elevated, Highest. Google PAIR guidance favours categories over raw numbers |
| Flagged, not guessed | A line with no source stays blank and routes to an expert | Best RFP tools (Responsive, Inventive, AutoRFP) leave unsupported answers blank. Harvey explains an empty result instead of filling it |
| Show the source beside the claim, down to the sentence | Source panel with the cited passage highlighted; citation markers in the answer | Harvey moved to sentence-level citations and reviewers preferred it four to one. AlphaSense and NotebookLM open the passage highlighted. Microsoft's responsible AI guidance: make verification easy |
| Keep the human in charge of AI output | AI-written answers marked apart from library answers; a named person approves; the author cannot approve their own edit | Fluent 2 responsible AI: tell AI content from human content. Automation bias research (people over-trust automated output): our answer is to route risky lines to people, not rely on vigilance |
| Approval is lost on change | An approved line goes back to "Changed" with a diff against the last approved text | GitHub un-marks a viewed file when it changes. Figma Dev Mode has a "Changed" state nobody can set by hand |
| Bulk action only within a policy, always undoable | Accept confident lines: says how many it held back and why, never touches costed or dated lines, one undo | Linear Triage Intelligence (Show, Auto-apply, Hide per type). GitHub batches suggestions into one attributed commit. Nielsen heuristics: user control and freedom, error prevention |
| Show the consequence, not just the label | Our fit drives the bank's code, its score and what it costs; costed and dated lines have their own lane | No RFP tool does this (our research). Nearest is Harvey's red/yellow/green deal flags. Our packs: one bank's scale treats a missed enhancement date as free work |
| Speed through the keyboard, with hints on screen | J/K move, A approve, R return, E edit, 1 to 6 fit, ? sheet, Ctrl K menu; keys shown beside buttons | Linear and Superhuman. Recognition rather than recall: hints are visible, not memorised |
| Visibility of status | Progress, live score, exposure in the bid bar; a drafting skeleton while AI writes | Nielsen heuristic one. Clay shows per-cell run states, including failures with a cause |
| Overview first, details on demand | Grid or lane list for overview; one focused pane and a source panel for detail | Shneiderman's information-seeking mantra. Research: the grid is the map, the review happens in a focused pane |
| Few choices at each step | No more than five lanes; six fit codes; six reviewer states | Hick's law. Research: Superhuman users found many lanes hard; Figma's many statuses caused confusion |
| See it as the bank will | "Read as the bank" strips confidence, cost, owners and notes | Research pattern "view as buyer" before publishing; GitHub merge gating |
| Calm through restraint, inside the corporate system | Symphony: Lato, Forest Green header, Aurum only for actions, muted status colours | Symphony is mandated for eMACH applications. Linear's refreshes: fewer icons and dividers, limited accent. Stripe's accessible colour system |
| Accessible by default | AA contrast, visible focus, reduced motion, light and dark, holds at 390 px | Our page standard and WCAG 2.2 AA |

## What is not proven yet

1. **No real users have tried it.** Everything above is desk research plus our own packs. The next step is a usability test with five presales people on a past bid, measuring time per line, wrong approvals and missed risky lines.
2. **The confidence bands are not calibrated.** Until they are backed by evidence (a match to an approved answer, source age, past outcomes), we should show the basis ("matched approved answer" or "AI-written") rather than imply a level.
3. **The research is mostly vendor material.** Nothing was tested hands-on, and performance figures are vendor claims.
4. **Independent review has run once.** Four fresh reviews (design critique, executive first look, bid manager with commercial, functional lead with product reviewer) each drove the screens. Their findings are in `reviews/`, and every finding marked as blocking is fixed in the combined workbench. A second round on the combined workbench is still to do.
