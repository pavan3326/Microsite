import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import {
  WcDateValue,
  WcMoneyVariant,
  formatDate,
  formatDateTime,
  formatFinancialYear,
  formatMoney,
  formatMoneyShort,
  formatNumber,
  formatPercent,
  formatPercentagePoints,
  relativeDays,
} from './format';

/**
 * `{{ 1234.5 | wcMoney }}` -> `£1,234.50` (India `₹1,234.50`); `{{ -1250 | wcMoney }}` -> `−£1,250.00`; null -> `—`.
 * The currency defaults to the market's (D-003).
 */
@Pipe({ name: 'wcMoney' })
export class WcMoneyPipe implements PipeTransform {
  transform(value: number | null | undefined, currency?: string, variant: WcMoneyVariant = 'full'): string {
    return formatMoney(value, { currency, variant });
  }
}

/** `{{ 48213907 | wcMoneyShort }}` -> `£48.2m`; India `₹4.82 Cr` (tiles and chart axes only). */
@Pipe({ name: 'wcMoneyShort' })
export class WcMoneyShortPipe implements PipeTransform {
  transform(value: number | null | undefined, currency?: string): string {
    return formatMoneyShort(value, currency);
  }
}

/** `{{ d | wcDate }}` -> `29 Sep 2026`; `{{ d | wcDate: 'table' }}` -> `04 Jun 2026`; `'long'` -> `4 June 2026`. */
@Pipe({ name: 'wcDate' })
export class WcDatePipe implements PipeTransform {
  transform(value: WcDateValue, mode: 'prose' | 'table' | 'long' = 'prose'): string {
    return formatDate(value, { table: mode === 'table', long: mode === 'long' });
  }
}

/** `{{ d | wcDateTime }}` -> `29 Sep 2026, 5:30pm`. */
@Pipe({ name: 'wcDateTime' })
export class WcDateTimePipe implements PipeTransform {
  transform(value: WcDateValue, mode: 'prose' | 'table' = 'prose'): string {
    return formatDateTime(value, { table: mode === 'table' });
  }
}

/** `{{ 4.25 | wcPercent }}` -> `4.25%`; `{{ 0.3 | wcPercent: 1 : 'pp' }}` -> `+0.3 pp`. */
@Pipe({ name: 'wcPercent' })
export class WcPercentPipe implements PipeTransform {
  transform(value: number | null | undefined, decimals = 2, kind: 'value' | 'signed' | 'pp' = 'value'): string {
    if (kind === 'pp') {
      return formatPercentagePoints(value, decimals);
    }
    return formatPercent(value, decimals, kind === 'signed');
  }
}

/** `{{ 1312 | wcNumber }}` -> `1,312`. */
@Pipe({ name: 'wcNumber' })
export class WcNumberPipe implements PipeTransform {
  transform(value: number | null | undefined, decimals = 0): string {
    return formatNumber(value, decimals);
  }
}

/** `{{ d | wcFinancialYear }}` -> `FY 2026-27` (India, 1 April - 31 March; D-003). */
@Pipe({ name: 'wcFinancialYear' })
export class WcFinancialYearPipe implements PipeTransform {
  transform(value: Date | string | null | undefined): string {
    return formatFinancialYear(value);
  }
}

/** `{{ due | wcRelativeDays }}` -> `Overdue by 3 days` / `Due today` / `Due in 4 days`. */
@Pipe({ name: 'wcRelativeDays' })
export class WcRelativeDaysPipe implements PipeTransform {
  private readonly i18n = inject(TranslocoService);
  transform(value: WcDateValue, today: WcDateValue = new Date()): string {
    return relativeDays(value, today, (k, p) => this.i18n.translate(k, p))?.text ?? '—';
  }
}

export const WC_PIPES = [
  WcMoneyPipe,
  WcMoneyShortPipe,
  WcDatePipe,
  WcDateTimePipe,
  WcPercentPipe,
  WcNumberPipe,
  WcRelativeDaysPipe,
  WcFinancialYearPipe,
] as const;
