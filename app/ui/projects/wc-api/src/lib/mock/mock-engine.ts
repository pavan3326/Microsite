import {
  HttpErrorResponse,
  HttpEvent,
  HttpHeaders,
  HttpInterceptorFn,
  HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { EnvironmentProviders, InjectionToken, inject, makeEnvironmentProviders } from '@angular/core';
import { WC_DEMO_DATA_RESET, WC_ENVIRONMENT, WC_MARKET } from '@wc/core';
import { Observable, from, mergeMap, of, throwError, timer } from 'rxjs';
import { MockRouter } from './mock-router';
import { MockConflictError, MockStore } from './mock-store';
import { HttpMethod, MockContext, MockHandler, MockRequest, MockResponse, MockSessionContext } from './mock-types';
import { conflict, problem } from './mock-helpers';

/** What the application's mock runtime supplies: handlers, the session resolver and the clock. */
export interface MockRuntime {
  readonly handlers: readonly MockHandler[];
  readonly resolveSession: (store: MockStore) => MockSessionContext;
  readonly now: () => Date;
}

/**
 * Wave 8b: one area of the API the mock can answer or hand to the network. `prefixes` are relative to the market's API
 * base path (`/desk/orders`, `/reference-data`); a path belongs to the domain with the longest matching prefix.
 */
export interface MockDomain {
  readonly name: string;
  readonly prefixes: readonly string[];
}

export interface MockBackendConfig {
  readonly latencyMs: readonly [number, number];
  /** `?__mock_error=` forcing is honoured only outside production (Engineering Guide §6). */
  readonly allowForcedErrors: boolean;
  /**
   * Loads the handlers. Lazy by default, so the seeds and every domain's handlers stay out of the
   * initial bundle; tests pass their own runtime.
   */
  readonly runtime: () => Promise<MockRuntime>;
  /**
   * Wave 8b, the per-domain switch. The application's domains (absent: the mock answers every path under the base path,
   * as before — the specs rely on that). With domains declared, a request is answered by the mock only when its path
   * belongs to a domain that is switched on (`mocked`); anything else — a domain switched off, or a path in no domain —
   * passes through to the network untouched, so a real service can take over one area at a time.
   */
  readonly domains?: readonly MockDomain[];
  /**
   * The domains switched on (`environment.mockDomains`). Absent: every declared domain. An entry may be an alias from
   * `aliases` (for example `pms-desk` for every `desk-*` domain).
   */
  readonly mocked?: readonly string[];
  readonly aliases?: Readonly<Record<string, readonly string[]>>;
  /**
   * eMACH Insights, 26 Nov 2026: a request-level pass-through, checked after the domain switch. True → the request goes
   * to the network untouched (Insights: any tenant other than the synthetic `demo`, so k1-sit / dib reach the backend).
   * `relPath` is relative to the API base path.
   */
  readonly passThrough?: (req: HttpRequest<unknown>, relPath: string) => boolean;
}

export const MOCK_BACKEND_CONFIG = new InjectionToken<MockBackendConfig>('MOCK_BACKEND_CONFIG');

const FORCE_PARAM = '__mock_error';
const FORCE_SCOPE_PARAM = '__mock_scope';
const FORCIBLE = new Set([400, 401, 403, 404, 409, 412, 422, 500, 503]);

const routers = new WeakMap<readonly MockHandler[], MockRouter>();
function routerFor(handlers: readonly MockHandler[]): MockRouter {
  let r = routers.get(handlers);
  if (!r) {
    r = new MockRouter(handlers);
    routers.set(handlers, r);
  }
  return r;
}

/**
 * Registers the mock engine with an application-supplied runtime (its own handlers, session resolver and
 * clock). The interceptor itself (`mockBackendInterceptor`) is always in the chain, last, and passes requests
 * through untouched unless this provider is present.
 *
 * eMACH PMS, 6 Oct 2026: split from WealthConnect's `mock-backend.ts`; the WealthConnect registry and
 * `provideMockBackend()` were removed with the UK domains, so every application brings its own runtime.
 */
export function provideMockEngine(config: Partial<MockBackendConfig> & Pick<MockBackendConfig, 'runtime'>): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: MOCK_BACKEND_CONFIG,
      useFactory: () => {
        const env = inject(WC_ENVIRONMENT);
        return {
          latencyMs: config.latencyMs ?? env.mockLatencyMs ?? [150, 400],
          allowForcedErrors: config.allowForcedErrors ?? !env.production,
          runtime: config.runtime,
          domains: config.domains,
          mocked: config.mocked ?? env.mockDomains,
          aliases: config.aliases,
          passThrough: config.passThrough,
        } satisfies MockBackendConfig;
      },
    },
    // "Reset demo data" in the shell: offered only while the mock answers (no static mock import in the shell).
    {
      provide: WC_DEMO_DATA_RESET,
      useFactory: () => {
        const store = inject(MockStore);
        return () => store.reset();
      },
    },
  ]);
}

