import { Injectable, Provider } from '@angular/core';
import { DateAdapter, MAT_DATE_FORMATS, MAT_DATE_LOCALE, MatDateFormats, NativeDateAdapter } from '@angular/material/core';
import { formatDate } from '../format/format';
import { WC_MARKET, WcMarket } from '../format/market';

/*
 * Typed dates and the Material date adapter, for every market (D-003). Both markets the library serves (UK
 * default, India) write dates day first: typed `29/09/2026`, shown `29 Sep 2026`, so the parsing rules are
 * shared. Formerly `uk-date.ts`; that file now re-exports these under their old names.
 */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTHS_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export interface WcDateParse {
  date: Date | null;
  invalid: boolean;
}

/** A local calendar date (no time). */
export function wcLocalDate(y: number, m: number, d: number): Date | null {
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) {
    return null;
  }
  return date;
}

/** Two-digit years: `pastOnly` resolves to the nearest past century (dates of birth), else within +/-50 years. */
function expandYear(yy: number, pastOnly: boolean, today: Date): number {
  const century = Math.floor(today.getFullYear() / 100) * 100;
  let y = century + yy;
  if (pastOnly) {
    if (y > today.getFullYear()) {
      y -= 100;
    }
  } else if (y > today.getFullYear() + 50) {
    y -= 100;
  } else if (y < today.getFullYear() - 50) {
    y += 100;
  }
  return y;
}

/**
 * Typed dates, day first (03 B9.26): `29/09/2026`, `29/9/26`, `29-09-2026`, `29.09.2026`, `29 Sep 2026`,
 * `29 September 2026`, `2026-09-29`. Empty text is not an error.
 */
export function parseWcDate(text: string | null | undefined, options: { pastOnly?: boolean; today?: Date } = {}): WcDateParse {
  const t = (text ?? '').trim();
  if (!t) {
    return { date: null, invalid: false };
  }
  const today = options.today ?? new Date();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) {
    const date = wcLocalDate(+m[1], +m[2], +m[3]);
    return { date, invalid: !date };
  }
  m = /^(\d{1,2})[/\-.\s](\d{1,2})[/\-.\s](\d{2}|\d{4})$/.exec(t);
  if (m) {
    const y = m[3].length === 2 ? expandYear(+m[3], !!options.pastOnly, today) : +m[3];
    const date = wcLocalDate(y, +m[2], +m[1]);
    return { date, invalid: !date };
  }
  m = /^(\d{1,2})\s+([A-Za-z]{3,9})\.?\s+(\d{2}|\d{4})$/.exec(t);
  if (m) {
    const idx = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    if (idx < 0) {
      return { date: null, invalid: true };
    }
    const y = m[3].length === 2 ? expandYear(+m[3], !!options.pastOnly, today) : +m[3];
    const date = wcLocalDate(y, idx + 1, +m[1]);
    return { date, invalid: !date };
  }
  return { date: null, invalid: true };
}

/** `29/09/2026` - the normalised typed form. */
export function formatWcDateInput(date: Date | null): string {
  if (!date) {
    return '';
  }
  const d = String(date.getDate()).padStart(2, '0');
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  return `${d}/${mo}/${date.getFullYear()}`;
}

export const WC_DATE_FORMATS: MatDateFormats = {
  parse: { dateInput: 'input' },
  display: {
    dateInput: 'input',
    monthYearLabel: 'monthYear',
    dateA11yLabel: 'a11y',
    monthYearA11yLabel: 'monthYearA11y',
  },
};

/** Material DateAdapter for the calendar popups: day-first parsing and 16.2 display formats. */
@Injectable()
export class WcDateAdapter extends NativeDateAdapter {
  override parse(value: unknown): Date | null {
    if (value instanceof Date) {
      return value;
    }
    if (typeof value === 'string') {
      const r = parseWcDate(value);
      return r.invalid ? this.invalid() : r.date;
    }
    return null;
  }

  override format(date: Date, displayFormat: object | string): string {
    switch (displayFormat) {
      case 'input':
        return formatWcDateInput(date);
      case 'monthYear':
        return `${formatDate(date).split(' ')[1]} ${date.getFullYear()}`;
      case 'a11y':
        return `${date.getDate()} ${MONTHS_FULL[date.getMonth()]} ${date.getFullYear()}`;
      case 'monthYearA11y':
        return `${MONTHS_FULL[date.getMonth()]} ${date.getFullYear()}`;
      default:
        return formatDate(date);
    }
  }

  override getFirstDayOfWeek(): number {
    return 1; // Monday
  }
}

/** Providers for any component hosting a Material calendar: the market's locale, day-first behaviour. */
export function provideWcDateAdapter(): Provider[] {
  return [
    { provide: MAT_DATE_LOCALE, useFactory: (market: WcMarket) => market.locale, deps: [WC_MARKET] },
    { provide: DateAdapter, useClass: WcDateAdapter },
    { provide: MAT_DATE_FORMATS, useValue: WC_DATE_FORMATS },
  ];
}
