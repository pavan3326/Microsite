# Workbench patterns: "AI drafts, people approve" for bid requirement review

Research date: 7 Dec 2026. Scope: interaction and visual patterns for a presales workbench where a team reviews 200 to 2,500 requirement lines per bid. Each line carries an AI-drafted answer, a fit code, a confidence level and cited sources. The output is a polished buyer-facing room.

**How sure we are.** The sources are graded. *Docs* means the vendor's own help or docs pages, which are reliable. *Vendor blog* is the vendor describing its own design choices. *Third party* covers teardowns, G2 reviews and analyst notes, which are secondhand. Several legal and finance AI tools (Hebbia, Legora, Rogo) publish little about their UI, and that is noted where it applies. We did not use the products hands-on. Nothing here comes from screenshots we checked ourselves.

---

## 0. The five things that matter most

1. **Confidence routes the work, not the decoration.** The tools that work well use confidence to decide what a person sees first, and they show it as a few named bands rather than a percentage. Elicit shows a check mark at 90% or above and a flag below. Stripe Radar shows Normal, Elevated and Highest, with the number kept behind them. Linear's Triage Intelligence lets a team choose Show, Auto-apply or Hide for each type of suggestion. Copy that model: bands decide the queue, and a policy decides what can be bulk-accepted.
2. **Cite at the sentence level, and open the passage highlighted.** Harvey moved from citing a whole cell to citing each sentence, and reviewers preferred the result four to one. AlphaSense and NotebookLM open the source with the cited passage highlighted. For bid answers, this turns "trust me" into a two-second check.
3. **A split view beats a pure grid for the actual reviewing.** The grid is the map, good for overview, filtering and bulk work. The review itself happens in a focused pane (one line, its answer, its sources), driven by the keyboard. Linear Triage, Superhuman and GitHub's file-by-file view all work this way.
4. **"Viewed" resets when the content changes.** GitHub un-marks a file as viewed when a new push changes it. Figma Dev Mode adds a "Changed" state that nobody can set by hand. A re-draft or a library update has to drop an approved line back into the queue, with a diff.
5. **Calm comes from subtraction.** Linear's 2025-26 refreshes dimmed the sidebar, used fewer and smaller icons, reduced dividers ("felt not seen") and limited the accent colour. Status colour should be the only loud thing on screen, and only where action is needed.

---

## 1. Pattern catalogue (22 patterns)

Each entry gives what it is, who does it best, when to use it, and the pitfalls.

### A. Layout: how a line is reviewed

