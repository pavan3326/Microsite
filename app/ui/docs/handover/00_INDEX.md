# eMACH Insights front end: technical handover

**Status:** handover set, written 1 Dec 2026 against the workspace at `D:\eMACH-Insights-UI` (branch `integrate/v3`, commit `3ec180a`; written on branch `docs/handover`).
**Audience:** the team taking the front end over: Angular developers, QA engineers, DevOps, and backend developers who need to know what the front end expects.
**Purpose:** you can understand, run, extend and ship eMACH Insights without asking the original authors.

## What this set is, and what it is not

This set is the **map**. It says how the pieces fit, where each pattern lives (file and line), and the exact steps for common changes. It links to the existing workspace documents rather than repeating them. Where the code and an older document disagree, the table at the end of this page says so and says which one is current.

Every statement is grounded in a file in the workspace. Anything that does not exist yet (a CI pipeline, a real identity provider) is stated as missing. Suggestions are labelled **Recommendation**. Line numbers are as of commit `3ec180a`.

| # | Document | Read it for | Written by |
|---|---|---|---|
| 00 | [00_INDEX.md](00_INDEX.md) | This page: reading order, versions, glossary, known drift | Front-end handover |
| 01 | [01_ARCHITECTURE.md](01_ARCHITECTURE.md) | The big picture: app shell, routes, capabilities, stores, API client, interceptors, Demo Bank mock vs live backend, "Connect to", i18n, charts, theme, feature flags | Front-end handover |
| 02 | [02_WORKSPACE_AND_LIBRARIES.md](02_WORKSPACE_AND_LIBRARIES.md) | The four projects, folder maps, import rules, ownership, tools | Front-end handover |
| 03 | [03_PATTERNS.md](03_PATTERNS.md) | Cross-cutting patterns with real code excerpts | Front-end handover |
| 04 | [04_HOW_TO.md](04_HOW_TO.md) | Recipes: add a screen, an API operation, text in en-GB and ar, a chart kind, a Try example, a capability; point the UI at a backend; build for production | Front-end handover |
| 05 | [05_QUALITY_AND_CI.md](05_QUALITY_AND_CI.md) | Tests (12 groups), lint, i18n gates, build budgets, the UX quality bar, definition of done, release packaging | Front-end handover |
| | [UX_QUALITY_BAR.md](UX_QUALITY_BAR.md) | The product's UX release gate: usability tasks, hard gates, per-screen process. A copy of the product team's document (30 Nov 2026) | Insights product team |
| | `backend/` | The Insights service (K1_INSIGHTSSERVICES), its contract implementation, configuration and catalogue | Backend handover (separate writer) |
| | `backend/CLOUD_DEPLOYMENT.md` | Containers and cloud, AWS first (EC2 pilot, ECS Fargate), plus Kubernetes: images, settings, secrets, networking to eMACH, health checks. The web image and compose file are `deploy/web/` and `deploy/compose/` | Cloud kit (2 Dec 2026) |
| | `backend/TOMCAT_DEPLOYMENT.md` | Deploying on Apache Tomcat 10.1+: `InsightsServices.war` and `insights-ui.war`, `setenv`, the UI's `config.json` (API root) and deep-link fallback, smoke test, upgrade and rollback. The UI side is built by `tools/package_tomcat_war.py` from `deploy/tomcat/` (2 Dec 2026) | Backend handover |

## Reading order by role

**Angular developer (new to the codebase)**
1. This page, then [01](01_ARCHITECTURE.md) and [02](02_WORKSPACE_AND_LIBRARIES.md).
2. [`docs/ux/INTERACTION.md`](../ux/INTERACTION.md): the binding interaction decisions (information architecture, ordering, states, disabled-with-reason, deep links).
3. [`docs/dev/API.md`](../dev/API.md): the Insights API narrative (catalogue, tenancy, scope, the query engine). The contract is `projects/wc-api/contracts/insights.yaml`.
4. [03_PATTERNS.md](03_PATTERNS.md), then a recipe in [04_HOW_TO.md](04_HOW_TO.md).
5. [`docs/dev/DEMO_DATA.md`](../dev/DEMO_DATA.md): what the Demo Bank contains, so you know what a screen should show.
6. [UX_QUALITY_BAR.md](UX_QUALITY_BAR.md) before you call a screen done.

