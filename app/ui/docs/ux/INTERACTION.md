# eMACH Insights — Interaction decisions (binding)

Status: binding on every feature build (UX contract §90 Decision Pass → §91 implementation constraint).
An unresolved question routes back here, never to a local guess. Precedence:
explicit requirement → existing eMACH/PMS UI convention (wc-ui, wc-core) → domain convention → this file.

Sources of WHAT: `D:\Wealth-Knowledge-Garden\KB\product\insights\semantic_catalogue\` (domains, measures,
events, status ladders) and the persona jobs in `_jobs.yaml`. Sources of HOW: wc-ui / wc-core components and
tokens copied from the PMS UI. No new visual language, no hard-coded colours, spacing or fonts.

## 1. Information architecture (decided — do not re-open in a feature)

| Decision | Rule |
|---|---|
| Home | One landing per person, **A · Briefing** layout: greeting + scope, compact KPI strip, the ranked list that matters for that role (RM: My day; Branch/Region/Head: exceptions; Ops: control tower), side column (what changed, one small breakdown). |
| Working a row | Clicking a worklist / exception row opens **C · Split workspace**: ranked list stays on the left (selection highlighted, position kept), detail on the right. Escape or "Back to briefing" returns with the list state intact (§44). On ≤ 1000 px the detail becomes a routed side panel. |
| Analysis | **B · Cockpit** is a certified dashboard in the Dashboards area (linked KPIs, charts, table; cross-filter; drill). Home KPIs link to it. |
| Scope / drill | Org scope (L0 bank → L1 region → L2 branch → L3 RM book) is a **breadcrumb scope bar** and a URL query parameter `scope=`; every widget on the page honours it. Persona default scope = their entitlement (scope.bank / region / branch / book). Users can drill down, never above their entitlement. |
| Client brief | A **routed side panel** (wc-side-panel / routed-panel) keyed by CIF, opened from any client row; never a full page. Primary action "Open in Customer 360 ↗". |
| Report Studio | Three-pane workspace: catalogue field tree | canvas (table / pivot / chart) with live preview | properties. Not a wizard. |
| Dashboard builder | Edit mode of the dashboard viewer (same route, `?edit=1`). Certified dashboards require "Clone to edit". Add widget = side panel. |
| Regulatory run | Stepped flow: Run → Validate → Review (checker) → Approve → File. Back is safe; the summary is shown before commit (§45). Maker and checker must differ — disabled with reason if same person (§14, §58). |
| Data Catalogue | Master-detail: searchable tree (area → domain → measure) left, detail right. |

## 2. Shared behaviours

**Ordering (§81)** — every list has an intentional default order, stated in its header:
worklist / exceptions → priority score desc; tables of org units → AUM desc; clients → AUM desc;
events / runs / audit → time desc; catalogue → area, then name. Column-header sort toggles; the active sort shows an arrow.

**Alignment & numbers (§8, §31–33, §72)** — text left; numbers, amounts and percentages right with tabular
numerals. Amounts use the market formatter from wc-core (Indian grouping and ₹ Cr / L for the India demo
market); always show the unit; never mix currencies in one total. Percent vs points: "+2.1%" is relative change,
"+2 bps" / "+0.4 pts" are point changes. Missing = "—" with a tooltip reason; zero = "0"; not applicable = "n/a" (§75).
Negative money uses the money-negative token and a minus sign, never colour alone.

**Dates (§30)** — "25 Nov 2026"; date-time "25 Nov, 08:12"; relative ("2 min ago") only for freshness.
Business date comes from the session (wc-core business-date service), not the browser clock.

**Freshness (§54)** — every page and every widget shows its as-at stamp: daily tier "Data as at 25 Nov, 08:12";
live tier "Live · refreshed 2 min ago". Live refresh never re-orders a row under the cursor; selection is kept.

**Severity (§24)** — one enum everywhere: critical · high · medium · low, mapped to the wc severity tokens and
always paired with a text label or glyph (!, H, M, L). Never red for emphasis.

**States (§26–28, §75–76, §87–88)** — every data region uses `WcRegion` + `wc-state`: loading (skeleton keeping
geometry, no spinner flash < 300 ms), empty (first use vs filtered-empty vs no permission — different copy and a
next step), error (what failed, what is still shown, retry), partial (render valid parts, flag the failed part).
Measures whose catalogue status is config_needed / external_feed show a "Not connected — set up in Admin" state, never zero.

**Search (§10)** — header search is global (clients, reports, dashboards, measures); scope shown in results;
debounced 250 ms; query kept on back navigation.

**Filters (§11–12)** — active filters as removable chips + "Clear filters"; filters, sort, scope, selected row
and scroll position survive navigation and are URL-addressable where shareable (dashboards, reports, scope).

**Actions (§14–16)** — one dominant primary per surface (aurum button); verbs ("Run report", "Approve filing",
"Open client"); disabled actions explain why (tooltip + inline reason); double-submit prevented; destructive
actions name the object and offer undo where possible.

**Deep links (§17, §35)** — Insights shows and routes; the eMACH portals act. Every "act" button uses the route
contract (`core/links/portal-routes.ts`): target portal, path, required parameters (cif, orderNo, alertId,
fileName, breakId) and the role allowed. In the demo the targets open a stub page that names the destination and
parameters. Link text names the destination ("Open in Customer 360 ↗"); external targets open in a new tab with
the ↗ glyph.

**Worklist (My day)** — one row per client, top reason first, other reasons as chips; priority = severity
weight (critical 100, high 60, medium 30, low 10) × urgency (overdue min(1 + days/7, 3); upcoming 1 − days/window,
floored at 0.2) × client weight (1 + log10(max(AUM / band floor, 1))). Built after data is ready. Row actions:
"Open client" (primary), "Log outcome" (contacted / not now / follow-up date — writes back through the RM Portal
link; the row is suppressed until the follow-up date), "Not now" (snooze 3 days; critical items cannot be snoozed).

**Charts (§41)** — through `wc-chart-card` only (Highcharts; chart ⇄ table toggle for accessibility); axes and
units labelled; missing points not bridged; the colour order follows the wc chart theme. Clicking a bar/slice
drills or cross-filters, and the active filter appears as a chip.

**Tables (§9)** — `wc-data-table`; decision columns first; sticky header; column chooser and export menu where
the table is a report; export scope explicit (filtered / all) with a meaningful filename.

**Keyboard & focus (§47–49)** — every workflow mouse-free; visible focus ring (wc focus token); after closing a
panel focus returns to the row that opened it; Esc closes panels and exits edit mode (with discard prompt if dirty).

**Responsive (§5, §69)** — desktop-first; at ≤ 1000 px two-column layouts stack; the split view becomes list +
routed panel; at 375 px Home shows KPI strip (2 columns) + the ranked list only; tables scroll horizontally inside
their card, never the page. 200 % zoom must not clip.

**Personal data (§73)** — names visible to entitled roles; identifiers (PAN, CKYC, account numbers) masked by
default with a deliberate reveal for pii.unmask holders (reason captured, logged).

**Copy (§62)** — plain business words from the catalogue's measure names; no table names, ids or jargon on
screen; every string through i18n keys (no literals — i18n-check enforces it).

## 3. Persona landing table

| Persona | Lands on | Primary list | Scope |
|---|---|---|---|
| Head of Wealth | Home · Today's briefing | Bank exceptions | Bank |
| Regional Head | Home · Briefing | Region exceptions + branch league | Region |
| Branch Head | Home · Briefing | Team exceptions + RM league + approvals tile | Branch |
| RM | Home · My day | Ranked clients | Own book |
| Head of Operations | Home · Control tower | Live exceptions (feeds, cut-offs, queues, settlement, recon, BOD) | Bank |
| Compliance maker | Regulatory · Filing calendar | Filings due / runs | Bank |
| Compliance checker | Regulatory · Awaiting review | Runs pending check | Bank |
| MIS Analyst | Report Studio | Recent reports | Bank |
| Report Admin | Admin · Certification queue | Items awaiting certification | Bank |

## 4. Self-service building — Report Studio, dashboards, publish & share (decided 25-Nov-2026)

Reference render: `D:\Wealth-Knowledge-Garden\output\product\reporting\eMACH_Insights_Studio_Options.html` (blend C + A + B chosen).

**Report Studio = Ask bar + Guided steps + optional Pivot mode**
- **Ask bar (top)**: type a question in business words; it is mapped to certified catalogue terms and shown back as
  editable chips ("I read this as: AUM (closing) · Net new money by RM where Business line = Islamic · Q3 vs Q2 ·
  your team"). Ambiguous words ("revenue": fees or trail?) are confirmed before answering, never guessed. Unknown
  words say so and suggest the nearest catalogue terms.
- **Guided steps (default canvas)**: 1 What to measure → 2 Break down by → 3 Filter and period. Each step shows
  suggestions from the catalogue (top 3, ranked by what the persona uses most). Chips are removable; "+ add".
  The preview updates live (debounced 400 ms) with a suggested visual (bar / line / table / pivot / KPI) the user can switch.
- **Checked for you**: a quiet panel explains semantics the engine applied (point-in-time measure shows closing value;
  currencies not mixed; combination not allowed and why — from the bus matrix, with a suggested fix).
- **Pivot mode (analysts)**: field shelves (Rows, Columns, Colour, Filters) and calculated fields with declared
  aggregation; toggle preserves the same query. Not shown to roles without report.build.
- **Catalogue pane**: grouped by business question (Holdings & AUM, Flows, Who, What, When…), search, certified badge,
  hover/focus shows definition and version.
- **Never lose work**: autosave as personal draft every change ("Saved 10 s ago"); undo/redo (Ctrl+Z / Ctrl+Y);
  leaving with unsaved edits is impossible because nothing is ever unsaved.

**Save → Pin → Share → Deliver/Publish (one flow, same everywhere)**
1. **Save**: personal draft; name and folder suggested from the question.
2. **Pin to dashboard**: choose or create; the tile keeps linked filters (scope, period) and drill; certified
   dashboards are cloned first (explain why).
3. **Share**: people, teams, roles; can view / can edit. **"Preview as <recipient>"** renders exactly what that person
   will see (their scope); sharing never widens scope. Restricted domains cannot be shared (button disabled with reason).
4. **Deliver**: schedule after data is ready (EOD trigger), PDF / Excel / both, bursting per recipient scope.
5. **Publish**: "Request certification" sends to the Report admin queue; certified items show the badge, definition
   and version; edits to certified items create a new draft version.

**Dashboards** — viewer = Cockpit (linked KPIs, charts, table; click to cross-filter, chips show active filters;
drill by scope); edit mode (`?edit=1`): add widget (from a saved report, or the same Ask/Guided builder in a side
panel), drag/resize on a 12-column grid with keyboard alternatives (move/resize buttons), remove with undo.

## 5. Usability gate (must pass before any self-service area is "done")

Scripted Playwright tasks on the rendered app (Demo Bank), counting steps, time-to-first-answer and dead ends; each
must succeed without help text:
1. Priya (Branch Head): "AUM and NNM by RM for Islamic clients, last quarter vs the one before" → pin to a new
   "Kolkata team" dashboard → share with her RMs (view) → preview as one RM → schedule Monday 08:30. Target ≤ 12 actions.
2. Rohan (RM): from My day, open the top client, then ask "my clients with idle cash over 25 lakh" and export to Excel.
   Target ≤ 6 actions.
3. Ananya (Head of Wealth): from the briefing KPI "Net new money", drill West → Mumbai Fort → an RM, then save the view
   as a personal dashboard and share with Vikram. Target ≤ 8 actions.
4. Sana (MIS): build a pivot of revenue by product family × region with YoY in Pivot mode, add a calculated field
   (revenue yield bps), request certification. Target ≤ 15 actions.
5. Kabir (Ops): from the control tower, open the oldest recon break and follow the deep link to the Operations Portal
   recon screen. Target ≤ 3 actions.
Plus an independent UX critique (Impeccable) of Studio, dashboard edit mode and the share dialog. Blocks route back
to the owning stage.


## 6. Worklist backlog rule (decided 26-Nov-2026, after real K1 SIT data)

Real data showed items overdue for years (KYC, no contact) filling the top of every RM's list. Rules:
- Overdue urgency is capped at 3 (reached at 14 days overdue).
- Items overdue more than 90 days move to a separate **"Long overdue"** group below My day (collapsed, with a count
  and its own sort by value); they never push today's items off the top. Configurable per tenant
  (`backlog_after_days`, default 90).
- My day shows the top 25 by score; the rest are reachable with "Show all" (server-side paging).
