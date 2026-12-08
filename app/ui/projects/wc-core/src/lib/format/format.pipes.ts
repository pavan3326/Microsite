import { Pipe, PipeTransform } from '@angular/core';
import { WcDateStyle, WcMoney, formatDate, formatMoney, formatMoneyShort, formatNumber, formatPercent } from './format';

/** `{{ aua | wcMoney }}` → £2,840,500.00 */
@Pipe({ name: 'wcMoney' })
export class WcMoneyPipe implements PipeTransform {
  transform(value: WcMoney | null | undefined, dp = 2): string {
    return formatMoney(value, dp);
  }
}

/** `{{ aua | wcMoneyShort }}` → £2.8m (tiles and chart axes only) */
@Pipe({ name: 'wcMoneyShort' })
export class WcMoneyShortPipe implements PipeTransform {
  transform(value: WcMoney | null | undefined): string {
    return formatMoneyShort(value);
  }
}

/** `{{ due | wcDate }}` → 29 Sep 2026; `{{ due | wcDate: 'column' }}` → 09 Sep 2026 */
@Pipe({ name: 'wcDate' })
export class WcDatePipe implements PipeTransform {
  transform(value: string | Date | null | undefined, style: WcDateStyle = 'medium'): string {
    return formatDate(value, style);
  }
}

@Pipe({ name: 'wcPercent' })
export class WcPercentPipe implements PipeTransform {
  transform(value: number | null | undefined, dp = 2, signed = false, pp = false): string {
    return formatPercent(value, dp, { signed, pp });
  }
}

@Pipe({ name: 'wcNumber' })
export class WcNumberPipe implements PipeTransform {
  transform(value: number | null | undefined, dp = 0): string {
    return formatNumber(value, dp);
  }
}

export const WC_FORMAT_PIPES = [WcMoneyPipe, WcMoneyShortPipe, WcDatePipe, WcPercentPipe, WcNumberPipe] as const;
