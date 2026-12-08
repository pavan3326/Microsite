# 01 · Architecture: the big picture

How a click becomes data and back, and why each layer is shaped the way it is. Folder detail is in [02](02_WORKSPACE_AND_LIBRARIES.md); code-level patterns in [03](03_PATTERNS.md). The binding interaction rules stay in [`docs/ux/INTERACTION.md`](../ux/INTERACTION.md) and the API narrative in [`docs/dev/API.md`](../dev/API.md). Paths below are relative to `projects/insights-workspace/src/app/` unless they start with `projects/`.

## 1. One picture

```mermaid
flowchart TD
  subgraph Browser["Browser: one Angular 22 single-page app (projects/insights-workspace)"]
    Boot["main.ts, app.config.ts<br/>zoneless, router, text, auth, session and theme initialisers"]
    Login["/login (INS-GLB-00)<br/>demo sign-in + Connect to"]
    Shell["ShellLayout<br/>header, rail, user menu, source badge"]
    Routes["app.routes.ts: lazy areas<br/>canMatch: matchCapability('area.…')"]
    Pages["Pages and components (ins-*)<br/>built from wc-* (@wc/ui), charts via wc-chart-card"]
    Stores["Signal stores and WcRegion<br/>(features/AREA/data, state)"]
    Client["InsightsApi (@wc/api)<br/>one method per contract operation"]
    subgraph Pipeline["HttpClient interceptors (app.config.ts:44)"]
      I1["correlation id, Accept-Language,<br/>auth (Bearer), problem → ApiError"]
      I2["tenantInterceptor<br/>X-Insights-Tenant"]
      I3["terminologyInterceptor<br/>entity wording on catalogue reads"]
      I4["mockBackendInterceptor (last)"]
    end
    Mock["Demo Bank mock (in the browser)<br/>session, reference data, UI text, Insights for tenant demo"]
  end
  Backend["K1_INSIGHTSSERVICES<br/>/api/insights/v1/insights/** for k1-sit, dib…"]
  Static["Static files: i18n/*.json, hashed bundles"]

  Boot --> Login --> Shell --> Routes --> Pages --> Stores --> Client --> I1 --> I2 --> I3 --> I4
  I4 -- "mocked domain, tenant demo" --> Mock
  I4 -- "pass-through: tenant not demo, or domain not mocked" --> Backend
  Boot -. "text bundles" .-> Static
```

## 2. Rendering model: standalone, zoneless, signals, OnPush

| Choice | Where | Why |
|---|---|---|
| Standalone components only, no NgModules | every component | One unit of composition; lazy `loadComponent` per page |
| **Zoneless** change detection | `provideZonelessChangeDetection()` in `app.config.ts:27` | No zone.js; rendering is driven by signals |
| **Signals** for state; RxJS only at the HTTP edge | stores such as `features/home/data/home.store.ts`; `firstValueFrom` in `WcRegion` | Fine-grained template reads; `computed()` replaces most RxJS composition |
| `ChangeDetectionStrategy.OnPush` everywhere | `docs/dev/BUILD_PLAN.md` "Build rules" | Required to make zoneless rendering cheap |
| Strict TypeScript and strict templates; extended diagnostics are errors | `tsconfig.json` (`strict`, `strictTemplates`, `extendedDiagnostics.defaultCategory: "error"`) | Template mistakes fail the build |

**Practical consequence:** a value that changes outside a signal (a plain field set in a `setTimeout`, a subscription writing to a class property) will not repaint. Put it in a `signal()`.

## 3. Start-up sequence

`main.ts` calls `bootstrapApplication(App, appConfig)` (`src/main.ts`). Providers in order (`app.config.ts:24-59`):

