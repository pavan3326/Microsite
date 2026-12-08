# 02 · Workspace and libraries

One Angular CLI workspace (`angular.json`) with **one application project** (`insights-workspace`) and **three libraries that are not separate CLI projects**: `wc-ui`, `wc-core` and `wc-api` are source folders compiled into the app through TypeScript path aliases (`tsconfig.json`, `paths`). They have no `ng-package.json` and are not published packages. They were copied from the eMACH PMS UI (`D:\eMACH-PMS-UI`), which itself came from WealthConnect UK; how and what was changed is in [`docs/dev/SCAFFOLD_NOTES.md`](../dev/SCAFFOLD_NOTES.md).

```
D:\eMACH-Insights-UI
├─ angular.json              one project: insights-workspace (build · serve · test · lint); configs production, demo,
│                            development, integration, dib
├─ package.json              scripts: start:ins, build:ins, build:ins:demo, test:ins, lint:ins, i18n:*, check:*
├─ tsconfig.json             strict TS + strict templates; aliases @wc/ui, @wc/core, @wc/api
├─ tsconfig.wcui-check.json  type-check @wc/ui on its own (npx tsc -p tsconfig.wcui-check.json)
├─ eslint.config.js          root rules (inherited pp- prefix); the app and each library have their own config
├─ .prettierrc .editorconfig .npmrc .gitattributes .dockerignore .vscode/
├─ projects/
│  ├─ insights-workspace/    the application (prefix ins, port 4230)
│  ├─ wc-ui/                 @wc/ui   Symphony design system, 132 wc- selectors, charts, harness/
│  ├─ wc-core/               @wc/core platform services (HTTP, auth seam, entitlement, i18n, locale, format, export)
│  └─ wc-api/                @wc/api  contracts/*.yaml, InsightsApi, the Demo Bank mock and its data, reference data
├─ tools/                    i18n merge, check and coverage, key crawl, contract check, test groups, generators,
│                            package_release.py
├─ deploy/demo/              Dockerfile, nginx.conf, web.config for the static demo
├─ docs/                     dev/ (API, build plan, demo data, scaffold notes, merge backlog), ux/INTERACTION.md, handover/
├─ release/                  kit/ (README, serve.mjs, start-demo.cmd, start-live.cmd) + the dated zip (git-ignored)
└─ dist/                     build output (git-ignored)
```

`node_modules` is not in the worktrees: `D:\eMACH-Insights-UI\.worktrees\node_modules` is a junction to the main checkout's `node_modules`, and Node resolves it from the parent folder. A fresh clone needs `npm ci`.

## 1. Import paths and dependency rules

| From \ may import | `@wc/ui` | `@wc/core` | `@wc/api` | Notes |
|---|---|---|---|---|
| `projects/wc-ui` | | **never** | **never** | Text through Transloco and its own `wcLabel` pipe |
| `projects/wc-core` | only `@wc/ui/lib/format/*` | | **never** | The market and display-locale definitions live in `@wc/ui/lib/format` so the library's formatters can read them (`wc-core/src/lib/market/market.ts:5-10`) |
| `projects/wc-api` | not used | yes | | Contracts, client, mock, reference data |
| `projects/insights-workspace` | yes | yes | yes, **by path** | `import { InsightsApi } from '@wc/api/lib/domains/insights/insights.api'` |

**Verified 1 Dec 2026:** no file in `wc-ui/src` imports `@wc/core` or `@wc/api`; `wc-core/src` imports only `@wc/ui/lib/format/*` (`format/format.ts`, `i18n/locale.ts`, `market/market.ts`); `wc-api/src` imports nothing from `@wc/ui`. There is **no lint rule** enforcing this. **Recommendation:** add `no-restricted-imports` patterns per library config so it fails the build.

**Inside the app:** `core/` should not depend on `features/`, but `core/session/session.bootstrap.ts:11` imports `jobTitleText` from `features/shared/catalogue-names`. Harmless today; **Recommendation:** move that helper under `core/` or `shared/`.

**The `@wc/api` barrel** exports only `common/` (`wc-api/src/public-api.ts`). The mock engine is deliberately not exported (production code must never reach seed data); the app wires it by path only when `useMockApi` is on (`app.config.ts:10,47-49`).

**Selector prefixes** are enforced by lint: `ins` in the app (`projects/insights-workspace/eslint.config.js:14,22`), `wc` in the libraries (`projects/wc-*/eslint.config.js`).

## 2. `projects/insights-workspace`: the application

