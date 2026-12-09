import { computed, inject } from '@angular/core';
import { ApiError, WcEntitlementService, WcSessionService, personasFromCapabilities } from '@wc/core';
import type { BankCode } from '@wc/api/lib/domains/room/room.models';
import { DR_AREAS, DsPersonaTask, areaOf, screenById, screenRoute, taskOn, tasksIn } from '../../core/consoles';

/** The room's built pages. */
export const ROOM = {
  home: 'DR-ROOM-01',
  journeys: 'DR-ROOM-02',
  capabilities: 'DR-ROOM-03',
  fit: 'DR-ROOM-04',
  features: 'DR-ROOM-05',
  brand: 'DR-ROOM-06',
  infrastructure: 'DR-ROOM-07',
  documents: 'DR-ROOM-08',
  questions: 'DR-ROOM-09',
  plan: 'DR-ROOM-10',
  proposal: 'DR-ROOM-11',
  sandboxSetup: 'DR-ROOM-12',
  sandboxTry: 'DR-ROOM-13',
} as const;

/**
 * What every room page needs: the guest's room, their role and what they may do on each page. Who sees what is the
 * screen policy (via `consoles.ts`); the page never checks a role by name, it asks for its mode.
 */
export function roomContext() {
  const session = inject(WcSessionService);
  const entitlement = inject(WcEntitlementService);
  const personas = computed(() => personasFromCapabilities(entitlement.granted()));
  const roomId = computed(() => session.user()?.officeId ?? '');
  const modeOn = (screenId: string) => {
    const s = screenById(screenId);
    return s ? taskOn(s, personas())?.mode ?? null : null;
  };
  return {
    roomId,
    personas,
    firstName: computed(() => session.user()?.firstName ?? ''),
    modeOn,
    canOpen: (screenId: string) => modeOn(screenId) !== null,
    works: (screenId: string) => modeOn(screenId) === 'work',
    route: (screenId: string) => (screenId === ROOM.home ? '/home' : screenRoute(screenId)),
    /** The other pages in this page's section that this guest can open, for the section's own tabs. */
    siblings: (screenId: string): DsPersonaTask[] => {
      const area = areaOf(screenId);
      return area ? tasksIn(area, personas()).filter((t) => t.screenId !== ROOM.home) : [];
    },
    /** Every page this guest can open, work first, the room home left out. */
    pages: computed(() =>
      DR_AREAS.flatMap((a) => tasksIn(a, personas()))
        .filter((t) => t.screenId !== ROOM.home)
        .sort((a, b) => Number(a.mode !== 'work') - Number(b.mode !== 'work')),
    ),
  };
}

export function problemText(e: unknown, fallback: string): string {
  if (e instanceof ApiError) return e.detail || e.fieldErrors[0]?.message || fallback;
  return fallback;
}

export function problemCode(e: unknown): string {
  return e instanceof ApiError ? e.fieldErrors[0]?.code ?? '' : '';
}

/**
 * The step of the room's ordinal fit ramp for each of the bank's codes (`--dr-fit-1` darkest .. `--dr-fit-4`): codes
 * that score are ranked by score, highest first (the bank's order breaks a tie); a code that scores nothing is neutral.
 */
export function fitSteps(scale: readonly BankCode[]): Record<string, string> {
  const scoring = scale.filter((c) => c.score > 0).sort((a, b) => b.score - a.score || scale.indexOf(a) - scale.indexOf(b));
  const out: Record<string, string> = {};
  for (const c of scale) {
    const i = scoring.indexOf(c);
    out[c.code] = i < 0 ? 'var(--dr-fit-none)' : `var(--dr-fit-${Math.min(i + 1, 4)})`;
  }
  return out;
}

/** True when a date (ISO yyyy-mm-dd) is before the room's business date. */
export function isOverdue(due: string, today: string): boolean {
  return due < today;
}
