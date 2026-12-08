# 04 · How to: recipes

Each recipe names the files to touch and the commands, and ends with **Checks**. Commands assume Git Bash or PowerShell in the workspace root with Node 22 on the path:

```powershell
$env:Path="C:\Users\pavan1.kallur\node22lts\package\bin;"+$env:Path; $env:NG_CLI_ANALYTICS="false"
```

(`C:\Users\pavan1.kallur\node22lts` is the original build machine; use your own Node 22.) Paths are relative to `projects/insights-workspace/src/app/` unless they start with `projects/` or `tools/`.

The standard check set, referred to below as **the gates**:

```bash
node tools/merge-root-bundle.mjs --app insights-workspace     # after editing any public/i18n/_root fragment (npx ng skips it)
node tools/test-groups.mjs --app insights-workspace           # all 12 groups; --only <group> while you work
npx ng lint insights-workspace                                # about 90 s
node tools/i18n-check.mjs --app insights-workspace            # no new hits (6 known hits in comments, 05 section 3)
node tools/i18n-lang-check.mjs --app insights-workspace --lang ar   # no new missing keys, 0 broken placeholders
python tools/check_contracts.py                               # only if a contract changed
npm run build:ins:demo                                        # no new budget warnings; initial under 1.1 MB (1.02 MB on 1 Dec 2026)
```

Then the rendered check from the UX quality bar: serve, look at the screen at 1366×768 and 390×844, light and dark, English and Arabic, 0 console errors ([05](05_QUALITY_AND_CI.md) section 5).

Contents: 1 Add a screen · 2 Add an API operation · 3 Add text in en-GB and ar · 4 Add a chart kind · 5 Add a Try example · 6 Add a capability · 7 Point the UI at a backend · 8 Build for production · 9 Add a test

## 1. Add a screen

1. **Strategy first.** Write the paragraph the UX quality bar asks for (section 3, step 1): which business question, for whom, what they do next. Then the architecture decision (what leads, what is a panel). Check `docs/ux/INTERACTION.md` section 1 so you do not reopen a decided layout.
2. **Route** in `features/<area>/<area>.routes.ts` (never `app.routes.ts`, which is foundation-owned):
   ```ts
   {
     path: 'my-page',
     loadComponent: () => import('./pages/my-page.page').then((m) => m.MyPage),
     providers: [provideTranslocoScope('<scope>')],
     canDeactivate: [unsavedChangesGuard],               // only if it holds input
     canActivate: [requireCapability('<capability>')],   // only if narrower than the area
     data: { title: 'nav.<area>.myPage', breadcrumb: 'nav.<area>.myPage', screenId: 'INS-<AREA>-nn' },
   },
   ```
   A new area (rare) needs a line in `app.routes.ts`, a rail entry in `shell/nav.config.ts`, a text scope (section 3) and a capability (section 6).
3. **Page**: standalone, `selector: 'ins-my-page'`, `changeDetection: ChangeDetectionStrategy.OnPush`, signals for state, `wc-` components only, `data-testid="INS-<AREA>-nn__<part>"` on interactive elements. Data through a store or `WcRegion` calling `InsightsApi` ([03](03_PATTERNS.md) section 3). Lists through `injectListRegion` with a stated default order.
4. **States**: loading (skeleton), empty (with examples only when empty), filtered-empty, error (in words, with retry and support reference), not connected, partial. Exercise each with `?__mock_error=500` and `?__mock_latency=2000,5000`.
5. **Rail sub-item** (if the screen is a view of an area): add it to the area's `views` in `shell/nav.config.ts`.
6. **Text** in en-GB and ar (section 3): route titles in `public/i18n/_root/nav-<area>.json` and `_root/ar/nav-<area>.json`; screen text in `public/i18n/<scope>/en-GB.json` and `ar.json`.
7. **Tests** beside the logic (section 9).
8. **Look at it**: render after the skeleton, after each section and after the responsive pass (UX quality bar section 3, step 4). Screenshots at 1366×768 and 390×844, both themes, Arabic. There is no checked-in screenshot script; the builders used Playwright ad hoc (`docs/dev/BUILD_PLAN.md` gate 6).

**Checks:** the gates; [UX_QUALITY_BAR.md](UX_QUALITY_BAR.md) hard gates and the T-tasks that touch the screen.

## 2. Add or change an API operation

The contract is the source of truth; the mock is its executable reference. Work **in this order** (`README.md` "New work follows…"; `docs/dev/API.md` intro):

