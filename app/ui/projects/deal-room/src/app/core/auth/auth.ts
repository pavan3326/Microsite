import { inject } from '@angular/core';
import { CanMatchFn, Router } from '@angular/router';
import { WcAuthProvider, WcEnvironment, WcSessionService, provideWcAuth } from '@wc/core';
import { DemoAuthProvider } from './demo-auth.provider';
import { GuestAuthProvider } from './guest-auth.provider';

/**
 * Wave 1 (UXR-005): Deal Room microsites use a dedicated `GuestAuthProvider` in all non-mock builds
 * (live, integration, production) so personal invite links (`/invite?token=...`) work cleanly without
 * depending on staff ARX SSO or demo personas. Development mock mode continues to use `DemoAuthProvider`.
 */
export const provideAppAuth = (environment: Pick<WcEnvironment, 'useMockApi'>) =>
  provideWcAuth(environment.useMockApi ? DemoAuthProvider : GuestAuthProvider);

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
