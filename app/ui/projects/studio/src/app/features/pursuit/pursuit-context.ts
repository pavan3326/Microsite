import { inject } from '@angular/core';
import { WcEntitlementService, personasFromCapabilities } from '@wc/core';
import { screenById, screenRoute, taskOn } from '../../core/consoles';

export const PURSUIT = {
  intake: 'DS-STU-01',
  review: 'DS-STU-02',
  versions: 'DS-STU-03',
  guests: 'DS-SEL-01',
  opportunity: 'DS-SEL-04',
  bidDecision: 'DS-SEL-05',
  closeDeal: 'DS-SEL-06',
} as const;

export function pursuitContext() {
  const ent = inject(WcEntitlementService);
  const personas = () => personasFromCapabilities(ent.granted());
  return {
    modeOn(screenId: string) {
      const s = screenById(screenId);
      return s ? (taskOn(s, personas())?.mode ?? null) : null;
    },
    routeOf(screenId: string): string {
      const s = screenById(screenId);
      return s ? screenRoute(s) : '/home';
    },
    hasRole(code: string): boolean {
      return personas().includes(code);
    },
  };
}

export function problemText(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const e = err as { error?: { detail?: string; message?: string }; detail?: string; message?: string };
    const msg = e.error?.detail ?? e.detail ?? e.error?.message ?? e.message;
    if (typeof msg === 'string' && msg.trim()) return msg.trim();
  }
  return fallback;
}