```
src/
├─ main.ts  index.html  styles.scss  theme-dark.scss   bootstrap · boot frame · @wc/ui styles + shell · dark beta
├─ environments/        environment.ts (production) · .demo · .development · .integration · .dib
├─ test-setup.ts        jsdom stubs; 15 s per-test budget
├─ libraries.spec.ts    registers the libraries' specs (import each from exactly one place)
└─ app/
   ├─ app.ts  app.config.ts  app.routes.ts
   ├─ core/
   │  ├─ auth/          provideAppAuth, requireSignIn; demo provider, directory (DEMO_PEOPLE), token; ARX stub
   │  ├─ capabilities.ts  features.ts (INS_FEATURES)  market.ts (APP_MARKET, display market)
   │  ├─ locale/        display currency, terminology service and interceptor
   │  ├─ mock/          mock-domains.ts (per-domain switch, pass-through), mock-runtime.ts, session.seed.ts
   │  ├─ session/       AppSessionApi, SessionBootstrap
   │  ├─ tenant/        TenantService, tenantInterceptor, DataSourceService ("Connect to"), default tenant
   │  └─ theme/         InsThemeService
   ├─ shell/            ShellLayout, nav.config.ts (rail), login/ (INS-GLB-00), error-pages.ts, portal-stub.page.ts
   ├─ shared/placeholder/   AreaPlaceholderPage (no longer routed)
   └─ features/         one folder per area (table below) + shared/
public/
├─ favicon.ico
└─ i18n/  en-GB.json, ar.json (GENERATED root bundles) · _root/*.json, _root/ar/*.json (fragments) · <scope>/en-GB.json, ar.json
proxy.dib.mjs           dev-server proxy for `ng serve -c dib`
```

| Feature folder | Mounted at | Screens | Text scope | Notes |
|---|---|---|---|---|
| `home/` | `/home` | INS-HOM-01, 02 | `home` | `pages/briefing`, `pages/work` (split view); `data/home.store.ts` is root-provided so the round trip keeps its place |
| `ops-board/` | `/ops-board`, and embedded in Home | INS-OPS-01 | `opsBoard` | Exports `InsOpsBoardComponent` for Home |
| `dashboards/` | `/dashboards` | INS-DSH-01, 02 | `dashboards` | Viewer with edit mode (`?edit=1`), widgets, cross-filter, add-widget panel; `data/dashboard-view.store.ts` |
| `report-studio/` | `/insight-builder` | INS-RST-01, 02 | `reportStudio` | Insight Builder: `parts/` (ask bar, catalogue pane, canvas, preview, properties, population builder, publish panel), `state/` (studio store, query mapping, chart shape, period, pivot, calc, history) |
| `report-library/` | `/saved-views` | INS-RLB-01, 03 to 06 | `reportLibrary` | Views, runs (with a poller), schedules, segments |
| `regulatory/` | `/regulatory` (flag off) | INS-REG-01 to 03, 06 | `regulatory` | Maker-checker runs; kept but not routed by default |
| `insights/` | `/insights` | INS-INS-01 to 03 | `insights` | `feed/`, `alerts/` (rule editor), `ask/` |
| `data-catalogue/` | `/data-catalogue` | INS-CAT-01 to 04 | `dataCatalogue` | Master-detail, domain and measure pages, bus matrix |
| `admin/` | `/admin` | INS-ADM-01 to 06 | `admin` | Certification, access (has an unsaved-changes guard), audit, usage, data sources, packs |
| `shared/` | n/a | | root fragments | Cross-area parts: `result-view/` (table, pivot, chart mapping, ordinal order), `ask/answer-sentence.ts`, `population/` (segments), `scope-bar/`, `client-brief/`, `portal-link/`, `share/`, `people-picker/`, `report-link/` (add to dashboard), `export/`, `periods/`, `display-currency/` |

Inside an area: `<area>.routes.ts`, `pages/`, `components/` (or `parts/`), `data/` (stores, logic, formatters and their specs). Ownership during the build is in `docs/dev/BUILD_PLAN.md` "Ownership"; the rule that survives: `app.routes.ts`, `app.config.ts`, `core/**`, `shell/**` and the libraries are foundation-owned.

## 3. `projects/wc-ui`: `@wc/ui`, the design system

Entry `src/public-api.ts` (every family). Global styles `src/styles/index.scss` (primitives, usage tokens, typography, Material theme, base, form grid, chart gallery).

