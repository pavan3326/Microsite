# 03 · Cross-cutting patterns

The patterns every screen uses, each with a short excerpt from the real code (file:line at commit `3ec180a`). The rules behind them are in [`docs/ux/INTERACTION.md`](../ux/INTERACTION.md), [`docs/dev/BUILD_PLAN.md`](../dev/BUILD_PLAN.md) "Build rules" and [UX_QUALITY_BAR.md](UX_QUALITY_BAR.md). Copy the working pattern rather than invent one. Paths are relative to `projects/insights-workspace/src/app/` unless they start with `projects/`.

Contents: 1 Routing and screen ids · 2 Entitlement · 3 Page regions and stores · 4 Lists in the URL · 5 Insight Builder state · 6 Errors and not-connected · 7 Conflicts and versions · 8 UI text · 9 Charts · 10 Tenant, scope and wording · 11 Portal links · 12 Tests · 13 Performance · 14 Security notes

## 1. Routing and screen ids

Every area is lazy (`loadChildren`) behind its capability, and every page lazy (`loadComponent`). `app.routes.ts:91-94`:

```ts
/** One work area: lazy, behind its capability, so a role without it never downloads it. */
function area(path: string, capability: InsCapability, load: Route['loadChildren'], breadcrumb: string): Route {
  return { path, canMatch: [matchCapability(capability)], loadChildren: load, data: { breadcrumb } };
}
```

Inside an area the route provides its text scope and carries `data: { title, breadcrumb, screenId }` as **keys**, not text. `features/report-studio/report-studio.routes.ts:9-19`:

```ts
{
  path: '',
  loadComponent: () => import('./report-studio.page').then((m) => m.ReportStudioPage),
  providers: [provideTranslocoScope('reportStudio')],
  data: {
    title: 'nav.reportStudio.home',
    breadcrumb: 'nav.reportStudio.home',
    screenId: 'INS-RST-01',
  },
},
```

A development-only page is registered behind a flag (`report-studio.routes.ts:23-36`: `...(INS_FEATURES.devPages ? [{ path: 'gallery', … }] : [])`).

**Test ids:** `data-testid="<screenId>__<part>"` on interactive elements, for example `data-testid="INS-RST-01__try"` (`report-studio/parts/ask-bar.component.ts:61`). Scripted usability tests and the crawl rely on them.

**Deep links are the cross-area contract**: navigate by URL, never import another area (`docs/dev/BUILD_PLAN.md` "Cross-area URL contract"): `/home?scope=L1:NORTH`, `/home/work/<itemId>`, `?client=<cif>` for the client brief, `/dashboards/<id>?edit=1`, `/insight-builder?report=<id>|question=<text>|measure=<id>`, `/insights/ask?q=…`, `/data-catalogue/measures/<id>`.

## 2. Entitlement

- The session returns the capabilities; in the demo they come from `INSIGHTS_USERS` (`core/mock/session.seed.ts:20-62`). Codes outside `INS_CAPABILITIES` are ignored (`provideWcCapabilities`, `app.config.ts:36`).
- **Missing capability: hidden.** A state-locked action (certified dashboard, maker equals checker) is shown **disabled with its reason** (`docs/ux/INTERACTION.md` section 2).
- In code, the service inside a `computed`. `features/dashboards/pages/dashboard-viewer.page.ts:112-113`:

```ts
protected readonly canBuild = computed(() => this.entitlement.can('dash.build'));
protected readonly canShareCap = computed(() => this.entitlement.can('dash.share'));
```

- The rail filters by capability before render (`shell/nav.config.ts:68-81`).
- **The server decides.** The mock shows the intended server behaviour: 403 for a missing capability, 404 for a record or scope outside the person's entitlement, so nothing leaks (`docs/dev/DEMO_DATA.md` "Persona scopes"). Client lists need `client.data`; counts do not (`core/capabilities.ts:44-45`).

## 3. Page regions and stores

**`WcRegion<T>`** (`projects/wc-core/src/lib/state/region.ts:70`) is the one helper for an independently loading region: `data`, `state` ('loading' | 'ready' | 'empty' | 'error'), `refreshing`, `stale` (previous data kept after a failed refresh), `reference` (support code from the correlation id). Feature code uses it rather than writing its own (`region.ts:7-13`). Home's store, `features/home/data/home.store.ts:17-36`:

```ts
@Injectable({ providedIn: 'root' })
export class HomeStore {
  private readonly api = inject(InsightsApi);
  …
  readonly briefing = new WcRegion<HomeBriefing>(() => this.api.getHomeBriefing({ ...this.scopeParam(), size: EXCEPTION_PREVIEW }), { asAt: (b) => b.asAt.timestamp });
  readonly worklist = new WcRegion<WorklistPage>(() => this.api.listWorklist({ ...this.scopeParam(), size: WORKLIST_PAGE, sort: '-priorityScore' }), {
    isEmpty: (p) => p.total === 0 && !(p.longOverdue?.total ?? 0),
  });
```

Notes for maintainers:
- `providedIn: 'root'` only where state must survive navigation (Home keeps its place across briefing and split view, `home.store.ts:12-16`). Other stores are page-provided (`@Injectable()`): `dashboard-view.store.ts`, `studio.store.ts`, `catalogue.store.ts`, `segment.store.ts`, `ops-board.store.ts`.
- Stores call `InsightsApi`; components never call `HttpClient`.
- Pure logic sits in plain functions beside the store (`home-format.ts`, `insights/data/*.logic.ts`, `ops-board.model.ts`) so it is tested without TestBed.

## 4. Lists in the URL

`injectListRegion` (`projects/wc-core/src/lib/state/region.ts:18-21`) keeps search, filters, sort, page and view in the query string, refetches on every change (cancelling the request in flight) and maps to `wc-data-table` states. `features/dashboards/pages/dashboards-library.page.ts:34-37`:

```ts
readonly list = injectListRegion<DashboardSummary>({
  defaults: { sort: ['certified', 'name'], size: 50, view: 'cards', filterKeys: ['filter'], filters: { filter: ['certified'] } },
  fetch: (p) => this.api.listDashboards({ q: p['q'] || undefined, filter: (p['filter'] as LibraryFilter) || undefined, sort: p['sort'], page: Number(p['page'] ?? 1), size: 50 }),
});
```

Every list has an intentional default order stated in its header (`docs/ux/INTERACTION.md` section 2 "Ordering"): worklist and exceptions by priority score, org units and clients by AUM, events and runs by time, catalogue by area then name.

## 5. Insight Builder state

The Studio is the most complex screen. One immutable `StudioState` signal (`features/report-studio/state/studio.store.ts:78`); **every edit goes through `update()`**, which gives one undo step, keeps the pivot in step with the breakdowns, applies the default period and falls back to a fitting chart kind in the same step (`:327-336`):

```ts
/** Every edit goes through here: new state, one undo step (coalesced per `group`), autosave. */
update(fn: (s: StudioState) => StudioState, group: string | null = null): void {
  const prev = this.state();
  let next = fn(prev);
  if (next === prev) return;
  if (next.breakdowns !== prev.breakdowns) next = { ...next, pivot: syncPivot(next.breakdowns, next.pivot) };
  next = withDefaultPeriod(prev, next, (id) => this.catalogue.measureById().get(id)?.time);
```

The preview is derived: `toQueryRequest(state)` (`state/query-mapping.ts`) feeds a debounced, de-duplicated `runQuery` stream with cancel (`studio.store.ts:200-236`): `distinctUntilChanged` on a query key, `debounceTime`, `switchMap` to `api.runQuery(q)`, `takeUntil(this.cancel$)` so Cancel aborts the HTTP call. Drafts are written locally on every change and to the server once saved (`:241-250`). The Ask bar is parsed in `state/ask-interpret.ts`; warnings for unknown words in `ask-warnings.spec.ts`.

## 6. Errors and not-connected

- `problemInterceptor` turns every HTTP error into an `ApiError` (`projects/wc-core/src/lib/http/interceptors.ts:48-71`).
- Screens say **what failed in words, never a raw code**. `report-studio/parts/preview.component.ts:129-150`:

```ts
const api = e instanceof ApiError ? e : null;
const status = api?.status ?? 0;
const problem = this.store.problem();
if (problem && (status === 422 || status === 400)) {
  const reason = problem.message || api?.detail || api?.title || '';
  return { heading: reason ? t('errInvalid', { reason }) : t('invalidHeading'), body: t('invalidBody') };
}
const timedOut = !api || api.kind === 'network' || status === 0 || status === 408 || status === 504 || (e instanceof Error && e.name === 'TimeoutError');
if (timedOut) return { heading: t('errTimeout'), body: t('errTimeoutBody') };
if (status === 403) return { heading: t('errAccess'), body: api?.detail ?? '' };
```

- **Zero, missing and not-available are three different displays** (UX quality bar section 2). A measure the source does not back comes back with `connected: false`, null values and a `notConnected` entry; the result view shows `not-connected`, never zero (`shared/result-view/result-view.model.ts:22-23`). A blank answer always says why (`shared/ask/answer-sentence.ts:9-12`).
- Exercise every state with `?__mock_error=500` and `?__mock_latency=2000,5000` in a development build ([01](01_ARCHITECTURE.md) section 7).