**QA engineer**
1. This page and [05_QUALITY_AND_CI.md](05_QUALITY_AND_CI.md).
2. [`release/kit/README.md`](../../release/kit/README.md) section 1: run the demo, switch persona, switch data source, journeys worth walking.
3. [UX_QUALITY_BAR.md](UX_QUALITY_BAR.md): the T1 to T10 usability tasks and the hard gates.
4. [`docs/ux/INTERACTION.md`](../ux/INTERACTION.md) section 5: the usability tasks with their action counts.
5. [01](01_ARCHITECTURE.md) section 7: the forced-error and slow-mode switches (`?__mock_error=`, `?__mock_latency=`), development builds only.

**DevOps**
1. This page and [05_QUALITY_AND_CI.md](05_QUALITY_AND_CI.md) (recommended pipeline, budgets, packaging).
2. [01](01_ARCHITECTURE.md) section 6 (build configurations and the backend switch) and [04](04_HOW_TO.md) sections 7 and 8.
3. [`release/kit/README.md`](../../release/kit/README.md) section 1 (hosting, caching) and [`release/kit/serve.mjs`](../../release/kit/serve.mjs); `deploy/demo/` (Dockerfile, nginx.conf, web.config).
4. `backend/` for the service's ports, configuration and CORS.
5. `backend/CLOUD_DEPLOYMENT.md` for containers and cloud (AWS first), with `deploy/web/` (nginx image: the app, the API proxy, security headers) and `deploy/compose/` (one machine).
6. On Tomcat: `backend/TOMCAT_DEPLOYMENT.md`, then `tools/package_tomcat_war.py` for `insights-ui.war`.

**Backend developer**
1. `backend/`, then [`docs/dev/API.md`](../dev/API.md) and `projects/wc-api/contracts/insights.yaml`.
2. From this set: [01](01_ARCHITECTURE.md) sections 5 to 7 (HTTP pipeline, the tenant header, how calls reach you) and [03](03_PATTERNS.md) sections 6 and 7 (what the UI does with errors, not-connected measures and conflicts).
3. The Demo Bank mock as the executable reference: `projects/wc-api/src/lib/domains/insights/*.mock.ts` and its specs.
4. [`docs/dev/MERGE_BACKLOG.md`](../dev/MERGE_BACKLOG.md): contract additions the screens asked for.

## Versions (from `package.json` and the installed `node_modules`, 1 Dec 2026)

| Item | Declared in `package.json` | Installed |
|---|---|---|
| Node | not pinned; `packageManager: npm@10.9.2` | 22.23.3 on the build machine |
| Angular (`core`, `common`, `forms`, `router`, `platform-browser`, `compiler`) | `^22.0.0` | 22.2.0 |
| Angular Material, CDK, animations | `~22.2.0` | 22.2.0 |
| Angular CLI, `@angular/build` | `^22.0.7`, `^22.2.0` | 22.2.0 |
| TypeScript | `~6.0.2` | 6.0.3 |
| RxJS | `~7.8.0` | 7.8.2 |
| `@jsverse/transloco` (UI text) | `^8.4.0` | 8.4.0 |
| `@lucide/angular` (icons) | `^1.48.0` | 1.48.0 |
| `highcharts` (charts; commercial licence) | `12.2.0` (exact) | 12.2.0 |
| `highcharts-angular` | `~3.0.0` | 3.0.0 |
| `@fontsource/lato` (Symphony typeface) | `^5.3.0` | |
| Vitest (through `@angular/build:unit-test`), jsdom | `^5.0.0`, `^30.0.0` | 5.0.2, 30.1.1 |
| ESLint, `angular-eslint`, `typescript-eslint` | `^10.9.1`, `22.5.0`, `8.69.0` | 10.11.0, 22.5.0 |
| Prettier | `^3.8.1` | 3.9.9; `.prettierrc`; no format script, no format check |
| `ng-openapi-gen` | `^1.1.0` | installed, **not wired to any script**: models are kept by hand |
| Python tools | | `tools/keycrawl.py` needs Playwright for Python; `tools/gen-reference-data.py` and `tools/check_contracts.py` need PyYAML |

