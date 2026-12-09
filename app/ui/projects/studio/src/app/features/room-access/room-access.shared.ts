import { ApiError } from '@wc/core';
import type { RoomGuest } from '@wc/api/lib/domains/room/room.models';
import type { WcTone } from '@wc/ui/lib/core/types';

/** The service's sentence for a refusal, else the fallback. */
export function problemText(e: unknown, fallback: string): string {
  if (e instanceof ApiError) return e.detail || e.fieldErrors[0]?.message || e.title || fallback;
  return fallback;
}

/** True when someone changed the record first (412): the page reloads and says so. */
export function isStale(e: unknown): boolean {
  return e instanceof ApiError && e.status === 412;
}

/**
 * Link status as a chip (dataviz: status tones are reserved for state and always carry a label and icon). Active is
 * good; invited waits on the guest; an ended link is routine (the seller extends it), so neutral, not an error; a
 * removed seat is locked. "Ending soon" is a separate warning chip.
 */
export function guestTone(g: Pick<RoomGuest, 'status'>): WcTone {
  switch (g.status) {
    case 'active':
      return 'success';
    case 'invited':
      return 'pending';
    case 'removed':
      return 'locked';
    default:
      return 'neutral';
  }
}

/** Needs a look first: ending soon, then ended, then the rest; removed last. Then by name. Exported for the tests. */
export function orderGuests(rows: readonly RoomGuest[]): RoomGuest[] {
  const rank = (g: RoomGuest) => (g.status === 'removed' ? 4 : g.endingSoon ? 0 : g.status === 'expired' ? 1 : g.status === 'invited' ? 2 : 3);
  return [...rows].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/** yyyy-mm-dd plus whole days. */
export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const LINK_DAY_CHOICES = [7, 14, 30] as const;
