import { EnvironmentProviders, Injectable, Signal, Type, makeEnvironmentProviders, signal } from '@angular/core';
import { WC_AUTH_TOKEN_PROVIDER } from '../http/auth';

/**
 * Wave 8 (26 Oct 2026) — THE IDENTITY SEAM. Every screen that needs to know "who is signed in" or to sign someone in or
 * out goes through `WcAuthProvider`; nothing else in an application talks to an identity system. Two implementations:
 *
 *  - an application's **demo provider** (PMS Workspace: `DemoAuthProvider`, a persona picker and a shared demo
 *    password, kept in sessionStorage for the browser tab) — until the application is integrated with ARX;
 *  - at integration, an **ARX / OIDC provider** written against this same class: `restore()` completes the redirect
 *    callback or silent renew, `signIn()` redirects to ARX, `accessToken()` returns the access token (the HTTP
 *    interceptor sends it as `Authorization: Bearer`), `signOut()` ends the ARX session. Swap the binding in
 *    `app.config.ts` (`provideWcAuth(ArxAuthProvider)`); no screen changes.
 *
 * The session contract (`GET /session`: name, roles, capabilities, business date) stays the server's answer to "what
 * may this person do"; the provider only answers "who is this, and are they signed in".
 */
export interface WcAuthIdentity {
  /** The user id the server knows the person by. Null = the gateway decides (no identity held in the browser). */
  readonly userId: string | null;
  /** The role the person is acting in, when they hold more than one; null = the server's default. */
  readonly activeRole: string | null;
}

/** A sign-in request. A redirecting provider (ARX) needs only `returnUrl`; the demo provider also takes credentials. */
export interface WcSignInRequest {
  readonly username?: string;
  readonly password?: string;
  /** Where to go after sign-in (an in-app URL starting with "/"). */
  readonly returnUrl?: string;
}

export type WcSignInResult = { readonly ok: true; readonly identity: WcAuthIdentity } | { readonly ok: false; readonly reason: 'invalid-credentials' | 'unavailable' };

// Without a binding (tests that sign in through the mock store, the Distributor Portal scaffold) the gateway default
// below applies, so nothing changes for them.
@Injectable({ providedIn: 'root', useFactory: () => new WcGatewayAuthProvider() })
export abstract class WcAuthProvider {
  /** The signed-in identity, or null when nobody is signed in. */
  abstract readonly identity: Signal<WcAuthIdentity | null>;
  /**
   * The application's own sign-in page (the demo picker: "/login"), or null when sign-in happens at an external
   * identity provider — the guard then calls `signIn({ returnUrl })`, which redirects.
   */
  abstract readonly loginRoute: string | null;
  /** At start-up: re-establish the identity (stored session, redirect callback, `?demoUser=`). Null = not signed in. */
  abstract restore(): Promise<WcAuthIdentity | null>;
  abstract signIn(request: WcSignInRequest): Promise<WcSignInResult>;
  abstract signOut(): Promise<void>;
  /** Act in another of the person's roles (00.1 role mapping; N3 "switch role for people holding more than one"). */
  abstract selectRole(role: string): Promise<void>;
  /** The bearer token for API calls; null sends no Authorization header. */
  abstract accessToken(): string | null | Promise<string | null>;
}

/**
 * The library default: the gateway holds the session (a cookie), the browser holds no identity. `restore()` always
 * lets the application ask `GET /session`; a 401 from it is the "session ended" banner. This is how the PMS apps behaved
 * before wave 8, and what tests that sign in through the mock store (`setDeskUser`) still use.
 */
@Injectable()
export class WcGatewayAuthProvider extends WcAuthProvider {
  private readonly state = signal<WcAuthIdentity | null>({ userId: null, activeRole: null });
  readonly identity = this.state.asReadonly();
  readonly loginRoute = null;
  restore(): Promise<WcAuthIdentity | null> {
    return Promise.resolve(this.state());
  }
  signIn(): Promise<WcSignInResult> {
    return Promise.resolve({ ok: false, reason: 'unavailable' });
  }
  signOut(): Promise<void> {
    this.state.set(null);
    return Promise.resolve();
  }
  selectRole(role: string): Promise<void> {
    this.state.update((s) => ({ userId: s?.userId ?? null, activeRole: role }));
    return Promise.resolve();
  }
  accessToken(): string | null {
    return null;
  }
}

/** Binds the application's identity provider and feeds its token to the HTTP interceptor. */
export function provideWcAuth(provider: Type<WcAuthProvider>): EnvironmentProviders {
  return makeEnvironmentProviders([
    provider,
    { provide: WcAuthProvider, useExisting: provider },
    { provide: WC_AUTH_TOKEN_PROVIDER, useFactory: (auth: WcAuthProvider) => () => auth.accessToken(), deps: [WcAuthProvider] },
  ]);
}