/**
 * Answers `{market API base path}/**` (D-003: `/api/uk/v1` by default, `/api/pms/v1` in the PMS apps) from the in-memory store, with simulated latency (150–400 ms) so loading
 * states are exercised. Force an error with `?__mock_error=500|412|422` on the request, or on the
 * page URL (optionally narrowed with `&__mock_scope=<path fragment>`; the session call is never
 * forced from the page URL so the shell still loads).
 *
 * Slow mode for testing loading states (ported from WealthConnect LS-05, D-014): `?__mock_latency=2000,5000` on the
 * page URL sets the latency range in ms for the rest of the browser session (kept in session storage, so it survives
 * navigation); `?__mock_latency=off` returns to normal. Like forced errors, only outside production.
 */
export const mockBackendInterceptor: HttpInterceptorFn = (req, next) => {
  const config = inject(MOCK_BACKEND_CONFIG, { optional: true });
  if (!config) return next(req);
  const url = parseUrl(req.urlWithParams);
  const baseIndex = url.pathname.indexOf(inject(WC_MARKET).apiBasePath + '/');
  if (baseIndex < 0) return next(req);
  const path = url.pathname.slice(baseIndex);
  // Wave 8b: a domain switched off, or a path in no declared domain, goes to the real backend (never a mock 404).
  const relPath = path.slice(inject(WC_MARKET).apiBasePath.length);
  if (!isMocked(config, relPath)) return next(req);
  if (config.passThrough?.(req, relPath)) return next(req);
  const store = inject(MockStore);
  const latency = pickLatency((config.allowForcedErrors && latencyOverride()) || config.latencyMs);
  const forced = config.allowForcedErrors ? forcedError(url, path) : null;
  // Outside production: every operation the mock answers is logged on the window, so the interaction check
  // (pms_desk_interact.mjs) can tell which reads a click caused — the mock answers in the browser, so nothing reaches the network.
  if (config.allowForcedErrors && typeof window !== 'undefined') ((window as unknown as { __wcApiLog?: string[] }).__wcApiLog ??= []).push(`${req.method} ${path}${url.search}`);
  return from(config.runtime()).pipe(
    mergeMap((runtime) => {
      const ctx: MockContext = { store, session: () => runtime.resolveSession(store), now: runtime.now };
      const response = forced ?? dispatch(runtime.handlers, req, path, url.searchParams, ctx);
      // A handler may answer later (Deal Studio slice 1a: a minutes upload reads the file first).
      return response instanceof Promise ? from(response).pipe(mergeMap((r) => respond(r, req, latency))) : respond(response, req, latency);
    }),
  );
};

/** The domain a path (relative to the API base path) belongs to: the longest matching prefix, or null. */
export function mockDomainOf(domains: readonly MockDomain[], relPath: string): string | null {
  let best: { name: string; len: number } | null = null;
  for (const d of domains) {
    for (const p of d.prefixes) {
      if ((relPath === p || relPath.startsWith(p + '/')) && (!best || p.length > best.len)) best = { name: d.name, len: p.length };
    }
  }
  return best?.name ?? null;
}

/** Whether the mock answers this path (relative to the API base path) under the config's per-domain switch. */
export function isMocked(config: Pick<MockBackendConfig, 'domains' | 'mocked' | 'aliases'>, relPath: string): boolean {
  if (!config.domains) return true;
  const domain = mockDomainOf(config.domains, relPath);
  if (!domain) return false;
  if (!config.mocked) return true;
  return config.mocked.some((m) => m === domain || (config.aliases?.[m] ?? []).includes(domain));
}

