import { TranslocoService } from '@jsverse/transloco';
import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injector, inject } from '@angular/core';
import { WC_MARKET } from '../market/market';
import { catchError, throwError } from 'rxjs';
import { ApiError } from './api-error';
import { WcApiEvents } from './api-events';
import { authInterceptor } from './auth';

export const CORRELATION_ID_HEADER = 'X-Correlation-Id';

/** RFC 4122 v4 UUID; `crypto.randomUUID` where available, otherwise a compliant fallback. */
export function newCorrelationId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') {
    return c.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') {
    c.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** A UUID per request, unless the caller set one (Engineering Guide §5 "Headers"). */
export const correlationIdInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.headers.has(CORRELATION_ID_HEADER)) {
    return next(req);
  }
  return next(req.clone({ setHeaders: { [CORRELATION_ID_HEADER]: newCorrelationId() } }));
};

/** The market's locale on every request (D-003): en-GB by default (01 §8), en-IN in the PMS apps. */
export const acceptLanguageInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.headers.has('Accept-Language')) return next(req);
  return next(req.clone({ setHeaders: { 'Accept-Language': inject(WC_MARKET).locale } }));
};

/**
 * Maps every `HttpErrorResponse` to a typed `ApiError` (problem+json → title, detail, field errors),
 * raises the conflict event on 412 and the session-expired event on 401.
 */
export const problemInterceptor: HttpInterceptorFn = (req, next) => {
  const events = inject(WcApiEvents);
  // Resolved lazily inside the error path: the text loader itself makes HTTP calls through this interceptor,
  // so injecting TranslocoService here eagerly is a circular dependency (NG0200).
  const injector = inject(Injector);
  const correlationId = req.headers.get(CORRELATION_ID_HEADER);
  return next(req).pipe(
    catchError((err: unknown) => {
      if (!(err instanceof HttpErrorResponse)) {
        return throwError(() => err);
      }
      const text = err.status === 0 ? textService(injector) : null;
      const apiError = text ? ApiError.fromHttp(err, correlationId, (k) => text.translate(k)) : ApiError.fromHttp(err, correlationId);
      if (apiError.kind === 'conflict') {
        // 412 (stale If-Match) and 409 (state conflict). Forms that catch the error show their own banner; one
        // nobody catches reaches WcErrorHandler, which raises `unhandledConflict$` for the shell (no double report).
        events.emitConflict({ url: req.urlWithParams, method: req.method, status: apiError.status, correlationId, at: new Date() });
      } else if (apiError.status === 401) {
        events.emitSessionExpired();
      }
      return throwError(() => apiError);
    }),
  );
};

/** The core interceptors, in order. The mock backend (@wc/api) goes after these. */
export const WC_CORE_INTERCEPTORS: HttpInterceptorFn[] = [
  correlationIdInterceptor,
  acceptLanguageInterceptor,
  authInterceptor,
  problemInterceptor,
];

/**
 * The text service, if the app has configured it. TranslocoService is provided in root, so asking for it
 * where text is not configured (some unit tests) throws while constructing it; that must never replace the
 * real error being mapped, so it falls back to the built-in wording.
 */
function textService(injector: Injector): TranslocoService | null {
  try {
    return injector.get(TranslocoService, null);
  } catch {
    return null;
  }
}