## 7. Conflicts, versions and idempotency

- Versioned writes send `If-Match` from the version last read: `this.api.updateDashboard(d.id, { … }, d.version)` (`features/dashboards/data/dashboard-view.store.ts:259`). A stale version answers 412; the interceptor raises a conflict event and the form shows its own banner.
- Creates and starts send `Idempotency-Key` (`idempotencyKey`, `newIdempotencyKey` in `projects/wc-api/src/lib/common/api-base.ts`); the mock honours both (`docs/dev/DEMO_DATA.md` "Writes"; `projects/wc-api/src/lib/mock/mock-idempotency.ts`).
- Segregation of duties (maker is not checker, requester is not decider) is enforced server-side and answered 409 (`INS-REG-SOD` in the mock).

## 8. UI text

- Every string through Transloco; `i18n-check` is the gate. In templates `{{ 'key' | transloco }}`; in code `inject(WcText).get(key, params)` or `TranslocoService.translate`. `report-studio/parts/ask-bar.component.ts:61-64`:

```html
<div class="ask__try" role="group" [attr.aria-label]="'reportStudio.ask.tryLabel' | transloco" data-testid="INS-RST-01__try">
  <span class="ask__tryl">{{ 'reportStudio.ask.tryLabel' | transloco }}</span>
  @for (e of examples(); track e.q) {
    <button wcButton size="small" variant="tertiary" type="button" [disabled]="busy()" (click)="tryExample(e.q, e.chart)" …>{{ e.label }}</button>
```

