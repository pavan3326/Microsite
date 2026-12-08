# What every build agent on Deal Studio must know

Deal Studio is our sales playbook and deal room platform. The studio app is for our own people (sellers, bid team,
content, commercial, admin); the deal room app is what a bank's buying team sees. It is a prestige build: top-tier
output is expected on every screen.

## Read before you start
- app/PARALLEL_RULES.md (binding: your area, the two-slot heavy lock, memory, ports, no commits)
- app/README.md, app/BUILD_PLAN.md, app/DECISIONS.md
- scope/data/screen_policy.py (who sees and does what, per screen and field), scope/data/masters.py (journeys UJ,
  events EV, entities, lists), scope/data/scope_items.py (your SC items, read in full)
- design/01_strategy.md, design/02_architecture.md, design/03_persona_journeys.md (under D:\Microsite\Deal_Studio)
- The house pattern, full stack: bid set-up (api bidsetup package, V110 to V112, features/bid-setup, wc-api
  domains/bid-setup, contracts/bid-setup.yaml, tools/parity/bid-setup-calls.mjs). Copy its shape, not its scope.

## How we build
- The spec decides WHAT (scope items, screen policy, persona journeys). The existing code decides only the house
  pattern. Before any line of code ask: which scope item or journey says this? If none does, it is a product decision:
  take the way a well-run bank sales desk works, ship it as a setting with a safe default, and write it under
  Decisions in your report. Nothing waits on an answer from anyone.
- Persona disclosure: one screen per task. Each field resolves to edit, read or hidden per persona from the
  generated policy. The service omits hidden fields (never sends null), returns an `access` map per record, and
  refuses with RFC 9457 problems (ACCESS-SCREEN, FIELD-READ-ONLY, FIELD-HIDDEN, VAL-*, VERSION-STALE, ...).
  Writes take If-Match; creates take Idempotency-Key. Audit every change. The NoStoreFilter already stops browser
  caching of per-person answers; do not undo it.
- Contract first (wc-api/contracts/<area>.yaml, run contracts:check), then the stand-in in wc-api, then screens on
  the stand-in, then the service behind the same contract, then parity: 0 differences against a live service run
  with --dealstudio.business-date=2027-01-11.
- Seed realistic demo data (plausible people, banks, figures, dates around Jan 2027). Use the existing demo people.

## Skills: invoke them explicitly with the Skill tool; they will not run on their own
1. ui-ux-master first. Run STRATEGY from the persona journeys (what business event is this, when does this screen
   apply, who decides, how do they find out), then ARCHITECTURE (your call: page, panel or step; what is in the menu;
   the alternative you rejected), then INTERACTION from its UX-CONTRACT.md.
2. frontend-ui-developer to build, rendering and looking during the build, not only at the end.
3. dataviz before any chart, meter, KPI row or status colour.
4. impeccable critique on the rendered screenshots; fix every block.
5. code-review at high on your diff; fix what it finds.
Report which skills ran and what each changed. If one could not run as intended, say so.

## Screens: the standard
- Symphony through the wc-ui components and tokens only (Lato, Forest Green header, Aurum for interaction, Slate
  neutrals, Lucide icons, 38 px controls, 8 px radius). No hard-coded colours, sizes or fonts. Dark mode works.
- AA contrast. Keyboard reachable with visible focus. Holds at 390 px with nothing clipped.
- Every state: loading, empty, filtered-empty, error, refused, read-only, one item, many items.
- Words: plain, short sentences in our voice ("we"). No long dashes, no section symbol, no AI phrasing, no spec text
  on screen. No internal terms on any screen: no codes like SC- or DS-, no file names, ports, "mock", "stand-in",
  "tenant", "SIT", internal codenames. No real client or prospect names; use the demo banks.
- Verify before you report: Playwright at 1440 and 390, light and dark, as every persona the screen policy lists,
  0 console errors, no horizontal scroll, a scan of rendered text for internal terms. Drive the real flow (create,
  edit, refuse, approve), not just page loads. Look at the screenshots yourself. Save them in app/_verify/<area>/.

## Your report (send it with SubagentHandback; it is the only thing I see)
In plain words first: what a user can now do. Then: files changed, tests and their counts, parity result, the
Playwright result and screenshot folder, skills and what each changed, decisions taken, policy rows added, open
items. Say plainly what you did not run or could not verify.