1. `provideWcCore(environment)`, `provideWcMarket(APP_MARKET)` (India by default, API base `/api/insights/v1`, `core/market.ts:68`), then `WC_MARKET` re-provided as a factory so components read the **entity's** market once it is known (`app.config.ts:33`).
2. `provideWcCapabilities(INS_CAPABILITIES)`: codes outside the list are ignored.
3. `provideWcText({ scopes: [...] })` (`app.config.ts:39`): an app initialiser loads the root bundle and **all nine area scopes** (`home`, `opsBoard`, `dashboards`, `reportStudio`, `reportLibrary`, `regulatory`, `insights`, `dataCatalogue`, `admin`) in English, and in the person's language when it is not English (`wc-core/src/lib/i18n/i18n.ts:152-169`). Preloading means a panel opened outside its route never shows a raw key.
4. The HTTP interceptor chain (section 5) and, when `environment.useMockApi` is true, the mock engine (section 7).
5. `provideAppAuth(environment)` (`core/auth/auth.ts:167`): the **demo** identity provider when the mock is on, the **ARX stub** when it is off.
6. `SessionBootstrap.load()` as an app initialiser (`core/session/session.bootstrap.ts:36-43`): restores the identity (stored demo session, or `?demoUser=`), loads `GET /session` into `WcSessionService`, then `GET /insights/me` to set the entity's display market, adopt the tenant list, set the display-currency choices and load business-line wording (`:49-71`). For an eMACH tenant the header shows the real tenant user and business date (`:84-101`).
7. `InsThemeService` as an app initialiser, so `<html data-theme>` is set before the first screen (`app.config.ts:55-57`).

Then the router matches. `''` renders `ShellLayout` behind `canMatch: [requireSignIn]` (`app.routes.ts:114-118`): no session means a redirect to `/login?returnUrl=…`. `''` itself goes to `landingGuard` (`:83-89`), which opens the person's start page from the demo directory, or their first entitled area.

## 4. Routes and capabilities

| Route | Area | Capability (canMatch) | Screens | Scope |
|---|---|---|---|---|
| `/login` | Demo sign-in and Connect to (outside the shell) | none | INS-GLB-00 | root `nav.shell.login` |
| `/home`, `/home/work/:itemId` | Home briefing, split working view | `area.home` | INS-HOM-01, 02 | `home` |
| `/ops-board` | Control tower | `ops.board` | INS-OPS-01 | `opsBoard` |
| `/dashboards`, `/dashboards/:id` | Dashboards library and viewer (`?edit=1` edits) | `area.dashboards` | INS-DSH-01, 02 | `dashboards` |
| `/insight-builder` (`/report-studio` redirects) | Insight Builder | `area.reportStudio` | INS-RST-01 (`/gallery` INS-RST-02, dev only) | `reportStudio` |
| `/saved-views` (`/report-library` redirects) | Saved views: views, runs, schedules, segments | `area.reportLibrary` | INS-RLB-01, 03 to 06 | `reportLibrary` |
| `/regulatory` | Regulatory returns (**off** by default) | `area.regulatory` | INS-REG-01 to 03, 06 | `regulatory` |
| `/insights`, `/insights/alerts`, `/insights/ask` | Feed, alert rules, Ask | `area.insights` | INS-INS-01 to 03 | `insights` (Ask also `reportStudio`) |
| `/data-catalogue/…` | Measures, dimensions, events, ladders, bus matrix, domain and measure pages | `area.dataCatalogue` | INS-CAT-01 to 04 | `dataCatalogue` |
| `/admin/…` | Certification, access, audit, usage, data sources, packs | `area.admin` | INS-ADM-01 to 06 | `admin` |
| `/portal-stub` | Demo stand-in for eMACH portal deep links (dev only; otherwise redirects) | any signed-in person | INS-GLB-14 | root |
| `/no-access`, `**` | Not found or no access | none | INS-GLB-12 | root |

