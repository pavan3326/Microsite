import { DEMO_PEOPLE, DEMO_ROOM } from '../auth/demo-directory';
import type { DrCapability } from '../capabilities';
import { areaCapabilitiesFor } from '../consoles';
import { AppSession } from '../session/app-session';

/**
 * The server side of the demo guests (scaffold, 8 Dec 2026). A guest's grant is one role in one room: the role brings
 * `persona.<code>`, `scope.room` and the sections where they work. The room is shown where the studio shows a scope.
 */
export interface DrGuest {
  readonly id: string;
  readonly demoKey: string;
  readonly name: string;
  readonly firstName: string;
  readonly initials: string;
  readonly jobTitle: string;
  readonly persona: string;
  readonly roomId: string;
}

export const DR_GUESTS: readonly DrGuest[] = DEMO_PEOPLE.map((p) => ({
  id: p.userId,
  demoKey: p.key,
  name: p.name,
  firstName: p.name.split(' ')[0],
  initials: p.name.split(' ').map((w) => w[0]).join('').slice(0, 2),
  jobTitle: p.jobTitle,
  persona: p.persona,
  roomId: DEMO_ROOM.id,
}));

export const DEFAULT_DR_GUEST = 'DR-G-PBE';

/** The demo room's business date (the sample bid's: Mon 11 Jan 2027). */
const BUSINESS_DATE = '2027-01-11';

export function drGuest(userId: string): DrGuest {
  return DR_GUESTS.find((g) => g.id === userId) ?? DR_GUESTS.find((g) => g.id === DEFAULT_DR_GUEST)!;
}

export function capabilitiesOf(persona: string): DrCapability[] {
  return [`persona.${persona}` as DrCapability, 'scope.room', ...areaCapabilitiesFor(persona)];
}

/** A guest holds one role in one room, so there is no role to choose between. */
export function demoSession(userId: string = DEFAULT_DR_GUEST): AppSession {
  const g = drGuest(userId);
  return {
    user: { id: g.id, name: g.name, firstName: g.firstName, initials: g.initials, jobTitle: g.jobTitle, officeId: g.roomId, officeName: DEMO_ROOM.name, reportsTo: null },
    roles: [g.jobTitle],
    activeRole: g.jobTitle,
    capabilities: capabilitiesOf(g.persona),
    businessDate: BUSINESS_DATE,
    valuationAsAt: BUSINESS_DATE,
    clock: null,
  };
}

export const DEMO_USER_KEYS: Readonly<Record<string, string>> = Object.fromEntries(DR_GUESTS.map((g) => [g.demoKey, g.id]));
