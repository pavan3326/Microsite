---
title: eMACH Insights — UX quality bar and release gate
status: active
owner: Insights product team
created: 2026-11-30
applies_to: every Insights screen built or changed from Direction B (answer first) onwards
---

# eMACH Insights — UX quality bar

A screen is not done until it passes every gate below. "Looks good" is not a gate. If a gate cannot be met, that is an open item raised with the product owner, never a quiet waiver.

Reference class (quality, not copying): Tableau Pulse, ThoughtSpot, Power BI with Copilot answers, Linear, Stripe Dashboard. We aim to be as clear as those, and better than them for a wealth business user.

## 1. Usability tests — task, persona, target

Each task is run two ways:
1. **Scripted.** Playwright drives the task on DIB data, at 1366×768 and 390×844. It records clicks, elapsed time and dead ends.
2. **Persona walk-through.** An independent reviewer works through the task as the persona, thinking aloud from screenshots only, with no source code. It reports every hesitation, wrong click and unclear word.

| # | Persona | Task | Pass |
|---|---|---|---|
| T1 | Head of Wealth | "Is AUM up this month, and why?" | Answer and the main driver visible within 30 s, 0 clicks from Home, no scrolling at 1366×768 |
| T2 | Head of Wealth | Find the clients who hold equity funds but no sukuk, and start a call list | ≤ 4 clicks, ≤ 60 s, client count consistent everywhere it appears |
| T3 | Relationship manager | "Who should I call today, and why?" | List and reasons visible on arrival; one tap to act; works at 390 |
| T4 | MIS analyst | AUM by branch vs last month, as a table, saved and added to a dashboard | ≤ 60 s, ≤ 8 clicks, no dead end |
| T5 | MIS analyst | Ask a question with a word Ask does not know | Warning names the word and offers a one-click way to do it |
| T6 | Branch head | Dashboard: filter to my branch by clicking it, then clear the filter | Every tile reacts and shows the filter; one clear action restores |
| T7 | Head of Operations | "Can we open the day? What will miss cut-off?" | Answer on arrival; no "not connected" text; next action one click |
| T8 | Compliance officer | "Which breaches do I open a case on first?" | Ranked list on arrival with reason and action |
| T9 | Any | Export what I am looking at to Excel and PDF | Opens with business headers, the right scope, local time |
| T10 | Any (Arabic) | T1 in Arabic | RTL layout correct, numbers and dates correct, nothing clipped |

## 2. Hard gates (block release)

**Layout and answer**
- The first meaningful answer (headline plus evidence) sits above the fold at 1366×768 and at 390×844.
- One primary action per area. Secondary actions are quiet (link or menu).
- No banner taller than one line for a non-critical message.
- The empty state alone carries examples; once there is a result they collapse.

**Words and numbers**
- No internal codes, table names, config keys or hashes anywhere on screen. Technical detail lives only in an explicit "Technical detail" expand row, for admins.
- Every amount carries its currency and uses short scale (AED 1.4B, AED 602.6M).
- Counts are grouped (1,438) and never carry a currency.
- Zero, missing and not-available are three different displays.
- One as-at date per screen: the business date. Data freshness is a quiet second line.
- Every headline sentence is produced by rules from the numbers shown. Every figure in it must be visible in its evidence chart or table.
- Plain business words: no "tenant", "closing", "σ", "variant", "mtd".

**Charts**
- The chart type serves the question.
- Ordinal dimensions (risk, age band) are in their natural order.
- Donut and pie charts show values and a total; small slices are grouped as "Other" with the detail on hover.
- Axes and units are labelled, numbers right-aligned in tables, colours validated for both themes (dataviz validator).

**Motion** (tokens in the design system, never ad-hoc)
- `--motion-fast: 150ms`, `--motion-base: 240ms`, `--motion-chart: 600ms`; easing `cubic-bezier(.2,.8,.2,1)` (ease-out).
- Chart entry: bars grow from the baseline with a 20–30 ms stagger; lines draw left to right; donuts sweep.
- Data change (period, compare, filter, currency) MORPHS the existing chart (setData / update). Never destroy and redraw.
- KPI count-up runs only on first load, ≤ 600 ms.
- Drill keeps context: the clicked element expands into the detail (View Transitions API, with a fade fallback).
- A refreshed value gets a subtle highlight. Nothing bounces, nothing moves under the cursor.
- With `prefers-reduced-motion`, every state is instant. This is verified, not assumed.

**Accessibility**
- WCAG 2.2 AA contrast (text ≥ 4.5:1, UI ≥ 3:1) in light and dark.
- Full keyboard path for every task, with a visible focus ring.
- Every chart has an accessible summary and a table alternative.
- Lighthouse accessibility score ≥ 95 on every screen.

**Resilience**
- Holds at 390 px, at 200% zoom, and with a 3× long name and a 12-digit number.
- Loading, empty, filtered-empty, error and partial states are designed for every tile.

**Performance**
- Skeleton appears in under 100 ms.
- Cached answer in under 1 s; live answer in under 3 s, with progress shown.
- No layout shift after the answer lands (CLS < 0.05).
- Zero console errors.

**Platform**
- Works on DIB (AED, GST) and k1-sit (INR, IST) with no code branch per bank.
- Arabic is rendered and checked.

## 3. Process per screen (who owns what)
1. **STRATEGY** (product owner): which business question the screen answers, for whom, and what they do next. One paragraph, from the persona jobs in the catalogue.
2. **ARCHITECTURE** (orchestrator): what leads, what is a drawer, what is disclosed, plus the rejected alternative. At most 3 lines.
3. **INTERACTION** decision pass (UX contract section 90): ordering, defaults, states, motion, focus, responsive behaviour. Resolved before code.
4. **IMPLEMENT** with a render loop: look at it after the skeleton, after each section, and after the responsive pass.
5. **CRITIQUE**: an independent dual-agent Impeccable critique (design review plus detector), never self-review alone. Pass mark **≥ 32/40** on Nielsen, with no P0 or P1 open.
6. **USABILITY**: the T-tasks for that screen, scripted and walked through. All pass.
7. **GATE**: every hard gate above, with screenshot evidence at both widths, both themes and reduced motion.
8. Only then shown to the user.

## 4. Scorecard
The release report lists each screen with:
- Nielsen score;
- T-task results (time, clicks, pass/fail);
- hard gates passed;
- open polish items.

Today's baseline (30-Nov-2026 review): 21/40.