- `app.routes.ts` is foundation-owned; feature builders edit only `features/<area>/<area>.routes.ts` (`app.routes.ts:96-99`; `docs/dev/BUILD_PLAN.md` "Ownership").
- `canMatch` means **a person without the capability never downloads the area's code**; the address falls to `**` and the error page tells "no access" from "not found" (`shell/error-pages.ts`, spec `error-pages.spec.ts`).
- The rail is `NAV_AREAS` in `shell/nav.config.ts:31-63`, filtered by capability in `buildNav` (`:68-81`), with keyboard shortcuts `g h/d/s/l/r/i/c/a`. The phone bar shows the first four areas and puts the rest under More.
- The full capability list is `INS_CAPABILITIES` (`core/capabilities.ts:7-56`): 8 `area.*`, `dash.build/share/certify`, `report.build/save/sqlMode/schedule`, `reg.make/check`, `admin.catalogue/access`, `client.data`, `pii.unmask` (granted to nobody), exactly one `scope.*` per person, `ops.board`. In the demo they come from `INSIGHTS_USERS` in `core/mock/session.seed.ts`. **The server decides:** every Insights operation checks the same capability, and the mock returns 403 for a missing one and 404 for a record outside the person's scope (`docs/dev/DEMO_DATA.md` "Persona scopes").

## 5. The HTTP pipeline

Configured once (`app.config.ts:44`):

```ts
provideHttpClient(withInterceptors([...WC_CORE_INTERCEPTORS, tenantInterceptor, terminologyInterceptor, mockBackendInterceptor])),
```

| Step | Code | What it does |
|---|---|---|
| URL | `injectApiUrl('insights')` (`projects/wc-api/src/lib/common/api-base.ts:13-17`) | `apiBaseUrl` + market base path `/api/insights/v1` + `/insights/…`. Every client builds URLs through it, so pointing at a gateway is configuration |
| Correlation | `correlationIdInterceptor` (`projects/wc-core/src/lib/http/interceptors.ts:31`) | `X-Correlation-Id` per request; shown to users as a short support reference (`errorReference`, `wc-core/src/lib/state/region.ts:48-52`) |
| Language | `acceptLanguageInterceptor` (`interceptors.ts:39`) | `Accept-Language` from the person's UI language |
| Auth | `authInterceptor` (`wc-core/src/lib/http/auth.ts:23`) | `Authorization: Bearer <token>` from the bound `WcAuthProvider` (the demo token today; none from the ARX stub) |
| Errors | `problemInterceptor` (`interceptors.ts:48-71`) | Every `HttpErrorResponse` becomes an `ApiError` read from RFC 9457 `problem+json`; 409 and 412 raise a conflict event; 401 raises session-expired |
| Tenant | `tenantInterceptor` (`core/tenant/tenant.interceptor.ts`) | Adds `X-Insights-Tenant` to every `/insights/**` call except `health`, and except `me` until a tenant is chosen |
| Wording | `terminologyInterceptor` (`core/locale/terminology.interceptor.ts`) | Rewrites display names on catalogue reads to the entity's business-line wording; ids never change |
| Mock | `mockBackendInterceptor` (`projects/wc-api/src/lib/mock/mock-engine.ts:125`) | Answers mocked domains in the browser; passes everything else to the network (section 7) |

## 6. Build configurations and the backend switch

| Configuration (`angular.json`) | Environment file | `useMockApi` | Identity | Output | Use |
|---|---|---|---|---|---|
| `production` (default for `ng build`) | `environment.ts` | `false` | ARX stub: **sign-in fails** until ARX is bound | `dist/insights-workspace/browser` | The real deployment, once ARX and the gateway exist. `apiBaseUrl` is a placeholder `https://gateway.insights.example` |
| `demo` (`npm run build:ins:demo`) | `environment.demo.ts` | `true` | Demo sign-in | `dist/insights-workspace-demo/browser` | **The release package.** Optimised, hashed, budgets on; Demo Bank in the browser; live tenants through a proxy |
| `development` (default for `ng serve`) | `environment.development.ts` | `true` | Demo sign-in | in memory | Local work; `features.devPages: true`; forced errors and slow mode allowed |
| `integration` | `environment.integration.ts` | `false` | ARX stub | `dist/insights-workspace-integration` | A real gateway; two placeholders to replace (`apiBaseUrl`, `signInUrl`) |
| `dib` (serve only, port 4250) | `environment.dib.ts` + `tenant-default.dib.ts` | `true` | Demo sign-in | in memory | Local demo on DIB SIT through `proxy.dib.mjs`; starts on tenant `dib` |

