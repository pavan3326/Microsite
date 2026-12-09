import { computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { ApiError, WcEntitlementService, personasFromCapabilities } from '@wc/core';
import type { FieldMode } from '@wc/api/lib/domains/bid-setup/bid-setup.models';
import { BidApi } from '@wc/api/lib/domains/bid/bid.api';
import type { BidSummary } from '@wc/api/lib/domains/bid/bid.models';
import { firstValueFrom } from 'rxjs';
import { screenById, screenRoute, taskOn } from '../../core/consoles';
import { DS_FIELD_POLICIES } from '../../policy/field-policies.generated';

/**
 * What the three set-up screens share (DS-BID-01 set-up, DS-BID-02 import, DS-BID-03 scale mapping).
 *
 * - The bid: `?bid=` on the address. DS-BID-01 without one is the "new bid" form.
 * - Field labels come from the generated field policy, so the screens use the scope pack's words.
 * - Whether a field shows, and whether it can be changed, comes from the record's `access` map (the server's answer).
 *   Components never test a persona: screen modes go through the generated screen policy.
 */
export const BID = { setup: 'DS-BID-01', import: 'DS-BID-02', scale: 'DS-BID-03', workbench: 'DS-BID-04' } as const;

/** The scope pack's label for a field on a screen. */
export function fieldLabel(screenId: string, field: string): string {
  return DS_FIELD_POLICIES[screenId]?.fields.find((f) => f.field === field)?.label ?? field;
}

export function shows(access: Readonly<Record<string, FieldMode>> | undefined, field: string): boolean {
  return !!access && access[field] !== undefined;
}

export function edits(access: Readonly<Record<string, FieldMode>> | undefined, field: string): boolean {
  return access?.[field] === 'edit';
}

/** The text to show for a failed call: the problem's detail, which the service writes for people. */
export function problemText(e: unknown, fallback: string): string {
  if (e instanceof ApiError) return e.detail || e.fieldErrors[0]?.message || e.title || fallback;
  return fallback;
}

export function problemCode(e: unknown): string | null {
  return e instanceof ApiError ? (e.fieldErrors[0]?.code ?? null) : null;
}

export function problemField(e: unknown): string | null {
  return e instanceof ApiError ? (e.fieldErrors[0]?.field ?? null) : null;
}

export function problemStatus(e: unknown): number {
  return e instanceof ApiError ? e.status : 0;
}

/** A local date from an ISO date, for the house date input, and back. */
export function toDate(iso: string | undefined | null): Date | null {
  if (!iso) return null;
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
}

export function toIsoDate(d: Date | null | undefined): string | null {
  if (!d || Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * The instant a local date and time stand for in an IANA zone (no library: the zone's offset is read back through
 * Intl and applied twice, which settles across a clock change).
 */
export function zonedInstant(date: string, time: string, zone: string): Date | null {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  if (![y, mo, d, h, mi].every((n) => Number.isFinite(n))) return null;
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  try {
    let t = wall - offsetMs(new Date(wall), zone);
    t = wall - offsetMs(new Date(t), zone);
    return new Date(t);
  } catch {
    return null;
  }
}

function offsetMs(at: Date, zone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(at);
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute')) - Math.floor(at.getTime() / 60000) * 60000;
}

/** "Thu 26 Feb 2027, 17:00" in a zone (the person's own zone when none is given). */
export function formatInZone(at: Date, zone?: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: zone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(at);
}

/** The time zones a bank is most often in, with their plain names. The opportunity's own zone is added if missing. */
export const TIME_ZONES: readonly { value: string; label: string }[] = [
  { value: 'Europe/London', label: 'London (UK)' },
  { value: 'Europe/Dublin', label: 'Dublin (Ireland)' },
  { value: 'Europe/Paris', label: 'Paris, Frankfurt, Amsterdam' },
  { value: 'Europe/Zurich', label: 'Zurich (Switzerland)' },
  { value: 'Europe/Luxembourg', label: 'Luxembourg' },
  { value: 'Asia/Dubai', label: 'Dubai, Abu Dhabi (UAE)' },
  { value: 'Asia/Riyadh', label: 'Riyadh (Saudi Arabia)' },
  { value: 'Asia/Qatar', label: 'Doha (Qatar)' },
  { value: 'Asia/Bahrain', label: 'Manama (Bahrain)' },
  { value: 'Asia/Kuwait', label: 'Kuwait City' },
  { value: 'Asia/Muscat', label: 'Muscat (Oman)' },
  { value: 'Asia/Kolkata', label: 'Mumbai, Bengaluru (India)' },
  { value: 'Asia/Singapore', label: 'Singapore' },
  { value: 'Asia/Kuala_Lumpur', label: 'Kuala Lumpur (Malaysia)' },
  { value: 'Asia/Manila', label: 'Manila (Philippines)' },
  { value: 'Asia/Hong_Kong', label: 'Hong Kong' },
  { value: 'Australia/Sydney', label: 'Sydney (Australia)' },
  { value: 'Africa/Johannesburg', label: 'Johannesburg (South Africa)' },
  { value: 'America/New_York', label: 'New York (US Eastern)' },
  { value: 'America/Toronto', label: 'Toronto (Canada)' },
];

export function zoneLabel(zone: string | undefined | null): string {
  if (!zone) return '';
  return TIME_ZONES.find((z) => z.value === zone)?.label ?? zone.replace(/_/g, ' ');
}

/** Signals every set-up page reads: the bid on the address and how the person stands on each set-up screen. */
export function bidSetupContext() {
  const route = inject(ActivatedRoute);
  const entitlement = inject(WcEntitlementService);
  const params = toSignal(route.queryParamMap, { initialValue: route.snapshot.queryParamMap });
  const bid = computed(() => params().get('bid') || '');
  const personas = computed(() => personasFromCapabilities(entitlement.granted()));
  const modeOn = (screenId: string) => {
    const s = screenById(screenId);
    return s ? (taskOn(s, personas())?.mode ?? null) : null;
  };
  const routeOf = (screenId: string) => {
    const s = screenById(screenId);
    return s ? screenRoute(s) : '/no-access';
  };
  // Slice-1 fix 16: every bid screen has one header pattern - the bank as the title, then the pursuit - and no
  // reference code. The import and scale pages read both from the bid list (the picker's own call).
  const api = inject(BidApi);
  const bids = signal<readonly BidSummary[]>([]);
  void firstValueFrom(api.listBids()).then((r) => bids.set(r.items), () => bids.set([]));
  const summary = computed(() => bids().find((b) => b.ref === bid()) ?? null);
  const head = computed(() => {
    const b = summary();
    if (!b) return null;
    return { title: b.account || b.title, line: b.account ? b.title : '' };
  });
  return { params, bid, personas, modeOn, routeOf, head };
}