**P1. Grid as map (rows × AI columns)**
- *What:* Rows are items and columns are AI questions or attributes. Each cell is a generated answer with its citations.
- *Best:* Hebbia Matrix (documents as rows, questions as columns, cells traceable to source lines; [a16z](https://a16z.com/announcement/investing-in-hebbia/), [Sacra, third party](https://sacra.com/chat/h/fbde012d-5f98-48e5-a9c7-23681e7866a6)). Harvey review tables ([Harvey](https://www.harvey.ai/platform/review-tables), [help](https://help.harvey.ai/articles/using-review-tables)). Legora Tabular Review ([Legora](https://legora.com/product/tabular-review)).
- *When:* Overview, filtering, bulk operations, export, and spotting patterns across many lines.
- *Pitfalls:* Long answers don't fit in cells, so the grid becomes a truncation machine. G2 reviewers mention poor usability when navigating Hebbia with many documents ([G2](https://www.g2.com/products/hebbia)). The grid suits scanning. It is the wrong place to read a 200-word answer.

**P2. Split view: list plus focused detail pane**
- *What:* A compact list on the left. The selected line on the right shows the requirement, the draft answer, sources and actions. J and K move between lines.
- *Best:* Linear Triage (open an issue, act with 1/2/3/H; [docs](https://linear.app/docs/triage)). Superhuman (preloads the next items so movement is instant; [blog](https://blog.superhuman.com/superhuman-is-built-for-speed/)).
- *When:* The main review mode for anything needing more than a glance.
- *Pitfalls:* It loses the cross-line view, so pair it with P1 as a toggle. At 390 px the panes have to stack.

**P3. Document or section view**
- *What:* Lines rendered as a flowing document grouped by the buyer's section, with suggestions inline as tracked changes or margin cards.
- *Best:* Robin AI and Spellbook Word add-ins (suggestions as tracked changes, accepted or rejected in place; Spellbook's "redline summary with direct navigation to each flagged edit"; [Robin](https://robinai.com/news-and-resources/robin-university/word-add-in-redline-faster-and-stay-aligned), [Spellbook](https://spellbook.com/learn/contract-redline-software-features)). Plexus (pending-suggestion cards with multi-select accept or reject; [help](https://intercom.help/legalgateway/en/articles/15592279-reviewing-and-redlining-your-document-with-plexus-ai)).
- *When:* Narrative sections (executive summary, solution overview) and a final read-through for tone and consistency before publishing.
- *Pitfalls:* Poor at counting, filtering and assignment. Hard with 2,500 atomic lines.

### B. Triage and queues

**P4. Confidence-routed triage queue**
- *What:* Lines arrive in the queue sorted by risk, with low confidence, a fit code of "Gap" and commercially material lines first. High-confidence, low-stakes lines sit in a separate lane.
- *Best:* Elicit (check mark at 90% or above, flag on low confidence "so reviewers know which rows should be reviewed carefully"; [Elicit help](https://support.elicit.com/en/articles/14758168-extracting-data-from-a-table-or-figure-within-a-paper-in-column-answers)). Stripe Radar (Elevated goes to manual review and Highest is blocked by default, with adjustable thresholds; [docs](https://docs.stripe.com/radar/risk-evaluation)).
- *When:* Always. This is the core time-saver.
- *Pitfalls:* Badly calibrated confidence teaches reviewers to ignore it. Spot-sample the "confident" lane (see P6).

**P5. Split inbox by lane**
- *What:* Tabs for named queues, such as "Needs you", "Gaps", "Commercial", "Confident" and "Done", each with a count.
- *Best:* Superhuman Split Inbox (separates the important streams; [blog](https://blog.superhuman.com/gmail-vs-superhuman/)). Linear Inbox and its Priority Inbox ([changelog](https://linear.app/changelog/2026-09-03-priority-inbox)).
- *When:* When several reviewers each own a slice and need a zero-to-clear goal.
- *Pitfalls:* Too many lanes recreate folder overload. G2 users say the switch away from folders was hard ([G2](https://www.g2.com/products/superhuman)). Keep it to five lanes or fewer.

**P6. Bulk accept with guardrails**
- *What:* Select many lines and accept them, but only within a policy. For example: only High-confidence lines with a fit code of "Fully met" and no commercial flag. Show the excluded count ("312 selected, 27 held back: low confidence or pricing impact"). Sample-check one in N before committing.
- *Best:* Linear Triage Intelligence lets each team set Show, Auto-apply or Hide per property type and narrow it to specific values ([docs](https://linear.app/docs/triage-intelligence)). GitHub batches suggested changes into one commit and credits the authors ([docs](https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/incorporating-feedback-in-your-pull-request)). Plexus multi-selects suggestion cards.
- *When:* High-volume bids where 50-70% of lines are boilerplate-fit.
- *Pitfalls:* Rubber-stamping. Record the bulk action as one undoable event and attribute it to the approver ("accepted in bulk by X under policy Y"). Never allow bulk accept on lines marked as having price, SLA or contractual impact.

**P7. Snooze and "needs SME"**
- *What:* Hide a line until a date or until new activity, or route it to a named expert, without blocking the reviewer's queue.
- *Best:* Linear snooze (H): hidden until a chosen time or until new activity, whichever comes first ([docs](https://linear.app/docs/triage)).
- *When:* Lines waiting on product or legal input.
- *Pitfalls:* Snoozed lines can be forgotten. Show a "snoozed (14)" count and surface them all before publishing.

**P8. Reviewer assignment and rotation**
- *What:* Auto-assign by section or domain, in rotation, skipping people who are out of office. Progress is shown per person.
- *Best:* Linear triage responsibility, which rotates through members and skips anyone inactive or out of office ([docs](https://linear.app/docs/triage)). Triage rules auto-set the assignee from properties.
- *When:* Teams of 3-15 reviewers on a large bid.
- *Pitfalls:* Linear notes that rotation does not balance existing workload. Show load per person.

### C. Provenance and confidence

**P9. Sentence-level citations**
- *What:* Each claim in the draft carries its own marker that links to the passage supporting it.
- *Best:* Harvey (moved from cell-level to sentence-level citations, which made it "patently clear which assertion… the citation supported"; [engineering blog](https://www.harvey.ai/blog/rebuilding-harveys-review-algorithm), [release notes](https://help.harvey.ai/release-notes/review-cells-improvements)). Perplexity's numbered inline markers ([teardown, third party](https://ai-design-patterns.pages.dev/teardowns/perplexity/citations)).
- *When:* Every AI answer.
- *Pitfalls:* Too many markers clutter the text. Use quiet superscripts or chips in the draft and hide them entirely in the buyer room.

**P10. Source side panel with highlighted passage**
- *What:* Clicking a citation opens the source (a product-library answer, a spec or a prior bid) in a side panel, scrolled to and highlighted on the exact passage. No new tab opens.
- *Best:* AlphaSense ("select any summary to open the source document, where the relevant passage is highlighted"; [help](https://help.alpha-sense.com/hc/en-us/articles/41666587181203)). NotebookLM (hover shows the full quote, click goes to the passage; [help](https://support.google.com/notebooklm/answer/16179559?hl=en), [Google blog](https://blog.google/innovation-and-ai/products/notebooklm-goes-global-support-for-websites-slides-fact-check/)).
- *When:* Verifying any claim.
- *Pitfalls:* Perplexity's teardown warns that popover, sidebar and links tab compete as verification paths, and recommends one path. A sidebar also narrows the main column, so mobile needs a bottom sheet.

**P11. Layered trust signals (chip, then popover, then panel, then full audit)**
- *What:* Evidence at increasing depth. An inline chip ("Library · 3"), a popover with 1/N navigation, a side panel, and a full source list.
- *Best:* Perplexity: domain chips with +N, a sources summary row, a popover with 1/N paging, a sources sidebar, and a "Wrong sources" feedback chip ([teardown](https://ai-design-patterns.pages.dev/teardowns/perplexity/citations)).
- *When:* Reviewers have different levels of scepticism.
- *Pitfalls:* Avoid links that appear only at the bottom of an answer, and markers without a visible source name.

**P12. Confidence as named bands, never raw percentages**
- *What:* Three or four named levels (e.g. Strong, Check, Weak, No source), each with a one-line reason. Show the number only to admins, if at all.
- *Best:* Stripe Radar (Normal, Elevated, Highest, with the 0-99 score only on some plans and a "risk insights" panel explaining why; [docs](https://docs.stripe.com/radar/risk-evaluation)). Elicit's check mark or flag. PAIR and HAI guidance: "If you must display confidence directly, consider expressing it in terms of semantic categories" ([PAIR](https://pair.withgoogle.com/chapter/explainability-trust/), [synthesis](https://arxiv.org/pdf/2503.16472)). AI UX guidance recommends labels like "Review carefully" because "users can't calibrate to raw scores".
- *When:* Always for the reviewer. Never in the buyer room.
- *Pitfalls:* Showing 87% next to 85% is false precision. Bands also need a stated basis, e.g. "matched approved library answer (2025)", "inferred from product spec", or "no matching source".

**P13. Visible reasoning**
- *What:* An expandable "why this answer and this fit code" panel next to the answer. It says what the source states and how the model read it, and when nothing is found it explains the search instead of leaving a blank.
- *Best:* Harvey (separate Reasoning view; when nothing is responsive, "the reasoning explains the search" instead of an empty dash; [blog](https://www.harvey.ai/blog/rebuilding-harveys-review-algorithm)). Linear shows the reasons behind suggestions on hover or in the overflow menu ([docs](https://linear.app/docs/triage-intelligence)). Consensus Meter 2.0 adds a "Mixed" category and quality context ([blog](https://consensus.app/home/blog/new-consensus-meter/)).
- *When:* Fit-code decisions (Fully met, Partial, Configurable, Roadmap, Gap) and low-confidence lines.
- *Pitfalls:* Long reasoning walls. Collapse it by default and open it automatically only for low-band lines.

### D. Change and status

**P14. Diff against the previous answer**
- *What:* When a line is re-drafted, or the library answer it came from changes, show an inline word diff against the last approved text. Approval resets to "Changed".
- *Best:* GitHub (a file becomes un-viewed when it changes, and the progress bar counts viewed files; [docs](https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/reviewing-proposed-changes-in-a-pull-request)). Figma Dev Mode (a "Changed" state that can't be set manually, plus "Compare changes" against the previous version; [help](https://help.figma.com/hc/en-us/articles/26781702258583-Dev-Mode-statuses-and-notifications)).
- *When:* Re-runs, library updates, buyer clarifications and second-round bids (diff against our previous submission).
- *Pitfalls:* Figma users report misleading compares after merges, so diff only against the last *approved* version.

**P15. Stale AI output marker**
- *What:* When inputs change (the requirement is edited, a source is retired, a prompt or policy is updated), mark the draft as stale. Keep the value visible and offer "Re-draft".
- *Best:* Airtable AI fields keep their values and flag them `isStale` after a prompt change ([community, third party](https://community.noloco.io/t/sync-issue-between-airtable-ai-fields-and-noloco/1858)). Notion autofill runs manually, on create or on edits (about five minutes later), with a wand to re-run one cell ([help](https://www.notion.com/help/autofill)).
- *When:* Library or policy changes mid-bid.
- *Pitfalls:* Silent auto-regeneration destroys work a reviewer has already approved. Never overwrite approved text automatically.

**P16. Status ladder with distinct reviewer and AI states**
- *What:* A short, linear ladder, for example: Drafting → Draft ready → In review → Changes requested / Needs SME → Approved → Locked for publish. The AI's state (queued, generating, failed, condition not met) is kept separate from the human's state.
- *Best:* Clay cell states (success, running or queued, failed with cause, and "run condition not met" counted as success; [Clay University](https://university.clay.com/docs/run-progress)). Legora's Mark as Reviewed, Lock Cells and Review Mode ([product](https://legora.com/product/tabular-review)). Figma's Ready for dev, Completed and Changed.
- *When:* Always.
- *Pitfalls:* Too many states. Figma's forum is full of requests for more statuses ([forum](https://forum.figma.com/t/statuses-besides-ready-for-dev/45862)). Stay at six or fewer reviewer states.

**P17. Progress at three levels**
- *What:* A per-line marker, per-section bars, and a bid header with "1,842 / 2,310 approved · 41 gaps · 12 snoozed". It has to be honest. Approved means a person approved it.
- *Best:* GitHub's "N of M files viewed" progress bar. Clay's column-level run progress.
- *When:* Always. Leadership wants one number.
- *Pitfalls:* Counting AI-drafted lines as done.

### E. Flow and control

**P18. Keyboard model**
- *What:* J/K to move. A single key for each verdict: A approve, R request change, E edit, S snooze, M assign. 1-5 sets the fit code. Enter opens sources. U undoes. ? shows the shortcut sheet. G then a letter navigates. Show shortcut hints in the UI.
- *Best:* Linear (1/2/3/H in triage, G+I, ? for help; [docs](https://linear.app/docs/triage)). Superhuman ("every action has a… shortcut", hints shown in the UI, under 100 ms per action; [blog](https://blog.superhuman.com/superhuman-is-built-for-speed/)).
- *When:* Power reviewers doing hundreds of lines a day.
- *Pitfalls:* Single-key shortcuts firing inside text fields. Mouse users need visible buttons too. Don't force keyboard-only.

**P19. Command palette (Cmd/Ctrl-K)**
- *What:* Search lines, sections and people, and run actions ("assign section 4 to…", "show gaps with pricing impact", "re-draft selected").
- *Best:* Superhuman (Cmd+K "when you don't know the shortcut"). Linear.
- *When:* Navigation across 2,500 lines and rarely used actions.
- *Pitfalls:* Making the palette the only route to an action.

**P20. Optimistic actions plus an undo toast**
- *What:* An action applies instantly, the next line loads, and a toast offers "Undo (Z)". Bulk actions are undoable as one event.
- *Best:* Superhuman (preloading, local cache, minimal animation). Linear's instant updates.
- *When:* Every verdict.
- *Pitfalls:* An undo toast that disappears before a bulk action has finished. Keep a permanent activity log as the deeper undo.

**P21. Streaming, empty and failed states for generation**
- *What:* Lines fill progressively, with a shimmer on the cells still generating and a count ("Drafting 1,204 of 2,310 · about 6 min"). People can start reviewing finished lines before the run ends. Failed lines say why ("no matching source", "requirement unclear") and offer one-click retry. Empty bids show a single next step.
- *Best:* Clay's per-cell run states and column re-run. Harvey replaces the blank with an explanation. Shape of AI on regenerate and variants ([regenerate](https://www.shapeof.ai/patterns/regenerate)).
- *When:* Initial ingestion, re-drafts and new sections.
- *Pitfalls:* Spinners on 2,500 cells. Use one progress element per section, plus a calm placeholder per cell.

**P22. Commercial consequence shown inline**
- *What:* A line whose answer changes money or risk carries a visible consequence chip: "Custom dev · est. 40 days", "Pricing impact", "SLA commitment", "Contract clause". The bid header rolls these up into totals. These lines are excluded from bulk accept and need a named approver.
- *Best:* There is no direct consumer analogue. The closest is Stripe Radar's risk insights explaining why a payment is held, and the colour-flag risk map in Harvey's collaborative review tables (red for deal-breakers, yellow for negotiation points, green for standard terms; [blog](https://harvey.ai/blog/collaborative-review-tables)). Loopio's "confidence indicators" rate accuracy, trust and completeness, but say nothing about commercial impact ([Loopio](https://loopio.com/platform/confident-answers/)). No competitor in the response-management category shows this well, so it is a differentiator for us.
- *When:* Any line whose fit code is not "Fully met".
- *Pitfalls:* A red-yellow-green flag overload. Reserve colour for consequence and keep the fit code neutral.

### F. Publishing

**P23. Publish gate and preview as the buyer**
- *What:* Before publishing, a checklist shows unreviewed, snoozed, stale and commercial-unapproved lines. A "View as buyer" toggle renders the room with all internal signals (confidence, citations, reasoning, status) stripped out.
- *Best:* Figma's Completed state with a version-history entry. GitHub's merge gating. Fluent 2 Responsible AI says to differentiate AI from non-AI content and make verification easy ([Fluent](https://fluent2.microsoft.design/responsible-AI/)).
- *When:* Every publish.
- *Pitfalls:* Internal signals leaking into the buyer room.

---

## 2. Three interaction models for the line-review workbench

### Model A: Spreadsheet grid ("Matrix")
- **Shape:** Full-width grid. Columns are ID, requirement, draft answer (two lines, truncated), fit code, confidence band, consequence, owner and status. Selecting a row opens a right drawer with the full answer, sentence citations, a highlighted source, a diff and actions. Bulk select sits in the header.
- **Borrow from:** Hebbia, Harvey review tables, Legora, Airtable and Clay.
- **Wins when:** Bid managers need control (allocate, filter, bulk-accept boilerplate, export to the buyer's spreadsheet format). Requirements arrive as a buyer spreadsheet and are answered back into one. The team is already spreadsheet-native.
- **Loses when:** Real reviewing. Long answers get squashed, and there is no "next thing to do". It becomes "an admin grid", the look we want to avoid.

### Model B: Inbox triage ("Queue")
- **Shape:** A left rail of lanes with counts (Needs you · Gaps · Commercial · Check · Confident · Snoozed · Done), then a compact list, then a focused review pane. Keyboard-first: J/K, A/R/E/S, 1-5 for fit code, undo toast. The Confident lane is sampled and then bulk-accepted under policy.
- **Borrow from:** Linear Triage and Inbox, Superhuman Split Inbox, and Elicit's confidence flags.
- **Wins when:** The daily work of 3-15 reviewers on a large bid, where most time goes on the 20-40% of lines needing judgement. Drives toward "inbox zero" for each person. Gives the calmest, most premium feel because one thing is in focus at a time.
- **Loses when:** Cross-line consistency (did we answer "SSO" the same way in 14 places?) and section narrative. Needs a "related lines" strip in the pane to compensate.

### Model C: Document section ("Manuscript")
- **Shape:** The bid reads as a document in buyer section order. Each requirement is a block: the requirement in small caps, the answer as prose, the fit code as a quiet margin tag, citations as superscripts, and AI suggestions as tracked-change cards in the right margin. A section outline in the left rail shows progress per section.
- **Borrow from:** Robin AI and Spellbook redlines, Plexus suggestion cards, NotebookLM's source panel, and Figma's section statuses.
- **Wins when:** Narrative or qualitative sections, executive and solution summaries, and the final polish pass. It is the closest to what the buyer will see, so tone and consistency show up. Senior sign-off ("read it as the buyer would").
- **Loses when:** Volume triage, assignment and counting. It doesn't scale to 2,500 atomic compliance lines.

### Recommendation
Build **B (Queue) as the default workspace**, with **A (Grid) as a toggle on the same data** for bid managers, bulk work and export, and **C (Manuscript) as the pre-publish read** that also serves as "preview as buyer". All three share one data model, one status ladder, one keyboard map and one source panel. The data and the source panel stay put across views, and only the arrangement changes. If only one can ship first, ship B with a basic grid toggle. It delivers the time saving (confidence routing plus keyboard verdicts) and the calm feel.

Scoring (1-5, higher is better):

| | Review speed | Control and bulk | Consistency | Premium feel | Build effort (5 = least) |
|---|---|---|---|---|---|
| A Grid | 2 | 5 | 4 | 2 | 4 |
| B Queue | 5 | 3 | 2 | 5 | 3 |
| C Manuscript | 2 | 1 | 4 | 4 | 2 |

---

## 3. Visual direction: deep green and gold, a prestigious internal product

**What to take from each reference, and how not to clone it**

| Reference | Take | Avoid |
|---|---|---|
| Linear | Dimmed navigation, few and small icons, fewer softer dividers ("felt not seen"), limited accent use, warm-neutral greys, a display face for headings only, themes from three variables (base, accent, contrast) in LCH ([redesign](https://linear.app/now/how-we-redesigned-the-linear-ui), [refresh](https://linear.app/blog/behind-the-latest-design-refresh)) | The near-black default, purple accent and exact sidebar geometry, which are instantly recognisable |
| Stripe | Perceptually uniform palette where AA contrast is built into the scale ([blog](https://stripe.com/blog/accessible-color-systems)). Risk shown as named levels with an "insights" panel | Gradient-heavy marketing styling inside a work tool |
| Vercel Geist | Strict grid, a mono face for IDs and numbers, shadow-as-border "materials" presets ([Geist](https://vercel.com/geist)) | Pure black and white minimalism, which reads as a developer tool rather than a banking product |
| Superhuman | Speed as aesthetic (under 100 ms, minimal animation), shortcut hints as quiet UI | Forcing keyboard-only use |
| Attio, Mercury, Ramp | Data-dense tables at about 13-14 px with a generous line-height, money shown first, few colours | Their exact palette or blob illustrations |

**Proposed system ("Ledger Green")**
- **Base:** A warm off-white paper surface (around L 98, slight green-yellow tint), not pure white. Dark mode is a deep green-black (around L 12, low chroma, green hue), not neutral grey. That one move makes it unmistakably ours and not a Linear clone.
- **Green does structure, not alarm.** Use deep brand green for the header bar or rail, the primary button and the selected-row indicator only. Keep it out of status, because green used as "success" collides with brand green. Use a separate desaturated teal or a check icon for "Approved".
- **Gold is a signature, used rarely.** Use it for no more than 3 things on any screen: the publish action, the "buyer room" marker, and perhaps the focus ring or the active lane. Never use gold as a warning colour. Gold text fails AA on light backgrounds, so use it as a fill or rule with dark text, or as text only on deep green.
- **Status palette.** Quiet, low-chroma pills, with hue only where action is needed. Weak or No-source lines get a muted amber-ochre (distinct from brand gold, shifted toward orange). Commercial consequence gets a muted claret. Everything else is neutral. Generate every hue in OKLCH at matched lightness, as Linear and Stripe do, so no status shouts louder than another.
- **Type.** A refined humanist sans for UI (Inter or a licensed alternative) at 13-14 px in dense rows and 15-16 px in the review pane. A restrained serif display face for bid titles, section headers and the buyer room only, which supplies the "prestigious" signal. Tabular-figure mono for IDs, counts and money.
- **Density.** Two densities: Compact (grid, 32 px rows) and Comfortable (queue pane, reading measure 68-72 characters). The requirement text is set slightly smaller and greyer than the answer, so the answer is the hero.
- **Depth and borders.** Hairlines at about 8% contrast, used sparingly. Prefer spacing and a 1-step surface tint over boxes. One elevation level for the drawer or source panel, with a soft shadow.
- **Motion.** 120-180 ms ease-out for panel slides and row advance. No bounce. Streaming uses a slow, low-contrast shimmer. The source highlight fades in from a gold tint to a pale tint over about 600 ms, the one moment of "delight".
- **Iconography.** A single thin-stroke set at 16 px, used only where it carries meaning (citation, consequence, lock, snooze). Labels beat icons in the status ladder.
- **Buyer room versus workbench.** The same tokens, a different register. The buyer room uses the serif display face, more white space, green and gold framing, and no internal signals. The workbench is quieter and denser.

**Anti-patterns to avoid:** a rainbow of status colours; confidence percentages; a spinner on every cell; zebra striping plus borders plus shading all at once; gold body text; a green "success" colour that matches the brand; modal dialogs for single verdicts; "AI" sparkle icons on every element (label AI content once per pane, as Fluent advises, not per word).

---

## 4. Open questions for the build
- Calibration. Is our confidence band backed by evidence (library-match score, source recency, past win and loss data)? If not, show the basis ("matched approved answer" or "inferred") rather than a level.
- Who can bulk-accept, under what policy, and is that set per bid or per team? (Linear's Show, Auto-apply, Hide per property type is a good model.)
- Must "Changed" reset on library updates after approval? GitHub and Figma say yes.
- Do we diff against our previous submission for rebids and clarifications? (High value, low effort, once versions are stored.)

## Sources (main)
- Linear: [Triage](https://linear.app/docs/triage) · [Triage Intelligence](https://linear.app/docs/triage-intelligence) · [Redesign](https://linear.app/now/how-we-redesigned-the-linear-ui) · [Design refresh](https://linear.app/blog/behind-the-latest-design-refresh) · [Priority inbox](https://linear.app/changelog/2026-09-03-priority-inbox)
- Harvey: [Review algorithm](https://www.harvey.ai/blog/rebuilding-harveys-review-algorithm) · [Collaborative review tables](https://harvey.ai/blog/collaborative-review-tables) · [Review tables](https://www.harvey.ai/platform/review-tables)
- Legora: [Tabular review](https://legora.com/product/tabular-review)
- Hebbia (third party): [a16z](https://a16z.com/announcement/investing-in-hebbia/) · [OpenAI story](https://openai.com/index/hebbia) · [G2](https://www.g2.com/products/hebbia)
- AlphaSense: [Generative Search help](https://help.alpha-sense.com/hc/en-us/articles/41666587181203)
- Elicit: [Table extraction help](https://support.elicit.com/en/articles/14758168-extracting-data-from-a-table-or-figure-within-a-paper-in-column-answers)
- Consensus: [Meter 2.0](https://consensus.app/home/blog/new-consensus-meter/)
- NotebookLM: [Chat help](https://support.google.com/notebooklm/answer/16179559?hl=en)
- Perplexity (teardown): [Citations teardown](https://ai-design-patterns.pages.dev/teardowns/perplexity/citations)
- Microsoft: [Fluent 2 Responsible AI](https://fluent2.microsoft.design/responsible-AI/)
- Google PAIR: [Explainability + Trust](https://pair.withgoogle.com/chapter/explainability-trust/)
- GitHub: [Reviewing changes](https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/reviewing-proposed-changes-in-a-pull-request) · [Incorporating feedback](https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/incorporating-feedback-in-your-pull-request)
- Figma: [Dev Mode statuses](https://help.figma.com/hc/en-us/articles/26781702258583-Dev-Mode-statuses-and-notifications)
- Superhuman: [Built for speed](https://blog.superhuman.com/superhuman-is-built-for-speed/)
- Clay: [Run progress](https://university.clay.com/docs/run-progress)
- Notion: [Autofill](https://www.notion.com/help/autofill) · Airtable: [AI fields](https://support.airtable.com/docs/using-airtable-ai-in-fields)
- Stripe: [Radar risk evaluation](https://docs.stripe.com/radar/risk-evaluation) · [Accessible colour systems](https://stripe.com/blog/accessible-color-systems)
- Vercel: [Geist](https://vercel.com/geist)
- Robin AI: [Word add-in](https://robinai.com/news-and-resources/robin-university/word-add-in-redline-faster-and-stay-aligned) · Spellbook: [Redline features](https://spellbook.com/learn/contract-redline-software-features)
- Loopio: [Confident answers](https://loopio.com/platform/confident-answers/)
- Shape of AI: [Regenerate](https://www.shapeof.ai/patterns/regenerate)

**Not covered or thin:** Glean, Rogo and Arc were searched lightly or not at all, and little useful UI detail was public. Mercury and Ramp have no published design-system write-ups that we could find, so the table above uses general observation of their style, not cited specifics. Hebbia's and Legora's cell-level UI is not publicly documented.