`WcEnvironment` is the type (`projects/wc-core/src/lib/config/environment.ts`). `production: true` turns off the mock's forced errors and slow mode (`mock-engine.ts:95`).

**Mock or live, in one build: the "Connect to" picker.** With the mock on, the decision is per request, not per build:
- `mockDomains` (`environment.*.ts`) names the domains the mock answers: `session`, `reference-data`, `insights` (`core/mock/mock-domains.ts:40-44`). A domain left out goes to `apiBaseUrl`.
- `INS_MOCK_PASS_THROUGH` (`mock-domains.ts:57-63`) sends any `/insights/**` call whose `X-Insights-Tenant` is not `demo` to the network, plus the sign-in page's registry probe (`GET /insights/health` with `X-Insights-Registry`).
- The sign-in page builds its list in `DataSourceService.load()` (`core/tenant/data-sources.ts:218-258`): Demo Bank from the mock's `/insights/me`, then every tenant in the **backend's** registry (`GET /insights/health`), each health-checked with its own tenant header and probed per persona with `GET /insights/me` (200 means a real user is mapped, 404 means none). The last registry is remembered per browser, so an unreachable backend still lists its sources, disabled with the reason.
- The chosen tenant is kept per tab (session storage) and as the browser's last choice (local storage); `?tenant=` on a link wins (`core/tenant/tenant.service.ts:166-175`). Switching data source (user menu) goes back to sign-in with the current source preselected; signing in again is a full reload (`shell/shell-layout.component.ts:246-249`). The header badge always names the source, "sample data" or "live data" (`:241-244`).

So the release build serves both: Demo Bank with no server, and eMACH data when the Insights API path is proxied to K1_INSIGHTSSERVICES (`release/kit/serve.mjs`, or `proxy.dib.mjs` for `ng serve -c dib`). Live tenants still use the demo sign-in and its **unsigned** demo token (`core/auth/demo-token.ts`); this is acceptable only against SIT. See `backend/` for what the service accepts.

**What is missing for a production deployment:** the ARX identity provider (only the stub exists: `core/auth/arx-auth.provider.ts`), the session's start page from the server instead of the demo directory (`landingGuard`, `docs/dev/SCAFFOLD_NOTES.md` section 5 item 2), and a gateway URL. Session, reference data and UI text are answered only by the mock today; with `useMockApi: false` the backend must serve `contracts/session.yaml` and `contracts/reference-data.yaml` too.

## 7. The Demo Bank mock

