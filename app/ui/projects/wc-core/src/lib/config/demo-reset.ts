import { InjectionToken } from '@angular/core';

/**
 * Restores the demo data (the shell's "Reset demo data"). Provided only by the mock backend
 * (`provideMockBackend()` in `@wc/api/lib/mock/mock-backend`, registered when `useMockApi` is on), so no
 * shell or feature code imports the mock store. `null` = no demo data: the menu item is not offered.
 */
export type WcDemoDataReset = () => void;

export const WC_DEMO_DATA_RESET = new InjectionToken<WcDemoDataReset | null>('WC_DEMO_DATA_RESET', {
  providedIn: 'root',
  factory: () => null,
});
