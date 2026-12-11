import { inject } from '@angular/core';
import { CanMatchFn, Router } from '@angular/router';
import { WcAuthProvider, WcEnvironment, WcSessionService, provideWcAuth } from '@wc/core';
import { ArxAuthProvider } from './arx-auth.provider';
import { DemoAuthProvider } from './demo-auth.provider';

/**
 * Wave 8 (26 Oct 2026): the identity binding (carried over from the house UI; here Deal Studio). At integration replace `ArxAuthProvider` here with the
 * ARX provider (it extends `WcAuthProvider` from @wc/core) and remove the `/login` route; screens, guards and the
 * session bootstrap stay as they are.
 * Wave 11 (28 Oct 2026): bound per environment. The demo provider (persona sign-in, `?demoUser=`, an unsigned demo token)
 * only where the in-browser mock answers (development); with the mock off (production, integration) the `ArxAuthProvider`
 * stub, which fails sign-in with a clear "not wired" error and never sends a token to the real gateway.
 */
// The demo provider also serves the live build: with `liveService` it signs guests in through the Room API's
// guest session (`/guest-session`), which covers every room, so no separate invite provider is needed.
export const provideAppAuth = (environment: Pick<WcEnvironment, 'useMockApi'>) => provideWcAuth(environment.useMockApi ? DemoAuthProvider : ArxAuthProvider);

/**
 * The shell's guard: no session, no workspace. With an in-app sign-in page the person is sent there, the requested
 * address (path and query) kept as `?returnUrl=`; with an external identity provider `signIn` redirects to it.
 * A `canMatch` on the shell route, so it runs before any area's capability guard could turn the address into
 * `/no-access` (without a session no capability is granted).
 */
export const requireSignIn: CanMatchFn = () => {
  if (inject(WcSessionService).loaded()) return true;
  const auth = inject(WcAuthProvider);
  const router = inject(Router);
  const nav = router.currentNavigation();
  const target = nav ? router.serializeUrl(nav.extractedUrl) : '/';
  const returnUrl = target && target !== '/' ? target : undefined;
  if (auth.loginRoute) return router.createUrlTree([auth.loginRoute], { queryParams: { returnUrl } });
  void auth.signIn({ returnUrl });
  return false;
};