**Recommendation:** pin Node with an `engines` field and an `.nvmrc` (neither exists), so CI and laptops use the same 22.x.

**Git.** The workspace is a git repository with **no remote configured** (`git remote -v` is empty, 1 Dec 2026). Feature work happened in worktrees under `.worktrees/` (ignored by `.gitignore`), merged into `integrate/v3`. **Recommendation:** push the repository to the team's Git server before any other change; the pipeline in [05](05_QUALITY_AND_CI.md) assumes it.

## Glossary of house terms

| Term | Meaning | Where it is defined or used |
|---|---|---|
| **eMACH Insights** | The reporting and analytics module of eMACH Wealth: ad-hoc analysis and dashboards for the business. Formal and regulatory reporting belongs to Intellect CT SIGMA. | `README.md`; `core/features.ts:4-7` |
| **Insight Builder** | The self-service analysis workspace: Ask bar, catalogue field tree, canvas (table, pivot or chart), properties. Renamed from "Report Studio" on 26 Nov 2026: the route is `/insight-builder` (old `/report-studio` redirects) but the code folder, capability (`area.reportStudio`), text scope (`reportStudio`) and screen id (`INS-RST-01`) keep the old name. | `app.routes.ts:125-130`; `features/report-studio/` |
| **Saved views** | The library of saved reports, their runs and schedules, and saved segments. Renamed from "Report library": route `/saved-views` (old `/report-library` redirects); code `features/report-library/`, capability `area.reportLibrary`, scope `reportLibrary`, screens `INS-RLB-*`. | `app.routes.ts:128,130`; `report-library.routes.ts` |
| **Catalogue (semantic catalogue)** | The governed list of what can be asked: areas, domains (a fact at a grain), measures, dimensions, events, status ladders, templates. Served by `listCatalogue*` operations; browsed in the Data catalogue area. The demo copy is `wc-api/src/lib/domains/insights/demo/catalogue.generated.json`. | `docs/dev/API.md` section 1 |
| **Measure** | A number the catalogue declares, id `m.<name>` (for example `m.aum`, `m.nnm`). Asked with an optional **variant** (`mtd`, `fytd`, `prior_period`, `vs_target`…). | `docs/dev/API.md` sections 1 and 4 |
| **Dimension** | An attribute to break a measure down by, id `dim.<name>.<attribute>` (for example `dim.org.branch_code`). | `docs/dev/API.md` section 1 |
| **Query** | `POST /insights/query` (`runQuery`): the one engine every widget, view, KPI and answer compiles to. | `docs/dev/API.md` section 4 |
| **Not connected** | A measure whose source is not set up. Shown as "not connected", never as zero. | `docs/dev/DEMO_DATA.md` "Invariants"; `ResultStatus` in `shared/result-view/result-view.model.ts:23` |
| **Segment** | A saved client population ("Clients who hold equity funds but no sukuk"), built in Insight Builder and applied as a client filter. Listed under Saved views, Segments (`INS-RLB-06`). | `features/shared/population/segment.store.ts`; `insights-segments.mock.ts` |
| **Answer card** | The answer block of an Ask: a one-line answer sentence produced by rules from the figures shown, then the evidence chart or table. On Insights, Ask (`data-testid="INS-INS-03__answer"`) and in Insight Builder's Ask bar. | `features/shared/ask/answer-sentence.ts`; `insights/ask/ask.page.html:22` |
| **Try example** | One-click example questions under the Ask bar ("Try: Trend · AUM by month"), each opening with the chart that suits it. | `report-studio/parts/ask-bar.component.ts:61-67,272-278` |
| **Tenant / data source** | Whose data the app reads: `demo` (Demo Bank, in the browser), `k1-sit`, `dib` (eMACH databases through the backend). Sent as `X-Insights-Tenant`. Users see it as "data source" and choose it in **Connect to** on the sign-in page. | `core/tenant/`; `docs/dev/API.md` section 2 |
| **Demo Bank** | The synthetic Indian private bank behind the in-browser mock (2,000 clients, 48 RMs, business date 25 Nov 2026). | `docs/dev/DEMO_DATA.md` |
| **Scope** | The org level a page is looking at: `L0:BANK`, `L1:NORTH`, `L2:BR-KOL-01`, `L3:RM-1042`. A URL parameter `scope=`; the server clamps it to the person's entitlement. | `docs/dev/API.md` section 3; `features/shared/scope-bar/` |
| **Persona** | One of nine demo people with a role and a data scope (`how`, `rgh`, `brh`, `rm`, `ops`, `cmk`, `cck`, `mis`, `adm`). | `core/auth/demo-directory.ts:257-267`; `core/mock/session.seed.ts` |
| **Capability** | A string such as `area.dashboards` or `dash.share` that the session grants. The UI hides what is not granted; the server must still enforce it. | `core/capabilities.ts` |
| **Entity, display market** | The legal entity the data belongs to and how its numbers read (locale, digit grouping, currency, fiscal year), from `GET /insights/me`. | `core/market.ts:72-125` |
| **Business-line wording** | Entity-scoped terminology (an Islamic entity reads Takaful, Financing, Profit rate). | `core/locale/terminology.ts`, `terminology.interceptor.ts` |
| **Worklist, exception** | Home's ranked lists: the RM's clients to act on today (My day), and grouped problems for managers. | `features/home/`; `docs/dev/DEMO_DATA.md` "Invariants" |
| **Control tower** | The operations board (`INS-OPS-01`), on Home for `ops` and at `/ops-board`. | `features/ops-board/` |
| **Portal link** | Insights never writes to eMACH; actions open the eMACH portal that owns them through the route contract `GET /insights/links`. | `features/shared/portal-link/` |
| **Certified** | A dashboard or view the bank has approved as its governed version (`dash.certify`). | `core/capabilities.ts:22-23` |
| **Screen id (`INS-*`)** | The route's `data.screenId` and the prefix of each `data-testid` (`<screenId>__<part>`), for example `INS-RST-01__try`. | `docs/dev/BUILD_PLAN.md` "Build rules" |
| **`WcRegion`** | The shared helper for one independently loading page region (loading, ready, empty, error, stale). | `wc-core/src/lib/state/region.ts` |
| **Mock domain, pass-through** | The per-domain switch that decides which calls the in-browser mock answers and which go to the network. | `core/mock/mock-domains.ts` |
| **Symphony** | Intellect's mandated design system; its tokens are in `wc-ui/src/styles/_primitives.scss` and `_usage.scss`. | `projects/wc-ui/src/styles/` |
| **`wc-` / `ins-`** | Selector prefixes: `wc-` for library components, `ins-` for the app's own. Enforced by lint. | `projects/insights-workspace/eslint.config.js:14,22` |

