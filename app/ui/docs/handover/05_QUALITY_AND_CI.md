# 05 · Quality, CI and release

What is checked today, how to run it, the evidence from 1 Dec 2026, and a recommended CI pipeline. **There is no CI pipeline for this workspace** (no `.github/`, `.gitlab-ci.yml`, `azure-pipelines.yml`, `Jenkinsfile` or similar; the repository has no remote). Every gate below is run by hand. The one automated build is `deploy/demo/Dockerfile`, which builds the demo configuration inside an image.

Environment for every command (PowerShell, in the workspace root):

```powershell
$env:Path="C:\Users\pavan1.kallur\node22lts\package\bin;"+$env:Path; $env:NG_CLI_ANALYTICS="false"; $env:CI="true"
```

## 1. Unit and component tests

**Runner.** `@angular/build:unit-test` with Vitest 5 and jsdom (`angular.json` `test`; setup `projects/insights-workspace/src/test-setup.ts`, 15 s per-test budget). Only specs under `projects/insights-workspace/src` are discovered; library specs are pulled in by `src/libraries.spec.ts` (64 imports), each from exactly one place ([04](04_HOW_TO.md) section 9).

**Run them in groups, not all at once.** `node tools/test-groups.mjs --app insights-workspace` runs each group in its own `ng test` process, one after another. The reason is in the tool's header (`tools/test-groups.mjs:5-7`): run in one shared context, feature specs can leave state behind and exhaust memory (seen in the PMS UI: 36 failures in a full run, none in groups). The groups are `libraries` (`src/libraries.spec.ts`), `app` (`src/app/**` outside `features/`) and one per feature folder; a root spec in no group fails the run (`:34-41`).

