import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Router } from '@angular/router';
import { WcCapabilityCode } from './capabilities';
import { WcEntitlementService } from './entitlement.service';

/** Path of the single-wording "not available" page (PP-GLB-12). */
export const WC_NO_ACCESS_PATH = '/no-access';

/**
 * Route guard: the route opens only when the active role holds every capability; otherwise the user
 * lands on `/no-access`, which never reveals whether the record exists (04 NV-08).
 *
 *   { path: 'supervision', canActivate: [requireCapability('adviceWork.supervision')], … }
 */
export function requireCapability(...capabilities: WcCapabilityCode[]): CanActivateFn {
  return (_route, state) => {
    const entitlement = inject(WcEntitlementService);
    const router = inject(Router);
    if (entitlement.canAll(capabilities)) {
      return true;
    }
    return router.createUrlTree([WC_NO_ACCESS_PATH], { queryParams: { from: state.url } });
  };
}

/** `canMatch` form, for lazy areas: the chunk is not even loaded when the role cannot use it. */
export function matchCapability(...capabilities: WcCapabilityCode[]): CanMatchFn {
  return (_route, segments) => {
    const entitlement = inject(WcEntitlementService);
    const router = inject(Router);
    if (entitlement.canAll(capabilities)) {
      return true;
    }
    const from = '/' + segments.map((s) => s.path).join('/');
    return router.createUrlTree([WC_NO_ACCESS_PATH], { queryParams: { from } });
  };
}