- Arrays built in code hold **keys**; text resolves at render.
- Every key goes in **both** `en-GB.json` and `ar.json` of its bundle. A key missing in Arabic falls back to English (not an error, but `i18n-lang-check` reports it).
- Deliberate literals (data, server-composed mock text) carry `// i18n-ok: <reason>` (for example `core/tenant/data-sources.ts:132`).
- Catalogue names come from the server (and the entity's wording); the app keeps a small map of business names in `features/shared/catalogue-names.ts` and `_root/catalogue-names.json`.

## 9. Charts

Feature code renders `wc-chart-card` and never imports Highcharts. The shared result view maps a query result to the card's inputs (`shared/result-view/chart-data.ts`) and binds them all (`shared/result-view/result-view.component.html:22-44`):

```html
<wc-chart-card
  [title]="title()"
  [kind]="c.kind"
  [series]="c.series"
  [categories]="c.categories"
  [nodes]="c.nodes ?? []"
  [links]="c.links ?? []"
  …
  [valueFormat]="c.fmt"
  [selected]="selectedShown()"
  [asAt]="asAt()?.businessDate ?? null"
  [menuItems]="menuItems()"
  (menuAction)="menuAction.emit($event)"
  (pointClick)="onPoint($event)"
```

- **Pick the kind by the question**, through `chart-fit.ts` (`projects/wc-ui/src/lib/domain/chart-fit.ts`): each kind declares its group, measure and breakdown counts, additivity and category limits; unfitting kinds are disabled with a reason (`wc.chartKinds.reason.needs.*`).
- **Ordinal dimensions** (risk profile, age band) keep their natural order: `shared/result-view/ordinal.ts`.
- **Cross-filter:** dashboards pass `selected` and `dimmed` keys and listen to `pointClick` (`features/dashboards/components/dashboard-widget.component.html:54`).
- Amounts use the market's short scale and currency; counts are grouped and carry no currency (`wcChartValue`, `chart-options.ts`).

## 10. Tenant, scope and business-line wording

- The tenant header is added by the interceptor; a call that must target another tenant sets it itself with `insightsTenant(id)` (`projects/wc-api/src/lib/domains/insights/insights.api.ts:107-108`). `DataSourceService.me()` does this per tenant (`core/tenant/data-sources.ts:285-288`).
- **Scope** is a URL parameter (`scope=L2:BR-KOL-01`) read by the shared scope bar (`features/shared/scope-bar/scope.service.ts`) and passed on every read; absent means the person's root. The server clamps it.
- **Wording:** never branch on a tenant or bank in code. Business-line terms come from `GET /insights/terminology` (entity-scoped) and are applied by `terminologyInterceptor` and the `insTerm` pipe (`core/locale/`). Numbers follow the entity's display market (`core/market.ts:106-125`), so DIB (AED, Gulf time) and K1 SIT (INR, IST) render correctly with no code branch (UX quality bar section 2 "Platform").

## 11. Portal links

Insights shows and routes; the eMACH portals act. Actions resolve through the route contract `GET /insights/links` (`features/shared/portal-link/portal-link.service.ts`) into `{ label, href, newTab, disabledReason }` and render with `portal-link.component.ts` (opens in a new tab). In the demo every target opens `/portal-stub` (dev builds) or the page the link names.

## 12. Tests

**Runner.** `@angular/build:unit-test` with Vitest and jsdom (`angular.json` `test`), setup `src/test-setup.ts` (stubs `ResizeObserver`, `IntersectionObserver`, `scrollIntoView`; 15 s per-test budget). Only specs under `projects/insights-workspace/src` are discovered; library specs are registered in `src/libraries.spec.ts`, each **imported from exactly one place**.

**Pattern A: pure logic, no TestBed.** `shell/error-pages.spec.ts:4-12`:

```ts
describe('error page: not found or no access', () => {
  const can = (held: string[]) => (c: string) => held.includes(c);
  it('says no access for an area the role does not hold, not found otherwise', () => {
    expect(notAvailableKind('/admin/audit', false, can(['area.home']))).toBe('no-access');
```

Most feature specs are this kind (`home-format.spec.ts`, `insights-logic.spec.ts`, `studio-state.spec.ts`, `ops-board.model.spec.ts`).

**Pattern B: mock-backend behaviour through the real interceptor chain.** `projects/wc-api/src/lib/domains/insights/insights-mock.spec.ts:36-45`:

```ts
TestBed.configureTestingModule({
  providers: [
    { provide: WC_ENVIRONMENT, useValue: { production: false, useMockApi: true, apiBaseUrl: '' } },
    provideHttpClient(withInterceptors([...WC_CORE_INTERCEPTORS, mockBackendInterceptor])),
    provideHttpClientTesting(),
    provideMockEngine({ latencyMs: [0, 0], runtime: () => Promise.resolve(RUNTIME), passThrough: (req, rel) => … }),
  ],
});
TestBed.inject(MockStore).reset();
```

These specs are the executable description of the contract for the backend team (scope, segregation of duties, idempotency, tenant pass-through).

**Pattern C: components with the real root bundle.** `projects/wc-ui/src/lib/domain/chart-card.spec.ts:11-14` creates the component with `TranslocoTestingModule.forRoot({ langs: { 'en-GB': rootBundle }, … })` and asserts on the computed Highcharts options: jsdom has no layout, so Highcharts never loads (the card waits for a width). `provideWcTextTesting` (`projects/wc-core/src/lib/i18n/i18n.testing.ts`) is the `@wc/core` equivalent for app components. There are few component or page specs in this workspace; most coverage is pure logic and mock behaviour.

## 13. Performance

- Initial bundle 1.02 MB raw, 189.8 kB transfer (demo build, 1 Dec 2026), under the 1.1 MB warning budget. Everything heavy is lazy: each area, Highcharts and each kind's module, the mock runtime (312 kB), the Demo Bank seed (3.07 MB) and catalogue (1.05 MB).
- Per-component styles have a 4 kB warning budget; put larger styles in a feature partial (`features/regulatory/_regulatory.scss`, `features/data-catalogue/catalogue.scss`).
- Queries are debounced and de-duplicated (section 5); the Studio shows "still running" after 4 s with Cancel.
- The UX quality bar's performance gates (skeleton under 100 ms, cached answer under 1 s, CLS under 0.05) are **not measured by any tool in this repository** ([05](05_QUALITY_AND_CI.md)).

## 14. Security notes

- **The demo sign-in is not security.** The demo token is unsigned (`core/auth/demo-token.ts`) and the password is shown on the page (`DEMO_PASSWORD`, `core/auth/demo-directory.ts:255`). It reaches live tenants in the demo build, so live data must be SIT only. Production binds the ARX stub, which sends no token (`core/auth/arx-auth.provider.ts`).
- Capabilities only hide UI; the backend must enforce every one, and clamp scope.
- `pii.unmask` is declared and granted to nobody; client names need `client.data`.
- Catalogue formulas and source columns (which name eMACH tables) are returned only to `admin.catalogue` or `report.sqlMode` holders (`docs/dev/API.md` section 1). An open item asks the server to stop sending event `condition` text to non-admins (`docs/dev/MERGE_BACKLOG.md` H1).
- Browser storage holds only conveniences (tenant choice, theme, language, demo session, mock store); every access is guarded (`core/tenant/tenant.service.ts:143-158`, `core/theme/theme.ts:22-37`).
- `serve.mjs` and `deploy/demo/nginx.conf` set `X-Content-Type-Options` and `Referrer-Policy` only. **Recommendation:** add a Content-Security-Policy at the web server before any customer deployment.