**Current counts** (the integration lead's last full run of `integrate/v3`, supplied at handover; **not re-run for this document** because the build machine is short of memory):

| Group | Spec files | Tests | | Group | Spec files | Tests |
|---|---|---|---|---|---|---|
| `libraries` | 1 (64 library specs imported) | **464** | | `insights` | 1 | 19 |
| `app` | 6 | 29 | | `ops-board` | 1 | 19 |
| `admin` | 3 | 13 | | `regulatory` | 1 | 23 |
| `dashboards` | 1 | 33 | | `report-library` | 4 | 33 |
| `data-catalogue` | 1 | 18 | | `report-studio` | 4 | 56 |
| `home` | 2 | 23 | | `shared` | 5 | 36 |
| | | | | **Total, 12 groups** | | **766** |

What they cover: the Demo Bank seed invariants (the AUM bridge closes, roll-ups are sums of client rows), the query engine, worklist ranking, the period rules (59 vectors shared with the backend), mock handlers (scope, segregation of duties, idempotency, tenant pass-through), populations and segments, `wc-core` (entitlement, export, format, interceptors, i18n, locale, market, list state, region) and `wc-ui` formatting and charts (`src/libraries.spec.ts` comments); in the app, the session seed, auth binding, locale, tenant and data sources, theme and error pages; in features, mostly pure logic (formatters, Ask interpretation, Studio state and layout, ordinal order, report-link, run poller, ops-board model).

**Gaps.** No coverage is collected (no `coverage` option). Few component or page specs: the screens are verified by rendering, not by tests. **No end-to-end suite** is checked in. **Recommendation:** add a Playwright suite for the ten T-tasks of the UX quality bar, run against the demo build through `release/kit/serve.mjs`.

## 2. Lint

| Command | Scope | Result 1 Dec 2026 |
|---|---|---|
| `npx ng lint insights-workspace` | `projects/insights-workspace/**/*.ts, *.html` with `projects/insights-workspace/eslint.config.js` | **All files pass** (90 s) |
| `npx eslint projects/wc-ui/src projects/wc-core/src projects/wc-api/src` | the libraries, each with its own `eslint.config.js` (`wc` prefix) | Not run for this document |

Rules: `@eslint/js` recommended, `typescript-eslint` recommended and stylistic, `angular-eslint` TS recommended, template recommended and **template accessibility**, selector prefixes. Not lint rules (review only): library import boundaries ([02](02_WORKSPACE_AND_LIBRARIES.md) section 1), no hex colours, no `px` font sizes. `ng lint` does not cover the libraries: run both commands.

## 3. UI-text, language and contract gates

| Gate | Command | Result 1 Dec 2026 | Notes |
|---|---|---|---|
| Source gate | `node tools/i18n-check.mjs --app insights-workspace` | **TOTAL 6 0 0, exit 1** | All 6 hits are text inside comments the heuristic reads as UI text: `features/home/components/exception-list.component.ts:22`, `home/components/side-column.component.html:36-37`, `ops-board/ops-board.component.html:51`, `report-library/pages/library.page.html:13-14`. No real hard-coded text. **Recommendation:** reword those comments (or make the checker skip comments) so the gate is 0 and can fail CI |
| Arabic coverage | `node tools/i18n-lang-check.mjs --app insights-workspace --lang ar` | **4,076 / 4,391 keys (92.8%)**, 294 missing, 0 broken placeholders | Most missing keys are in `dashboards` (29) and `reportStudio` (11). Missing keys fall back to English. Use `--strict` in CI once complete |
| Root bundle merge | `node tools/merge-root-bundle.mjs --app insights-workspace` | 20 en-GB, 18 ar fragments merged; no change to the committed bundles | Fails on a key defined twice |
| Rendered key crawl | `python tools/keycrawl.py --app insights-workspace --base http://127.0.0.1:4230 --routes …` | Not run for this document (needs a server and Python Playwright) | No screen catalogue exists, so pass `--routes` |
| Contracts | `python tools/check_contracts.py` | **95 operations, 95 distinct ids, OK** | `insights.yaml` has 87 |
| Reference data | `python tools/gen-reference-data.py` | 96 lists | **Recommendation:** in CI, regenerate and fail if the file changes |

## 4. Build and budgets

`npm run build:ins:demo` (equivalently `node node_modules/@angular/cli/bin/ng.js build insights-workspace -c demo` after the merge), 1 Dec 2026, commit `3ec180a`:

| Measure | Value |
|---|---|
| Result | Success, 97 s bundle generation (110 s wall clock) |
| Initial total | **1.02 MB raw, 189.77 kB estimated transfer** (main 168 kB, styles 88 kB, five shared chunks) |
| Budgets (`angular.json`) | Initial: warning 1.1 MB, error 1.5 MB. Any component style: warning 4 kB, error 8 kB |
| Warnings | 3 component-style warnings: `shell/login/login.page.scss` 4.76 kB, `wc-ui/src/lib/domain/chart-card.component.scss` 4.03 kB, `features/ops-board/ops-board.component.scss` 4.06 kB |
| Largest lazy chunks | Demo Bank seed 3.07 MB (591 kB transfer), catalogue 1.05 MB (143 kB), mock runtime 312 kB, Insight Builder page 198 kB, Highcharts accessibility 134 kB, dashboard viewer 122 kB; 130 more |
| Output | `dist/insights-workspace-demo/browser`: 225 files, 9.2 MB |

History: the scaffold built at 757 kB initial on 25 Nov 2026 (`docs/dev/SCAFFOLD_NOTES.md` section 7); the growth to 1.02 MB is the feature screens' shared code. **Recommendation:** move the three warning styles under 4 kB (shared partials), and keep `--stats-json` as a CI artefact to watch the initial size against the 1.1 MB warning.

The `production` configuration was not built for this document; it shares the same sources and budgets but binds the ARX stub ([01](01_ARCHITECTURE.md) section 6).

## 5. The UX quality bar (summary)

The product team's release gate for every screen is copied into this folder as **[UX_QUALITY_BAR.md](UX_QUALITY_BAR.md)** (source dated 30 Nov 2026). A screen is not done until it passes every gate; a gate that cannot be met is raised with the product owner, never waived quietly.

- **Ten usability tasks (T1 to T10)**, each run two ways: scripted with Playwright on live (DIB) data at 1366×768 and 390×844, and walked through by an independent reviewer as the persona. Examples: T1 Head of Wealth, "Is AUM up this month, and why?", answer and driver within 30 s, 0 clicks from Home, no scrolling; T4 MIS analyst, AUM by branch vs last month as a table, saved and added to a dashboard in 60 s and 8 clicks; T10 T1 in Arabic.
- **Hard gates** that block release:
  - *Layout and answer:* first answer above the fold at both sizes; one primary action per area; examples only in the empty state.
  - *Words and numbers:* no internal codes, table names or hashes on screen; amounts with currency and short scale; counts grouped without currency; zero, missing and not-available displayed differently; one as-at date; every headline figure visible in its evidence.
  - *Charts:* type fits the question; ordinal order kept; part-of-whole shows values and a total; axes labelled; colours validated in both themes.
  - *Motion:* tokens only (`--motion-fast` 150 ms, `--motion-base` 240 ms, `--motion-chart` 600 ms); data changes morph the chart, never redraw; reduced motion verified.
  - *Accessibility:* WCAG 2.2 AA in light and dark; keyboard path for every task; every chart has a summary and a table; Lighthouse accessibility at least 95.
  - *Resilience:* 390 px, 200% zoom, long names and 12-digit numbers; every state designed.
  - *Performance:* skeleton under 100 ms; cached answer under 1 s, live under 3 s; CLS under 0.05; zero console errors.
  - *Platform:* works on DIB (AED) and k1-sit (INR) with no code branch; Arabic checked.
- **Per-screen process:** strategy, architecture, interaction decisions, implement with a render loop, independent critique (pass mark 32/40 on Nielsen's heuristics, no P0 or P1 open), usability, gate with screenshots at both widths, both themes and reduced motion.
- **Scorecard** per screen in the release report. Baseline on 30 Nov 2026: **21/40**.

**What the team must know about tooling.** The document names an "Impeccable" dual-agent critique and a "UX contract section 90": these are the product team's review tools and are **not in this repository**. None of the scripted T-tasks, Lighthouse runs, motion checks or CLS measurements is checked in either. **Recommendation:** build the Playwright T-task suite (section 1) and a Lighthouse CI step first; until then the gates are run and evidenced by hand.

## 6. Definition of done

A change is done when all of these hold:
1. **Gates green** ([04](04_HOW_TO.md) "the gates"): its test group passes, `ng lint` passes, no new `i18n-check` hits, no new Arabic missing keys and 0 broken placeholders, `check_contracts.py` OK if a contract changed, the demo build passes with no new budget warning.
2. **Contract order kept** for any data change: contract, model, client, mock, seed, page; the backend team told.
3. **Every string in both languages**; the screen checked with `?lang=ar`.
4. **The UX quality bar** gates for the screen, with screenshots at 1366×768 and 390×844, light and dark, reduced motion; the T-tasks that touch it pass.
5. **Rendered and looked at** with 0 console errors, every state forced once (`?__mock_error=500`, `?__mock_latency=2000,5000`), the personas that can reach it checked (`?demoUser=`).
6. **Both data sources**: Demo Bank, and a live tenant when one is available, with no code branch per bank.

`docs/dev/BUILD_PLAN.md` "Gates" and `docs/ux/INTERACTION.md` are the build-time versions of the same list.

## 7. Recommended CI pipeline (Recommendation: none exists)

Prerequisite: push the repository to the team's Git server. Then, on every pull request and on the main branch, on a runner with Node 22 and Python 3:

| Stage | Commands | Gate |
|---|---|---|
| 1 Install | `npm ci` | Lockfile honoured (npm 10.9.2) |
| 2 Generate and drift | `node tools/merge-root-bundle.mjs --app insights-workspace`; `pip install pyyaml && python tools/gen-reference-data.py`; `git diff --exit-code projects/insights-workspace/public/i18n/en-GB.json projects/insights-workspace/public/i18n/ar.json projects/wc-api/src/lib/domains/reference-data/reference-data.seed.generated.ts` | Fail if a generated file was not committed |
| 3 Static checks (parallel) | `npx ng lint insights-workspace` · `npx eslint projects/wc-ui/src projects/wc-core/src projects/wc-api/src` · `node tools/i18n-check.mjs --app insights-workspace` (after the 6 comment hits are fixed) · `node tools/i18n-lang-check.mjs --app insights-workspace --lang ar` (report; `--strict` later) · `python tools/check_contracts.py` · `npx tsc -p tsconfig.wcui-check.json` | Zero findings |
| 4 Unit tests | `node tools/test-groups.mjs --app insights-workspace` | All 12 groups pass. Groups can run as parallel jobs (`--only <group>`) on separate runners, never in one process |
| 5 Build | `npm run build:ins:demo` (and `npx ng build insights-workspace` once ARX is bound) | Exit 0; budgets are the gate; keep `--stats-json` |
| 6 Rendered checks | `node release/kit/serve.mjs --port 8080 &`; Playwright T-task suite and key crawl against it; Lighthouse accessibility | 0 raw keys, 0 console errors, T-tasks pass, Lighthouse at least 95 |
| 7 Package | `python tools/package_release.py --backend-docs <dir> --backend-dir <dir>` | Main branch only; upload the zip |

Cache `node_modules` and `.angular/cache`. Deployment is out of scope until the gateway, ARX and a hosting target exist.

## 8. Release packaging

The kit is `release/kit/`: `README.md` (run the demo, switch persona, switch data source, journeys), `serve.mjs`, `start-demo.cmd`, `start-live.cmd`. The zip is assembled by **`tools/package_release.py`**, modelled on the WealthConnect UK packager.

```bash
npm run build:ins:demo
python tools/package_release.py --dry-run                                 # list everything; write nothing
python tools/package_release.py --backend-docs <backend notes folder> \
                                --backend-dir <jar, config, catalogue snapshot folder> \
                                [--before-after <folder with index.html and img/>] [--name eMACH-Insights_<date>]
```

It writes `release/eMACH-Insights_<yyyy-mm-dd>.zip` (git-ignored) with everything under one folder:

| Zip path | From |
|---|---|
| `README.md`, `serve.mjs`, `start-demo.cmd`, `start-live.cmd` | `release/kit/` |
| `before-after.html`, `img/` | `--before-after <folder>` (default `docs/before-after/` when present; skipped with a warning otherwise) |
| `handover/` | `docs/handover/*` (00 to 05, `UX_QUALITY_BAR.md`) |
| `handover/backend/` | `--backend-docs <folder>` (the backend writer's notes) |
| `app/` | `dist/insights-workspace-demo/browser` (`--app` to override); the packager stops if it is missing |
| `source/` | root config files plus `projects/`, `tools/`, `docs/`, `deploy/`, `.vscode/`, without `node_modules`, `.angular`, `dist`, `release`, `.worktrees`, `.git`, caches, `docs/review` and screenshot folders |
| `backend/` | `--backend-dir <folder>`, copied as it is |

**Dry run, 1 Dec 2026** (no backend folders, no before-after page): **1,038 files, 19.5 MB before compression**: kit 4, handover 7, app 224, source 803 (insights-workspace 381, wc-ui 262, wc-api 61, wc-core 49, docs, tools, deploy, root files). No `node_modules`, `.angular`, `dist` or image evidence included. Two warnings, for what is still to be supplied: the before-after page and `handover/backend/`. `backend/` is added only when `--backend-dir` is given.

- **`serve.mjs`**: zero-dependency Node 18+ server for `./app`. Path traversal refused; a path that matches no file gets `index.html` (SPA fallback) when the request accepts `text/html` or has no extension, so addresses with a dot in an id (`/home/exceptions/ex-ev.settlement_fail`, `/data-catalogue/measures/m.aum`) open and reload (fixed 1 Dec 2026; before, any dotted path got a raw "Not found"); a missing asset requested without `text/html` is a real 404; `index.html` and `/i18n/*` are `no-cache`, everything else immutable for a year; `X-Content-Type-Options` and `Referrer-Policy` set. Binds to 127.0.0.1 unless `--host`. With `--backend <url>` (or `INSIGHTS_BACKEND`) it proxies `/api/insights/v1/insights/**` to `<url>/**`, dropping `Origin` and `Referer` as `proxy.dib.mjs` does; an unreachable backend answers 502 problem JSON. Without a backend, `GET …/health` answers an empty source list (so the sign-in page offers only Demo Bank, with no console error) and other API calls answer 503. Verified 1 Dec 2026 against the demo build and a stub backend: path rewrite, header removal, POST body, 502 and SPA fallback; the sign-in page, Home and Insight Builder rendered with 0 console errors.
- **Starting source in live mode:** with a backend and no `?tenant=` or remembered choice, the sign-in page starts on the first connected eMACH source the backend's `/health` lists (`startingSource` in `core/tenant/data-sources.ts`). Demo Bank is the start only when there is no backend or none is reachable, or when a build swaps `tenant-default.ts` for a named default.
- **Hosting elsewhere:** copy `app/`, add the `index.html` fallback, do not cache `index.html` or `/i18n/` (`deploy/demo/nginx.conf`, `web.config`). For live data, the web server must proxy the Insights API path as `serve.mjs` does; the shipped `nginx.conf` does not.
- **Remember** the package is the `demo` configuration: demo sign-in, Demo Bank in the browser, live tenants through the proxy with the unsigned demo token. It is not a production client until ARX is bound.

**Recommendation:** run the packager as CI stage 7 and add a Content-Security-Policy at the web server.
