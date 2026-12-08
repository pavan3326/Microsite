import { HttpHeaders, HttpParams } from '@angular/common/http';
import { inject } from '@angular/core';
import { WC_ENVIRONMENT, WC_MARKET } from '@wc/core';

/**
 * Builds contract URLs. Every API service resolves paths through this, so switching
 * `environment.useMockApi` off points the same services at the gateway with no feature change.
 *
 *   private readonly url = injectApiUrl('queues');   url('summary') → https://gw…/api/pms/v1/queues/summary
 *
 * The base path is the market's (D-003): `/api/uk/v1` by default, `/api/pms/v1` in the PMS apps.
 */
export function injectApiUrl(domainBase: string): (path?: string) => string {
  const env = inject(WC_ENVIRONMENT);
  const root = `${env.apiBaseUrl.replace(/\/$/, '')}${inject(WC_MARKET).apiBasePath}/${domainBase}`;
  return (path = '') => (path ? `${root}/${path.replace(/^\//, '')}` : root);
}

/** List query parameters as passed to an API service (`toApiParams()` from @wc/core produces these). */
export type ListParams = Readonly<Record<string, string | number | boolean | readonly string[] | null | undefined>>;

/** List params → HttpParams, dropping empty values. */
export function toHttpParams(params: ListParams): HttpParams {
  let out = new HttpParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined || value === '') continue;
    if (Array.isArray(value)) {
      if (value.length) out = out.set(key, value.join(','));
    } else {
      out = out.set(key, String(value));
    }
  }
  return out;
}

/** `If-Match` for optimistic concurrency (Engineering Guide §5 "Concurrency"). */
export function ifMatch(version: number | undefined): HttpHeaders {
  return version === undefined ? new HttpHeaders() : new HttpHeaders({ 'If-Match': `"${version}"` });
}

/**
 * Wave 8b (26 Oct 2026, handover finding 03 section 12 item 5): idempotent creation. Every POST that creates something
 * and has no resource version to send as `If-Match` (`createOrders`, `createProposal`, `buildCorrective`,
 * `createDeskExport`, `exportPerformance`) carries an `Idempotency-Key` (`_common.yaml` IdempotencyKey). The server keeps
 * the first answer for a key and returns it again for a repeat, so a retried request never creates a second set of
 * orders. The key belongs to the person's action, not to the HTTP call: generate it when they act, reuse it when the same
 * request is sent again (a retry after a timeout or a failed connection), and start a new one once it succeeded or the
 * request changed. `IdempotentAction` does exactly that; the client methods fall back to a fresh key per call.
 */
export function newIdempotencyKey(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  // Fallback for older engines: an RFC 4122 v4 shape from Math.random (unique enough for a retry window, not a secret).
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** `Idempotency-Key: <key>`, merged into any headers already built (for example `If-Match`). */
export function idempotencyKey(key: string, headers: HttpHeaders = new HttpHeaders()): HttpHeaders {
  return headers.set('Idempotency-Key', key);
}

/**
 * One key per user action: `key(request)` returns the same key while the same request is sent again, and a new key when
 * the request differs from the last one; call `done()` once it succeeded so the next action starts fresh.
 */
export class IdempotentAction {
  private last: { fingerprint: string; key: string } | null = null;

  key(request: unknown): string {
    const fingerprint = JSON.stringify(request ?? null);
    if (this.last?.fingerprint !== fingerprint) this.last = { fingerprint, key: newIdempotencyKey() };
    return this.last.key;
  }

  done(): void {
    this.last = null;
  }
}