1. **Contract**: `projects/wc-api/contracts/insights.yaml` (OpenAPI 3.1). Base path `/api/insights/v1/insights/…`; an `operationId`; the `Tenant` header parameter; `400` and `401` on every operation; `412` when it takes `If-Match`; `Idempotency-Key` and `422` on a POST that answers 201 or 202; `security: bearerAuth`; problems as `application/problem+json`. Shared schemas from `_common.yaml`. Then `python tools/check_contracts.py`.
2. **Model**: the TypeScript types in `projects/wc-api/src/lib/domains/insights/insights.models.ts`, kept identical to the schema **by hand** (`ng-openapi-gen` is installed but not used).
3. **Client**: one method in `insights.api.ts`, commented with its operationId and path, using `this.url('…')`, `qp(params)` for queries, `ifMatch(version)` and `idempotencyKey(...)` for writes. Example `insights.api.ts:153-156`:
   ```ts
   /** operationId getHomeBriefing — GET /insights/home/briefing */
   getHomeBriefing(params: { scope?: ScopeRef; size?: number } = {}): Observable<HomeBriefing> {
     return this.http.get<HomeBriefing>(this.url('home/briefing'), { params: qp(params) });
   }
   ```
4. **Mock handler**: in the matching `insights-<tag>.mock.ts` (or `insights.mock.ts` for core reads) with the handler factory `h(method, path, operationId, (req, ctx, caller) => …)` (`insights.mock.ts:409-417`). Resolve scope with `scoped(req, caller)` (404 outside the entitlement), check the capability (403), validate (`validation([{ field, code, message }])`), honour `If-Match` and `Idempotency-Key`, write through `MockStore` collections registered with `registerMockCollection`, append an audit entry. Worked example: `getHomeBriefing`, `insights.mock.ts:463`.
5. **Seed**: read-only data goes in the generator (`tools/gen-insights-demo-seed.mjs`, then regenerate) or `insights-content.seed.ts`; writable rows in a `registerMockCollection` seed.
6. **Reference data**: after adding or changing an `enum`, `python tools/gen-reference-data.py` and commit `reference-data.seed.generated.ts`.
7. **Store and page**: call the client from the store; never `HttpClient` in a component.
8. **Test**: behaviour in `insights-mock.spec.ts` (or a new spec, registered once in `src/libraries.spec.ts`).
9. **Tell the backend team.** The same operation must exist in K1_INSIGHTSSERVICES (`backend/`); until it does, a live tenant answers 404 or 405 and the screen must show its error state.

**Checks:** the gates; `check_contracts.py` OK; a spec for the happy path, each validation code, 403 for a missing capability, 404 out of scope, 412 on a stale version.

## 3. Add UI text in en-GB and ar

1. Choose the bundle: shared words in `public/i18n/_root/common.json`; library text in `_root/wc.json` (`wc.*`); route titles and rail labels in `_root/nav-<area>.json`; screen text in `public/i18n/<scope>/en-GB.json`.
2. Add the key named by meaning (`<scope>.<screen>.<element>`), in plain business words (no codes, no "tenant", no "mtd": UX quality bar section 2). Save as UTF-8 without BOM.
3. Add the **same key** to the Arabic file: `_root/ar/<fragment>.json` or `<scope>/ar.json`. Keep every `{{param}}` placeholder identical. Machine translation is the current practice; mark the release note that a native speaker must review it.
4. Use it: `{{ 'key' | transloco }}` or `| transloco: { n }` in templates; `inject(WcText).get('key', params)` in code.
5. If you edited a `_root` fragment: `node tools/merge-root-bundle.mjs --app insights-workspace` (regenerates `en-GB.json` and `ar.json`; never edit those by hand).
6. A **new text scope** also needs: the scope in `provideWcText({ scopes: [...] })` (`app.config.ts:39`), `provideTranslocoScope('<scope>')` on its routes, and both `<scope>/en-GB.json` and `<scope>/ar.json`. `i18n-check` and `i18n-lang-check` pick up any scope folder.

**Checks:** `i18n-check` no new hits; `i18n-lang-check --lang ar` shows the key done and 0 broken placeholders; open the screen with `?lang=ar` and confirm right-to-left layout and nothing clipped.

## 4. Add a chart kind

A kind touches the library, the fit rules, the text and, if it can be saved, the contract. Use `pareto` as the worked example: every place it appears is listed here.

