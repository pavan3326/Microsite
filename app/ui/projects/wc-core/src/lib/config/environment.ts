import { InjectionToken } from '@angular/core';

/**
 * Runtime environment shared by every portal. Each application provides its own value
 * (partner-portal: `src/environments/environment*.ts`).
 */
export interface WcEnvironment {
  /** Production build: dev-only tools (Reset demo data, `?__mock_error=`) are hidden. */
  readonly production: boolean;
  /** When true, the mock engine answers every call under the market's API base path in-process. */
  readonly useMockApi: boolean;
  /** Base URL of the API gateway, without the API base path (`/api/uk/v1`, `/api/pms/v1`). Empty string = same origin. */
  readonly apiBaseUrl: string;
  /**
   * Wave 8b: which mock domains answer while `useMockApi` is on — the switch for moving one area at a time to the real
   * backend. Absent: every domain the application's mock declares. A domain left out (or a path under the API base path
   * that belongs to no declared domain) passes through to the network instead of being answered or 404'd by the mock.
   * The PMS Workspace domains are listed in `core/mock/mock-domains.ts` (`session`, `reference-data`, `desk-frame`,
   * `desk-strategies`, `desk-deploy`, `desk-orders`, `desk-rebalance`, `desk-performance`, `desk-approvals`, `desk-team`,
   * `desk-leadership`; `pms-desk` is shorthand for every `desk-*` domain).
   */
  readonly mockDomains?: readonly string[];
  /** Simulated latency range for the mock backend, in ms. Default [150, 400] (Engineering Guide §6). */
  readonly mockLatencyMs?: readonly [number, number];
  /**
   * Where "Sign in again" goes after a 401 (session expired). Absent or empty: the page reloads, which is
   * what the in-browser mock needs (its session never expires on its own).
   */
  readonly signInUrl?: string;
}

export const WC_ENVIRONMENT = new InjectionToken<WcEnvironment>('WC_ENVIRONMENT', {
  providedIn: 'root',
  factory: () => ({ production: false, useMockApi: true, apiBaseUrl: '' }),
});

/**
 * The library default API base path (Engineering Guide §5), WealthConnect UK. Since D-003 the base path in
 * force is the market's (`inject(WC_MARKET).apiBasePath`, or `wcApiBasePath()` outside injection); the PMS
 * apps use `/api/pms/v1`. Kept for callers and specs that run on the default market.
 */
export const WC_API_BASE_PATH = '/api/uk/v1';
