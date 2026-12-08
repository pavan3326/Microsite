import { computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { ApiError, WcEntitlementService, personasFromCapabilities } from '@wc/core';
import { BID_DEMO } from '@wc/api/lib/domains/bid/bid.seed';
import type { FieldAccessMap, MeetingPerson } from '@wc/api/lib/domains/meeting/meeting.models';
import { MEETING_SEED } from '@wc/api/lib/domains/meeting/meeting.seed.generated';
import { screenById, screenRoute, taskOn } from '../../core/consoles';
import { DS_FIELD_POLICIES } from '../../policy/field-policies.generated';

/**
 * Slice 1a (8 Dec 2026): what the four meeting screens share.
 *
 * - The deal: `?deal=` on the address, else the demo bid (the only deal the Studio serves today).
 * - The deal team and the meeting lists: the service sends neither, so both come from the demo seed generated from
 *   the service's own seed generator (tools/gen-meeting-seed.py). Listed as an open item in SCAFFOLD_NOTES.
 * - Field labels come from the generated field policy, so the screens use the scope pack's words.
 * - Whether a field shows, and whether it can be changed, comes from the record's `access` map (the server's
 *   per-record answer). Components never test a persona: screen access goes through the generated screen policy.
 */
export const MTG = { list: 'DS-MTG-01', minutes: 'DS-MTG-02', actions: 'DS-MTG-03', decisions: 'DS-MTG-04' } as const;

export const DEFAULT_DEAL = BID_DEMO.bid.ref;

/** The deals the Studio serves, by reference (title and account for the page header). */
export function dealOf(ref: string): { ref: string; title: string; account: string } | null {
  return ref === BID_DEMO.bid.ref ? { ref, title: BID_DEMO.bid.title, account: BID_DEMO.bid.account } : null;
}

/** The deal team, by display name, as the service lists it. */
export function dealTeam(ref: string): MeetingPerson[] {
  if (ref !== BID_DEMO.bid.ref) return [];
  const team = BID_DEMO.bid.team as readonly string[];
  return MEETING_SEED.people
    .filter((p) => team.includes(p.login))
    .map((p) => ({ userId: p.userId, login: p.login, name: p.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export type MeetingListId = 'MEETING_TYPE' | 'MEETING_VISIBILITY' | 'ACTION_STATUS' | 'MINUTES_SOURCE';

/** One meeting list's label for a code; the code itself when the list does not know it. */
export function listLabel(list: MeetingListId, code: string | undefined | null): string {
  if (!code) return '';
  return MEETING_SEED.lists[list]?.find((i) => i.code === code)?.label ?? code;
}

export function listOptions(list: MeetingListId): { value: string; label: string }[] {
  return (MEETING_SEED.lists[list] ?? []).map((i) => ({ value: i.code, label: i.label }));
}

/** The scope pack's label for a field on a screen. */
export function fieldLabel(screenId: string, field: string): string {
  return DS_FIELD_POLICIES[screenId]?.fields.find((f) => f.field === field)?.label ?? field;
}

/** A record's field: shown when the server sent an access entry for it, editable when that entry says edit. */
export function shows(access: FieldAccessMap | undefined, field: string): boolean {
  return !!access && access[field] !== undefined;
}

export function edits(access: FieldAccessMap | undefined, field: string): boolean {
  return access?.[field] === 'edit';
}

/** The text to show for a failed call: the problem's detail, which the service writes for people. */
export function problemText(e: unknown, fallback: string): string {
  if (e instanceof ApiError) return e.detail || e.fieldErrors[0]?.message || e.title || fallback;
  return fallback;
}

export function isGone(e: unknown): boolean {
  return e instanceof ApiError && (e.status === 404 || e.status === 403);
}

/** Today's date (yyyy-mm-dd) on the deal's clock: the demo business date. */
export function today(): string {
  return BID_DEMO.businessDate;
}

/** A local date from an ISO date, for the house date input. */
export function toDate(iso: string | undefined | null): Date | null {
  if (!iso) return null;
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
}

export function toIsoDate(d: Date | null | undefined): string | null {
  if (!d || Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Signals every meeting page reads: the deal on the address and how the person stands on each meeting screen. */
export function meetingPageContext() {
  const route = inject(ActivatedRoute);
  const entitlement = inject(WcEntitlementService);
  const params = toSignal(route.queryParamMap, { initialValue: route.snapshot.queryParamMap });
  const personas = computed(() => personasFromCapabilities(entitlement.granted()));
  const modeOn = (screenId: string) => {
    const s = screenById(screenId);
    return s ? (taskOn(s, personas())?.mode ?? null) : null;
  };
  const routeOf = (screenId: string) => {
    const s = screenById(screenId);
    return s ? screenRoute(s) : '/no-access';
  };
  return {
    params,
    personas,
    deal: computed(() => params().get('deal') || DEFAULT_DEAL),
    modeOn,
    routeOf,
  };
}