- **Lazy:** the runtime, the Demo Bank seed (`demo-seed.generated.json`, 3.07 MB raw) and the catalogue (`catalogue.generated.json`, 1.05 MB) load by dynamic import on the first mocked call (`core/mock/mock-runtime.ts:160-163`); none is in the initial bundle.
- **Handlers:** session (3 operations) and reference data with UI-text overrides (`mock-runtime.ts:113-145`), plus `insightsMockHandlersFor(API, …)` (`projects/wc-api/src/lib/domains/insights/insights.mock.ts:402`), which composes the per-tag files (`insights-studio.mock.ts`, `insights-dashboards.mock.ts`, `insights-segments.mock.ts`, …). Each handler resolves the caller from the demo bearer token and enforces scope and capability.
- **Query engine:** `demo/insights-query.engine.ts` and `insights-query-run.engine.ts` answer `POST /insights/query` over the seed; `docs/dev/DEMO_DATA.md` "Query engine" lists the backed measures, dimensions and variants (179 of 926 measures are backed; the rest answer "not connected").
- **Writes:** dashboards, reports, runs, schedules, alert rules, segments, worklist outcomes and grants go to `MockStore`, persisted to `sessionStorage['wc.mock.store.v1']` (`projects/wc-api/src/lib/mock/mock-store.ts:26`). A reload keeps them; a new tab starts clean; **Reset demo data** (user menu) clears them.
- **Latency:** 150 to 400 ms (`environment.demo.ts`, `environment.development.ts`) so loading states show.
- **Forced errors and slow mode** (non-production builds): `?__mock_error=500|412|422…` on the page address, and `?__mock_latency=2000,5000` (or `off`) (`mock-engine.ts:115-123`).
- **Demo clock:** business date 25 Nov 2026, data as at 24 Nov 2026 close (`docs/dev/DEMO_DATA.md` "Calendar").

## 8. UI text, languages and locale

- **Bundles:** root fragments `public/i18n/_root/*.json` merged by `tools/merge-root-bundle.mjs` into `public/i18n/en-GB.json` (never edit it by hand); per-area `public/i18n/<scope>/en-GB.json`. Arabic mirrors both: `_root/ar/*.json` (merged to `public/i18n/ar.json`) and `<scope>/ar.json`.
- **Runtime:** Transloco with the shared loader in `wc-core/src/lib/i18n/i18n.ts`, which also merges firm overrides from `GET /ui-text/{lang}/{scope}`. English is always loaded as the fallback (`fallbackLang`, `i18n.ts:169`), so a key missing in Arabic shows English.
- **Language and direction:** `WcLocaleService` (`wc-core/src/lib/i18n/locale.ts`): `?lang=ar`, else the saved choice, else English; sets `<html lang dir>`; a change reloads the page. Layout CSS uses logical properties; charts mirror through `wcRtlOptions` (`wc-ui/src/lib/domain/chart-options.ts`). Numerals (Western or Arabic-Indic) and Hijri dates are menu choices.
- **Status of Arabic:** machine-translated, needs a native reviewer (`README.md` "Languages"). Coverage on 1 Dec 2026: 4,076 of 4,391 keys (92.8%), 294 missing, 0 broken placeholders (`node tools/i18n-lang-check.mjs --app insights-workspace --lang ar`).
- **Numbers and dates** follow the entity's display market, not the UI language (`core/market.ts:106-125`): Indian grouping and lakh/crore only for `en-IN`, K/M/B elsewhere; currency code or symbol; fiscal-year start.
- **Business-line wording** from `GET /insights/terminology` (`core/locale/terminology.ts`), applied to catalogue names by the interceptor and to result headers by `TerminologyService` and the `insTerm` pipe.

## 9. Charts

