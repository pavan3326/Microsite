# Deal Studio

Deal Studio is Intellect's platform for **sales, presales, product, admin, and leadership teams**, paired with client-facing **Deal Room microsites** for **prospects and existing customers**, containing:

- `app/ui/`: Angular 22 workspace with two apps (`studio` for Intellect sales, presales, product, admin, and leadership teams; `deal-room` microsites for prospects and existing customers) plus shared libraries (`wc-core`, `wc-ui`, `wc-api`).
- `app/api/`: Spring Boot 3.3 / Java 21 / Maven backend service (default `local` profile uses H2 in-memory Oracle mode; `oracle` profile connects to Oracle 19c).
- `app/db/`: Flyway database migrations, seed generators, and demo files.
- `scope/`, `design/`, `architecture/`, `options/`, `received/`: Scope register, UX/architecture specs, and standalone HTML prototypes.
- `sources/2026-12-07_briefing/`: Original 7 Dec 2026 briefing pack (recording via Git LFS, transcript, Lakshya deck, Deal Room 2.0 UK sample, P0–P5 stage definitions).

## Running on Replit

The primary workflow (`Start application`) runs the **Deal Studio (`studio`)** Angular app on port `5000` using the built-in in-browser stand-in API (no database or external secrets required):

```bash
cd app/ui && NG_CLI_ANALYTICS=false node tools/merge-root-bundle.mjs --app studio && NG_CLI_ANALYTICS=false npx ng serve studio --host 0.0.0.0 --port 5000
```

- **Demo sign-in**: Pick any persona card on the sign-in page, or append `?demoUser=<code>` (for example `?demoUser=fnl` for Asha Rao, Functional lead).
- **Deal Room app**: Run `cd app/ui && npm run start:room -- --host 0.0.0.0 --port 5000` (or another port) to preview the prospect-facing `deal-room` app.
- **Live Spring Boot API (`app/api`)**: Requires Java 21 (`pom.xml` targets Java 21) and runs on port `8420` via `mvn spring-boot:run`. The Studio app can proxy `/api` and `/health` to it using `npm run start:studio:live`.

## Replit Setup Notes

- Node.js 22 (`nodejs-22`) is configured in `.replit` as required by Angular 22.
- `app/ui/angular.json` has `cli.analytics: false` and `allowedHosts: true` on `studio` and `deal-room` dev servers so the Replit preview iframe works.
- UI dependencies in `app/ui/package.json` and `app/ui/package-lock.json` were updated to Angular 22.3.x / safe transitive versions (`vite@8.3.8`, `handlebars@4.7.10`, `cross-spawn@7.1.2`) to pass Replit's package security policy.
