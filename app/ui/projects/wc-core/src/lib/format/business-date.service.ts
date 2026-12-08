import { Injectable, computed, signal } from '@angular/core';
import { parseIsoDate } from './format';

/** Demo calendar (Engineering Guide §6): today 29 Sep 2026, business date 29 Sep 2026, valuations 26 Sep 2026. */
export const WC_DEMO_TODAY = '2026-09-29';
export const WC_DEMO_VALUATION_AS_AT = '2026-09-26';
/** "Updated 08:40" on the reference Today page. */
export const WC_DEMO_CLOCK = '2026-09-29T08:40:00+01:00';

/**
 * The dates every screen computes against. Values come from the session contract; until the
 * session loads, the demo calendar applies. Nothing in the portal reads `new Date()` for a
 * business decision — it reads `today()` / `now()` from here.
 */
@Injectable({ providedIn: 'root' })
export class WcBusinessDateService {
  private readonly todayIso = signal(WC_DEMO_TODAY);
  private readonly businessIso = signal(WC_DEMO_TODAY);
  private readonly valuationIso = signal(WC_DEMO_VALUATION_AS_AT);
  private readonly clockIso = signal<string | null>(WC_DEMO_CLOCK);

  /** ISO `yyyy-MM-dd`. */
  readonly today = this.todayIso.asReadonly();
  readonly businessDate = this.businessIso.asReadonly();
  readonly valuationAsAt = this.valuationIso.asReadonly();
  readonly todayDate = computed(() => parseIsoDate(this.todayIso()) as Date);

  set(dates: { today?: string; businessDate: string; valuationAsAt: string; clock?: string | null }): void {
    this.todayIso.set(dates.today ?? dates.businessDate);
    this.businessIso.set(dates.businessDate);
    this.valuationIso.set(dates.valuationAsAt);
    if (dates.clock !== undefined) this.clockIso.set(dates.clock);
  }

  /** The current instant: the fixed demo clock when set, otherwise the real clock. */
  now(): Date {
    const clock = this.clockIso();
    return clock ? new Date(clock) : new Date();
  }
}
