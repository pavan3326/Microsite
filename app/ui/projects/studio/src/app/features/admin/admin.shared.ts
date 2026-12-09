import { ApiError } from '@wc/core';
import type { Grant, GrantRequest, RequestStatus, ReviewItem, Scope } from '@wc/api/lib/domains/admin/admin.models';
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

/** "Everything", a business unit, a product line, "Wealth, India", or a deal's name. */
export function scopeName(s: Scope | null | undefined): string {
  return s?.name ?? '';
}

/**
 * Request status as a chip (dataviz: status tones are reserved for state and always carry a label). Waiting is the
 * only one that asks for action; approved is good; rejected and withdrawn are closed, so neutral rather than an error.
 */
export function requestTone(s: RequestStatus): WcTone {
  switch (s) {
    case 'PENDING':
      return 'pending';
    case 'APPROVED':
      return 'success';
    default:
      return 'neutral';
  }
}

/** A person's status: active is ordinary (no chip shown), disabled waits, left is locked. */
export function personTone(s: string | undefined): WcTone {
  return s === 'LEFT' ? 'locked' : s === 'DISABLED' ? 'warning' : 'success';
}

/** Review line: kept is good, removed is a change (warning), undecided waits, an ended role is closed. */
export function itemTone(i: Pick<ReviewItem, 'decision' | 'ended'>): WcTone {
  if (i.ended) return 'locked';
  if (i.decision === 'KEEP') return 'success';
  if (i.decision === 'REMOVE') return 'warning';
  return 'pending';
}

/** Active roles first, then ended; by role name inside each. */
export function orderGrants(gs: readonly Grant[]): Grant[] {
  return [...gs].sort((a, b) => Number(b.active) - Number(a.active) || a.roleName.localeCompare(b.roleName) || a.id - b.id);
}

/** Waiting requests first, newest first inside each status. */
export function orderRequests(rs: readonly GrantRequest[]): GrantRequest[] {
  return [...rs].sort((a, b) => Number(b.status === 'PENDING') - Number(a.status === 'PENDING') || b.id - a.id);
}

/** "2027-Q1" as "Jan to Mar 2027". */
export function quarterName(period: string): string {
  const y = period.slice(0, 4);
  const q = Number(period.slice(6));
  const m = ['Jan to Mar', 'Apr to Jun', 'Jul to Sep', 'Oct to Dec'][q - 1] ?? period;
  return `${m} ${y}`;
}