## Where the code and older documents disagree (found 1 Dec 2026)

The code is current unless stated. This handover changed no app code; the items are recorded for the next owner.

| # | Document says | Code or evidence shows | Action |
|---|---|---|---|
| 1 | `README.md`: "State (26 Nov 2026): infrastructure only… No feature screen is built" | Every area has screens (`features/*/pages`, 266 feature files); the area placeholder is no longer routed | Rewrite the README state section |
| 2 | `README.md` and `docs/dev/BUILD_PLAN.md`: routes `/report-studio`, `/report-library` | `/insight-builder`, `/saved-views`; the old addresses redirect (`app.routes.ts:127-130`) | Update both documents |
| 3 | `README.md` personas table | `session.seed.ts` grants more: `rgh` and `brh` hold `area.reportStudio`, `report.save`, `report.schedule`; `cmk` and `cck` hold `area.home`, `area.reportStudio`, `report.save`; every front-office persona holds `client.data`; `adm` is "Insights admin". `cmk` and `cck` open on Home (`demo-directory.ts:263-264`) | `session.seed.ts` is current |
| 4 | `README.md`: the mock answers "all 67 Insights operations"; `docs/dev/API.md`: 84 operations; `mock-runtime.ts:110`: 67, 75 in all | `python tools/check_contracts.py`: **95 operations** across four contracts; `insights.yaml` has **87** | Update the counts |
| 5 | `README.md`, tool headers: `docs/dev/TOOLS.md`, `docs/dev/I18N_AND_REFERENCE_DATA.md` | Neither file is in this workspace (they are in the PMS UI) | Copy them over or drop the references |
| 6 | `README.md` gates: `npx ng build insights-workspace` (production) | It builds, but the production configuration binds the ARX stub, which refuses sign-in (`core/auth/auth.ts:167`, `arx-auth.provider.ts`). The usable package is the `demo` configuration (`npm run build:ins:demo`) | [01](01_ARCHITECTURE.md) section 6 |
| 7 | `docs/dev/BUILD_PLAN.md`: `i18n-check` "must stay at 0" | **6 hits** today, all text inside HTML or code comments (`home/components/exception-list.component.ts:22`, `side-column.component.html:36-37`, `ops-board.component.html:51`, `report-library/pages/library.page.html:13-14`); the tool exits 1 | Reword the comments or teach the checker to skip comments ([05](05_QUALITY_AND_CI.md) section 3) |
| 8 | Budgets "OK" in the build plan | The demo build passes with **3 component-style warnings**: `login.page.scss` 4.76 kB, `chart-card.component.scss` 4.03 kB, `ops-board.component.scss` 4.06 kB (budget 4 kB warning, 8 kB error) | [05](05_QUALITY_AND_CI.md) section 4 |
| 9 | `npm run check:interact`, `check:a11y` | Both drive scripts outside this repository (`D:/WealthForce-Local/workbench/ops-fees/`) that have **no Insights scenarios** (`docs/dev/SCAFFOLD_NOTES.md` section 6) | Treat as missing ([05](05_QUALITY_AND_CI.md)) |
| 10 | `tools/gen-insights-catalogue.mjs` default source | Reads the catalogue YAML from the product knowledge base (`D:\Wealth-Knowledge-Garden\…\semantic_catalogue\`), which is not in this workspace | Use `--src` with the snapshot from `backend/` |
| 11 | `docs/dev/SCAFFOLD_NOTES.md`: 24 capability codes | `INS_CAPABILITIES` has **26** (`client.data` and `report.save` added) | Informational |
| 12 | Root `eslint.config.js`: selector prefix `pp` | Inherited from WealthConnect; the app's own config (`projects/insights-workspace/eslint.config.js`) sets `ins` and is the one `ng lint` uses | Informational; library and shell test ids still carry `PP-GLB-*` (for example `user-menu.component.ts:197`) |
| 13 | `docs/dev/MERGE_BACKLOG.md` | Written during the parallel build; several items are now merged (W1 to W6 are visible in `app.routes.ts`, `app.config.ts:39`, `nav.config.ts`). Others (contract additions C1 to C10, D1 to D6, R1 to R7) are open | Re-check each item against the code before acting |
