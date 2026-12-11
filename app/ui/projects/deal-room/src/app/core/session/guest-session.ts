import { DEMO_PEOPLE, DEMO_ROOM } from '../auth/demo-directory';
import { capabilitiesOf } from '../mock/session.seed';
import type { AppSession } from './app-session';

/**
 * The Room API's guest session (`GET /api/ds/v1/guest-session`, `GuestSession` in deal-room.yaml): the guest, their one
 * role and room, the business date and the room pages their role reaches. The stand-in answers the same shape.
 */
export interface GuestSession {
  readonly user: { readonly id: string; readonly name: string; readonly email?: string };
  /** The buying-team role: PBE, PSP, PIT or PPR. */
  readonly role: string;
  /** Written for the guest, e.g. "Business evaluator". */
  readonly roleTitle: string;
  readonly room: {
    readonly id: string;
    readonly title: string;
    readonly bank: string;
    readonly brand?: { readonly primaryColor: string; readonly accentColor: string; readonly monogram: string };
  };
  readonly businessDate: string;
  readonly screens?: readonly { readonly screenId: string; readonly mode: string }[];
}

/**
 * Adapts the guest session to the house session the shell, guards and policy read; nothing is renamed on the server.
 * A guest who is also a demo person (same name and role) takes the demo directory's id, so preferences and the
 * "signed in as" line match the stand-in; anyone else keeps the seat's id (`guest:<n>`). The room stands where the
 * studio shows an office.
 */
export function fromGuestSession(s: GuestSession): AppSession {
  const known = DEMO_PEOPLE.find((p) => p.name === s.user.name && p.persona === s.role);
  const parts = s.user.name.trim().split(/\s+/);
  const initials = `${parts[0]?.[0] ?? ''}${parts.length > 1 ? parts[parts.length - 1][0] : ''}`.toUpperCase();
  const jobTitle = known?.jobTitle ?? s.roleTitle;
  return {
    user: {
      id: known?.userId ?? s.user.id,
      name: s.user.name,
      firstName: parts[0] ?? s.user.name,
      initials,
      jobTitle,
      officeId: s.room.id,
      officeName: s.room.id === DEMO_ROOM.id ? DEMO_ROOM.name : `${s.room.bank}, ${s.room.title}`,
      reportsTo: null,
    },
    roles: [jobTitle],
    activeRole: jobTitle,
    capabilities: capabilitiesOf(s.role),
    businessDate: s.businessDate,
    valuationAsAt: s.businessDate,
    clock: null,
  };
}