1. **The union**: add the kind to `WcChartKind` (`projects/wc-ui/src/lib/domain/chart-card.component.ts:92-125`) and to `GALLERY_KINDS` (`:127`, drawn by `chart-kinds.ts`) or `HTML_KINDS` (`:129`, laid out in HTML).
2. **Drawing**: in `projects/wc-ui/src/lib/domain/chart-kinds.ts` add a case to `wcKindOptions` (`:120`, the Highcharts options; start from `c.base`, colours from `c.pal` only, give each point a `custom.key` and `className` from `c.classOf` so selection works), `wcKindTable` (`:762`, the Table view and screen-reader rows) and `wcKindHasData` (`:851`). Nulls stay null, never zero.
3. **Highcharts module**: if the kind needs one, add it to `KIND_MODULES` in `highcharts-setup.ts` (lazy, one chunk per module).
4. **Fit rules**: a spec line `S({ kind, group, measures, breakdowns, additive, minCategories, maxCategories, … })` in `projects/wc-ui/src/lib/domain/chart-fit.ts` (pareto at `:138`) and its score in the recommendation switch (pareto at `:281`).
5. **Thumbnail**: an SVG snippet in `chart-thumbs.ts` (pareto at `:23`).
6. **Text** (en-GB and ar, `_root/wc.json` and `_root/ar/wc.json`): `wc.chartKinds.kind.<kind>` (name), `wc.chartKinds.use.<kind>` (what it is for), `wc.chartKinds.reason.needs.<kind>` (why it is disabled), and any legend words under `wc.chartCard.<kind>`.
7. **Result mapping**: `features/shared/result-view/chart-data.ts` maps a query result to the card's inputs (pareto at `:163-167`); `ResultKind` in `result-view.model.ts:18` picks it up from `WcGalleryKind` unless excluded.
8. **Saving it**: add the snake_case value to `ChartType` in `insights.models.ts:1319-1322` **and** the `ChartType` enum in `insights.yaml` (`:3563`), regenerate reference data, and tell the backend (its enum must mirror it). `studio.store.ts:50` and `visualFromChart` (`:58`) convert between the Studio's kind and `ChartType`; dashboards use `dashboard-model.ts:264-280` (`COCKPIT_CHARTS`, `chartKindOf`).
9. **Gallery and tests**: add a sample to `features/report-studio/pages/chart-gallery.page.ts`; extend `chart-card.spec.ts` (options) and `chart-fit.spec.ts` (when it is offered).

**Checks:** the gates; `/insight-builder/gallery` in a development build shows it in light and dark, English and Arabic (mirrored), with the Table toggle and keyboard navigation; reduced motion draws without animation.

## 5. Add a Try example

1. Pick a question every bank can answer from the catalogue (no bank-specific measure), and the chart that suits it.
2. Add `{ key: '<key>', chart: '<StudioVisual>' }` to `EXAMPLES` in `features/report-studio/parts/ask-bar.component.ts:272-278`.
3. Add `reportStudio.ask.examples.<key>.q` (the question as typed) and `.label` (the button: "Trend · AUM by month") to `public/i18n/reportStudio/en-GB.json` **and** `ar.json`. An example whose question is missing is hidden (`:280-285` filters it out).
4. Run it on the Demo Bank and on a live tenant: the question must parse with no warning, return rows and open on the intended chart (a trend example switches to month by month over the financial year, `:293-300`).

**Checks:** the gates; the Try button runs the question, the chart is the intended kind, and a chip edit afterwards works.

## 6. Add a capability

1. **Declare it** in `INS_CAPABILITIES` (`core/capabilities.ts`) with a one-line comment saying what it allows.
2. **Grant it** to the right personas in `INSIGHTS_USERS` (`core/mock/session.seed.ts`). `session.seed.spec.ts` fails if the seed and the demo directory drift, if a person lacks exactly one `scope.*`, or lacks the area of their start page.
3. **Use it**: `matchCapability('<cap>')` on a route (code not downloaded), `requireCapability('<cap>')` on a page, or `entitlement.can('<cap>')` in a `computed` for an action. An area's rail entry lists it in `anyOf` (`shell/nav.config.ts`).
4. **Enforce it in the mock**: the handler answers 403 without it, as the server must.
5. **Contract and backend**: name it in the operation's description in `insights.yaml`; the backend's role mapping must grant it (see `backend/`).
6. Update the personas table in `README.md` and the kit README if a persona's areas change.

**Checks:** the gates; sign in as a persona with it and one without (`?demoUser=`): the action shows for one and is absent for the other; the mock returns 403 when the call is forced.

## 7. Point the UI at a backend

Three ways, from least to most change.

