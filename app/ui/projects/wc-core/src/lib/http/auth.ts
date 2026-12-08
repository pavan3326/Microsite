import { HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { InjectionToken, inject } from '@angular/core';
import { from, mergeMap } from 'rxjs';
import { WC_MARKET } from '../market/market';

/**
 * Supplies the access token for API calls (Engineering Guide §5 "Headers": `Authorization: Bearer`).
 * The application provides it from its identity library (OIDC / MSAL / gateway session) when it talks to a
 * real gateway. The default returns `null`, which is what the in-browser mock needs: no header is sent.
 */
export type WcAuthTokenProvider = () => string | null | Promise<string | null>;

export const WC_AUTH_TOKEN_PROVIDER = new InjectionToken<WcAuthTokenProvider>('WC_AUTH_TOKEN_PROVIDER', {
  providedIn: 'root',
  factory: () => () => null,
});

/**
 * Adds `Authorization: Bearer <token>` to calls under the market's API base path only (`/api/uk/v1/` by
 * default, `/api/pms/v1/` in the PMS apps; never to text bundles, fonts or third parties), unless the caller
 * set the header. No token, no header. The token is never logged.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.headers.has('Authorization') || !req.url.includes(inject(WC_MARKET).apiBasePath + '/')) return next(req);
  const token = inject(WC_AUTH_TOKEN_PROVIDER)();
  if (token === null || typeof token === 'string') return next(withToken(req, token));
  return from(token).pipe(mergeMap((t) => next(withToken(req, t))));
};

function withToken(req: HttpRequest<unknown>, token: string | null): HttpRequest<unknown> {
  return token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
}
