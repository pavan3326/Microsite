import { inject } from '@angular/core';
import { WcEntitlementService, personasFromCapabilities } from '@wc/core';
import { screenById, screenRoute, taskOn } from '../../core/consoles';

export const COMMERCIAL = {
  proposal: 'DS-DSK-02',
  discount: 'DS-DSK-03',
  redlines: 'DS-DSK-04',
  request: 'DS-SEL-07',
  operations: 'DS-SBX-02',
  lifetime: 'DS-SBX-03',
} as const;
export function commercialContext() {
  const ent = inject(WcEntitlementService);
  const personas = () => personasFromCapabilities(ent.granted());
  return {
    hasRole(code: string): boolean { return personas().includes(code); },
    modeOn(screenId: string): string | null {
      const screen = screenById(screenId);
      return screen ? taskOn(screen, personas())?.mode ?? null : null;
    },
    routeOf(screenId: string): string {
      const screen = screenById(screenId);
      return screen ? screenRoute(screen) : '/home';
    },
  };
}
export function commercialProblemText(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const e = err as { error?: { detail?: string; message?: string }; detail?: string; message?: string };
    const value = e.error?.detail ?? e.detail ?? e.error?.message ?? e.message;
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return fallback;
}