**a. Release kit (no rebuild).** `node release/kit/serve.mjs --port 8090 --backend http://<host>:<port>/InsightsServices/insights` (or `start-live.cmd <url>`). It serves `app/` and proxies `/api/insights/v1/insights/**` to that URL, dropping `Origin` and `Referer`. Choose the eMACH source in **Connect to**. Session, personas, UI text and reference data stay in the browser.

**b. Dev server with a proxy.** The `dib` serve configuration does this for DIB SIT: `npx ng serve insights-workspace -c dib` (port 4250) with `projects/insights-workspace/proxy.dib.mjs`:

```js
'/api/insights/v1/insights': {
  target: 'http://127.0.0.1:8250',
  changeOrigin: true,
  pathRewrite: { '^/api/insights/v1/insights': '/InsightsServices/insights' },
  configure: (proxy) => { proxy.on('proxyReq', (proxyReq) => { proxyReq.removeHeader('origin'); proxyReq.removeHeader('referer'); }); },
},
```

For another backend, change `target`, or copy it to `proxy.<name>.mjs` and add `"proxyConfig": "projects/insights-workspace/proxy.<name>.mjs"` to a serve configuration in `angular.json` (as `dib` does). The `dib` build also swaps `core/tenant/tenant-default.ts` for `tenant-default.dib.ts` so the browser starts on `dib`; with the default file it starts on Demo Bank and you choose in Connect to.

**c. Mock off (a real gateway).** Build or serve with `-c integration` (or edit `environment.ts` for production): `useMockApi: false`, `apiBaseUrl` set to the gateway origin (without `/api/insights/v1`), `signInUrl` set. Every API, including session and reference data, then goes to the gateway, and the ARX stub refuses sign-in until the real provider is bound in `core/auth/auth.ts`. Before that is possible, the backend must serve `session.yaml` and `reference-data.yaml` too ([01](01_ARCHITECTURE.md) section 6).

**Per domain** (supported): keep the mock on and remove a domain from `mockDomains` in the environment; its calls go to `apiBaseUrl` while the rest stay mocked (`core/mock/mock-domains.ts:28-39`).

**Checks:** the sign-in page shows the backend's sources with a green status dot and business date; personas with a mapped user show that user's name; the header badge reads "<source> · live data"; Home, a dashboard and an Insight Builder query answer; a backend error shows the screen's error state in words.

## 8. Build for production

| You want | Command | Output |
|---|---|---|
| The release package (demo sign-in, Demo Bank, optional live proxy) | `npm run build:ins:demo` (merges text, then `ng build insights-workspace -c demo`) | `dist/insights-workspace-demo/browser` |
| The real deployment (mock off, ARX) | `node tools/merge-root-bundle.mjs --app insights-workspace` then `npx ng build insights-workspace` | `dist/insights-workspace/browser` |
| A test gateway, debuggable | `npx ng build insights-workspace -c integration` | `dist/insights-workspace-integration` |
| Under a sub-path | add `--base-href /your-path/` | |

Verified 1 Dec 2026: `node node_modules/@angular/cli/bin/ng.js build insights-workspace -c demo` succeeded in 97 s (110 s wall clock): initial **1.02 MB raw, 189.77 kB estimated transfer**; 225 files, **9.2 MB** on disk (the largest lazy chunks are the Demo Bank seed, 3.07 MB raw / 591 kB transfer, and the catalogue, 1.05 MB / 143 kB); 3 component-style budget warnings ([05](05_QUALITY_AND_CI.md) section 4). Host the output as static files with a fallback to `index.html` and no caching of `index.html` or `/i18n/` (`deploy/demo/nginx.conf`, `release/kit/README.md`).

Do not ship the `production` configuration until ARX is bound: it builds, but nobody can sign in.

## 9. Add a test

- Put pure logic in a plain function beside the store and test it without TestBed (most specs here: `features/home/data/home-format.spec.ts`, `features/insights/data/insights-logic.spec.ts`).
- Mock behaviour through the real interceptor chain ([03](03_PATTERNS.md) section 12, pattern B).
- A spec under `features/<area>/` runs in that area's group automatically; a spec under `app/` outside `features/` runs in `app`; a **library spec must be imported once** in `src/libraries.spec.ts` or it never runs. A new spec file directly in `src/` must be added to a group in `tools/test-groups.mjs` (the tool fails otherwise, `test-groups.mjs:34-41`).
- Run one group: `node tools/test-groups.mjs --app insights-workspace --only <group>`; one file: `npx ng test insights-workspace --watch=false --include <path>.spec.ts`.

**Checks:** the new spec passes alone and in its group; the group's count rises by exactly your new tests.