- One component, `wc-chart-card` (`projects/wc-ui/src/lib/domain/chart-card.component.ts`), on **Highcharts 12.2** through `highcharts-angular` (D-012: the eMACH RM Office stack). Feature code never imports Highcharts directly (`docs/dev/BUILD_PLAN.md` "Build rules").
- **31 kinds** (`WcChartKind`, `chart-card.component.ts:92-125`): 13 drawn by the card (`line`, `area`, `stacked-area`, `bar`, `column`, `bar-horizontal`, `stacked-bar`, `stacked-column`, `donut`, `bullet`, `fan`, `dumbbell`, `waterfall`), 16 drawn by `chart-kinds.ts` (`pie`, `treemap`, `sunburst`, `sankey`, `heatmap`, `calendar-heatmap`, `funnel`, `gauge`, `scatter`, `bubble`, `radar`, `histogram`, `boxplot`, `cohort`, `combo`, `pareto`; `GALLERY_KINDS`, `:127`) and 2 laid out in HTML (`small-multiples`, `sparkline-table`; `:129`).
- **Lazy loading:** `wcLoadHighcharts()` loads the core, `highcharts-more`, dumbbell, bullet and accessibility once (`highcharts-setup.ts`); `wcLoadHighchartsFor(kind)` adds a kind's module (treemap, sunburst, sankey, heatmap, funnel, solid-gauge, pareto) on first use. Nothing chart-related is in the initial bundle.
- **What the card gives every chart:** title and subtitle, as-at, a Chart or Table toggle, an HTML legend, loading, empty and error states, keyboard navigation and screen-reader rows (accessibility module), no animation under reduced motion, a CSV download and an image download (the drawn SVG saved as is, in `downloadPng()`, `chart-card.component.ts:987`; the Highcharts exporting module stays off), and `selected`, `dimmed`, `pointClick`, `menuItems` for cross-filtering and host menus.
- **Which kind fits:** `chart-fit.ts` (`WcGalleryKind`, rules per kind) decides what a result can be drawn as; Insight Builder offers only fitting kinds and says why the others are disabled (text keys `wc.chartKinds.*`). `features/shared/result-view/chart-data.ts` maps a query result to the card's inputs.
- **Gallery:** every kind on Demo Bank data at `/insight-builder/gallery` (`report-studio/pages/chart-gallery.page.ts`), development builds only.

## 10. Theme and dark mode (beta)

- Symphony tokens in three layers in `projects/wc-ui/src/styles/` (`_primitives.scss`, `_usage.scss`, `_theme.scss` for Angular Material), included through `src/styles.scss:2-3`.
- **Dark (beta):** `src/theme-dark.scss` maps a dark set from the existing tokens at the application level (the library has no dark set). Chosen in the user menu: System, Light or Dark (beta); stored as `ins.theme.v1` in local storage and applied as `<html data-theme>` (`core/theme/theme.ts`). Light is the default "until every screen has passed AA in dark" (`theme.ts:7`). A change reloads the page so charts redraw: they read the colour tokens when drawn (`wc-ui/src/lib/domain/chart-theme.ts`).

## 11. Feature flags

`INS_FEATURES` (`core/features.ts`), read from `environment.features`:

| Flag | Default | Effect | Where it is on |
|---|---|---|---|
| `regulatory` | `false` | Registers `/regulatory` and its rail entry (`app.routes.ts:131-132`, `nav.config.ts:39`). Off because formal reporting belongs to CT SIGMA; code and specs stay | No environment sets it today |
| `devPages` | `false` | Registers the chart gallery (`/insight-builder/gallery`) and the portal stand-in (`/portal-stub`); without it, `/portal-stub` redirects to the page the link names (`app.routes.ts:139-146`) | `environment.development.ts` only |

The Reset demo data menu item shows only when the mock is on (`WC_DEMO_DATA_RESET` provided by the mock engine, `shell-layout.component.ts:84,101`).

## 12. Why it is shaped this way: decision pointers

| Decision | Source |
|---|---|
| Copied from the PMS UI house pattern (shell, auth seam, mock engine, libraries) | `docs/dev/SCAFFOLD_NOTES.md` |
| Briefing landing, split working view, cockpit dashboards, scope bar, client brief as a side panel, Studio three panes | `docs/ux/INTERACTION.md` section 1 |
| One contract, two implementations (Demo Bank mock, K1_INSIGHTSSERVICES); tenancy as a header | `docs/dev/API.md` intro and section 2 |
| Insights never writes to eMACH; actions are portal links | `docs/dev/API.md` section 1 |
| Regulatory off by default; Report Studio renamed Insight Builder, Report library renamed Saved views | `core/features.ts:4-7`; `app.routes.ts:125-126` |
| Answer first (Direction B), motion, accessibility and performance gates | [UX_QUALITY_BAR.md](UX_QUALITY_BAR.md) |