| Family (`src/lib/…`) | What is in it |
|---|---|
| `actions/` | `wcButton`, `wcIconButton`, `wcLink`, `wc-menu`, `wc-split-button`, `wc-button-group` |
| `core/` | `wc-icon` (Lucide, per-icon imports), breakpoints, ids, status tones, `text.ts` (`wcLabel`) |
| `data/` | `wc-card`, `wc-kpi-tile`, `wc-money`, `wc-as-at`, `wc-status-chip`, `wc-badge`, `wc-chip`, `wc-avatar`, `wc-description-list`, `wc-severity`, `wc-timeline`, `wc-audit-history` |
| `domain/` | **Charts:** `wc-chart-card` and its helpers (`chart-kinds.ts`, `chart-options.ts`, `chart-theme.ts`, `chart-fit.ts`, `chart-data.ts`, `chart-thumbs.ts`, `highcharts-setup.ts`), `wc-chart-gallery`, `wc-bullet-bar`, `wc-sparkline`, `wc-dot-strip`, `wc-dumbbell-cell`. Also queue rows and tiles, record header, decision panel, status cards, workflow, grounding (from PMS) |
| `feedback/` | `wc-banner`, `wc-state` (empty, error, no results), `wc-skeleton`, `wc-spinner`, `wc-progress-bar`, `WcToastService` |
| `form-layout/`, `forms/` | Workspace forms (`wc-form-layout`, `wc-form-section`, `[wcSpan]`) and every input (`wc-field`, `wc-select`, `wc-segmented`, `wc-chip-select`, date and number inputs, `wc-autocomplete`, `wc-multi-select`, `wc-search-field`, `wc-file-upload`, `wc-error-summary`) |
| `format/` | Formatting and parsing (`format.ts`, `market.ts`, `display-locale.ts`, `value-format.ts`) and pipes |
| `layout/` | `wc-section-header`, `wc-linked-view` (list beside a chart) |
| `navigation/` | `wc-tabs` (with overflow cue), `wc-stepper`, `wc-section-rail`, `wc-breadcrumbs`, `wc-pagination` |
| `overlays/` | `WcDialog`, `wc-side-panel`, `routed-panel.ts`, popover, tooltip |
| `shell/` | `wc-app-shell`, `wc-app-header` (source badge, switch source), `wc-side-nav`, `wc-bottom-nav`, `wc-page-header`, `wc-user-menu` (switch user, switch data source, language, digits, Hijri, theme, reset demo data), `wc-error-page`, discard dialog |
| `table/` | `wc-data-table`, `wc-table-toolbar`, filters, saved views, column chooser, export menu |
| `gallery/` | `wc-gallery`: every component on one page |

Rules for the library: never import `@wc/core` or `@wc/api`; built-in wording as `wc.*` keys in the app's `public/i18n/_root/wc.json`; style only with tokens.

**Harness.** `projects/wc-ui/harness/` renders the gallery without the app: `cd projects/wc-ui/harness && npx ng serve`.

**PMS leftovers.** Some components and specs serve PMS or WealthConnect screens and are unused by Insights (for example `domain/record-header`, `decision-panel`, the UK inputs in `forms/uk-inputs.component.ts`, `pms-cards-cr.spec.ts`). They are kept because the specs still pass and the library is shared in shape with the PMS UI. **Recommendation:** decide whether the Insights copy of `wc-ui` stays aligned with PMS or is trimmed; today it is a copy, not a shared package.

## 4. `projects/wc-core`: `@wc/core`, platform services

Entry `src/public-api.ts`. No Insights-specific code.

| Folder | Exports | Notes |
|---|---|---|
| `config/` | `WcEnvironment`, `WC_ENVIRONMENT`, `WC_DEMO_DATA_RESET` | The environment shape (`useMockApi`, `apiBaseUrl`, `mockDomains`, `mockLatencyMs`, `signInUrl`) |
| `providers.ts` | `provideWcCore(environment)` | Locale, `ErrorHandler`, `TitleStrategy` |
| `auth/` | `WcAuthProvider`, `provideWcAuth` | The identity seam (identity, `loginRoute`, `restore`, `signIn`, `signOut`, `selectRole`, `accessToken`) |
| `http/` | `WC_CORE_INTERCEPTORS`, `ApiError`, `WcApiEvents`, `WC_AUTH_TOKEN_PROVIDER` | [01](01_ARCHITECTURE.md) section 5 |
| `session/` | `WcSessionService` | User, roles, active role, capabilities, business date |
| `entitlement/` | `provideWcCapabilities`, `WcEntitlementService`, `*wcCan`, `requireCapability()`, `matchCapability()` | |
| `state/` | `WcRegion`, `injectListRegion`, `errorReference`, list query helpers, route params | [03](03_PATTERNS.md) section 3 |
| `guards/` | `unsavedChangesGuard`, `WcDirtyState`, `WC_DISCARD_PROMPT` | |
| `i18n/` | `provideWcText`, `WcText`, `WcLocaleService`, `WC_UI_LANGS`, `provideWcTextTesting` | [01](01_ARCHITECTURE.md) section 8 |
| `market/`, `format/` | `provideWcMarket`, `wcIndiaMarket`, `wcUaeMarket`, `setWcMarket`, formatting pipes, `WcBusinessDateService` | Formatting follows the entity's market |
| `export/` | `xlsx.ts`, `pdf.ts` | Dependency-free exporters used by the Demo Bank (the PDF writer is Helvetica, WinAnsi: Arabic prints as "?"; the real service embeds a Unicode font, `README.md` "Exports") |
| `title/`, `notify/`, `preferences/`, `shortcuts/`, `errors/` | `WcTitleStrategy`, `WcNotificationBus`, `WcPreferencesService`, `WcShortcutService`, `WcErrorHandler` | |