export function dispatch(
  handlers: readonly MockHandler[],
  req: HttpRequest<unknown>,
  path: string,
  query: URLSearchParams,
  ctx: MockContext,
): MockResponse | Promise<MockResponse> {
  const method = req.method.toUpperCase() as HttpMethod;
  const router = routerFor(handlers);
  const match = router.match(method, path);
  if (!match) {
    const allowed = router.allowedMethods(path);
    return allowed.length
      ? problem(405, 'Method not allowed', `${method} is not supported here. Allowed: ${allowed.join(', ')}.`)
      : problem(404, 'Not found', `No mock handler for ${method} ${path}. The domain contract may still be TODO.`);
  }
  const mockReq: MockRequest = {
    method,
    path,
    params: match.params,
    query,
    body: req.body ?? null,
    headers: req.headers,
  };
  try {
    const result = match.handler.handle(mockReq, ctx);
    if (result instanceof Promise) {
      return result.then(
        (r: unknown) => (r instanceof MockResponse ? r : new MockResponse(200, r)),
        (err: unknown) => {
          if (err instanceof MockConflictError) return conflict();
          console.error('[mock backend] handler failed', method, path, err);
          return problem(500, 'Internal server error', 'The mock handler threw an exception. See the console.');
        },
      );
    }
    return result instanceof MockResponse ? result : new MockResponse(200, result);
  } catch (err) {
    if (err instanceof MockConflictError) return conflict();
    console.error('[mock backend] handler failed', method, path, err);
    return problem(500, 'Internal server error', 'The mock handler threw an exception. See the console.');
  }
}

function respond(res: MockResponse, req: HttpRequest<unknown>, latency: number): Observable<HttpEvent<unknown>> {
  const headers = new HttpHeaders({ 'Content-Type': 'application/json', ...res.headers });
  const body = res.body === null || res.body === undefined ? null : structuredClone(res.body);
  return timer(latency).pipe(
    mergeMap(() =>
      res.ok
        ? of(new HttpResponse({ status: res.status, body, headers, url: req.urlWithParams }))
        : throwError(
            () =>
              new HttpErrorResponse({
                status: res.status,
                statusText: statusText(res.status),
                error: body,
                headers,
                url: req.urlWithParams,
              }),
          ),
    ),
  );
}

function forcedError(url: URL, path: string): MockResponse | null {
  let code = url.searchParams.get(FORCE_PARAM);
  let scope: string | null = null;
  if (!code && typeof window !== 'undefined') {
    const page = new URLSearchParams(window.location.search);
    code = page.get(FORCE_PARAM);
    scope = page.get(FORCE_SCOPE_PARAM);
    if (code && path.endsWith('/session')) return null;
  }
  if (!code) return null;
  if (scope && !path.includes(scope)) return null;
  const status = Number.parseInt(code, 10);
  if (!FORCIBLE.has(status)) return null;
  switch (status) {
    case 412:
      return conflict();
    case 422:
      return problem(422, 'Validation failed', 'Forced by __mock_error=422.', [
        { field: 'forced', code: 'VAL-00', message: 'This error was forced for testing.' }, // i18n-ok: server-composed text (the mock stands in for the API, which returns it as data)
      ]);
    default:
      return problem(status, statusText(status), `Forced by __mock_error=${status}.`);
  }
}

function parseUrl(raw: string): URL {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
  return new URL(raw, origin);
}

const LATENCY_PARAM = '__mock_latency';
const LATENCY_KEY = 'wc.mockLatency';

/** The session's slow-mode range, set from the page URL (see the interceptor's doc comment). */
export function latencyOverride(): [number, number] | null {
  if (typeof window === 'undefined') return null;
  try {
    const asked = new URLSearchParams(window.location.search).get(LATENCY_PARAM);
    if (asked === 'off') {
      sessionStorage.removeItem(LATENCY_KEY);
      return null;
    }
    if (asked) sessionStorage.setItem(LATENCY_KEY, asked);
    const kept = sessionStorage.getItem(LATENCY_KEY);
    if (!kept) return null;
    const [min, max] = kept.split(',').map((n) => Number.parseInt(n, 10));
    if (!Number.isFinite(min) || min < 0) return null;
    return [min, Number.isFinite(max) && max >= min ? max : min];
  } catch {
    return null;
  }
}

function pickLatency([min, max]: readonly [number, number]): number {
  return max <= min ? min : Math.round(min + Math.random() * (max - min));
}

function statusText(status: number): string {
  const map: Record<number, string> = {
    200: 'OK',
    201: 'Created',
    204: 'No Content',
    400: 'Bad Request',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    405: 'Method Not Allowed',
    409: 'Conflict',
    412: 'Precondition Failed',
    422: 'Unprocessable Content',
    500: 'Internal Server Error',
    503: 'Service Unavailable',
  };
  return map[status] ?? 'Error';
}