## 5. `projects/wc-api`: `@wc/api`, contracts, client and the mock

```
contracts/            _common.yaml · session.yaml · reference-data.yaml · insights.yaml (87 operations, 13 tags)
src/public-api.ts     common/ only
src/lib/common/       api-base.ts (injectApiUrl, toHttpParams, ifMatch, idempotencyKey) · common.models.ts
src/lib/mock/         mock-engine.ts (interceptor, provider, per-domain switch, pass-through, forced errors, slow mode)
                      mock-router.ts · mock-store.ts · mock-helpers.ts · mock-idempotency.ts · mock-types.ts
src/lib/domains/insights/
   insights.models.ts       types kept identical to insights.yaml by hand
   insights.api.ts          InsightsApi: one method per operation; INSIGHTS_TENANT_HEADER, insightsTenant()
   insights.mock.ts         insightsMockHandlersFor(): core reads + composes the per-tag mock files
   insights-*.mock.ts       admin, alerts, dashboards, export, governance, people, regulatory, reports, schedules,
                            segments, studio (composed through studio/governance)
   insights.seed.ts · insights-content.seed.ts   calendar and content (dashboards, reports, schedules, rules, packs)
   period-rules.ts          period comparisons R1 to R8 (shared vectors with the backend)
   demo/                    Demo Bank: generated seed and catalogue JSON (lazy), query, events, book, entity, population
                            engines, and their specs
src/lib/domains/reference-data/   WcReferenceData, refLabel, mock, generated seed (96 lists on 1 Dec 2026)
```

Specs sit beside the code; library specs run only because `src/libraries.spec.ts` imports them.

## 6. Tooling (`tools/` and scripts)

| Tool | Run | Does | Notes |
|---|---|---|---|
| `merge-root-bundle.mjs` | `node tools/merge-root-bundle.mjs --app insights-workspace`; also in `start:ins`, `build:ins`, `build:ins:demo`, `test:ins` | Merges `_root/*.json` into `en-GB.json` and `_root/ar/*.json` into `ar.json`; fails on a key defined twice | **`npx ng …` skips it**: after editing a fragment, run it yourself. 20 en-GB and 18 ar fragments on 1 Dec 2026 |
| `i18n-check.mjs` | `node tools/i18n-check.mjs --app insights-workspace [--list]` | Literal UI text, options arrays, missing keys; exit 1 on any | Heuristic; deliberate literals carry `i18n-ok` with a reason. 6 hits today, all in comments ([05](05_QUALITY_AND_CI.md)) |
| `i18n-lang-check.mjs` | `node tools/i18n-lang-check.mjs --app insights-workspace --lang ar [--list] [--strict]` | Arabic coverage against en-GB: missing, extra, broken placeholders, untranslated | Report only unless `--strict` |
| `keycrawl.py` | `python tools/keycrawl.py --app insights-workspace --base http://127.0.0.1:4230 --routes /home,…` | Visits routes in Chromium and reports raw keys on screen | Python Playwright. Its example still lists `/report-studio` |
| `test-groups.mjs` | `node tools/test-groups.mjs --app insights-workspace [--only a,b]` | Runs specs in 12 groups, one process each | [05](05_QUALITY_AND_CI.md) section 1 |
| `check_contracts.py` | `python tools/check_contracts.py` | Contract hygiene (unique operationIds, 400/401 on every operation, 412 with If-Match, idempotency on 201/202 POSTs, bearer security) | 95 operations, OK on 1 Dec 2026 |
| `gen-reference-data.py` | `python tools/gen-reference-data.py` | Regenerates the reference-data seed from contract enums | Run after an enum change |
| `gen-insights-demo-seed.mjs` | `node tools/gen-insights-demo-seed.mjs --stats` | Regenerates the Demo Bank seed (deterministic) | `docs/dev/DEMO_DATA.md` |
| `gen-insights-catalogue.mjs` | `node tools/gen-insights-catalogue.mjs --src <catalogue folder>` | Converts the catalogue YAML to the mock's JSON | Default source is outside this workspace; use the snapshot from `backend/` |
| `check-interact.mjs`, `check-a11y.mjs` | `npm run check:interact`, `npm run check:a11y` | Wrappers around Playwright scripts in `D:/WealthForce-Local/workbench/ops-fees/` | **Not usable as shipped**: the scripts are not in this repository and have no Insights scenarios |
| `package_release.py` | `python tools/package_release.py [--dry-run] [--backend-docs <dir>] [--backend-dir <dir>]` | Assembles the release zip | [05](05_QUALITY_AND_CI.md) section 8 |
