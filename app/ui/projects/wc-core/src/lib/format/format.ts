import { wcIsolate } from '@wc/ui/lib/format/display-locale';
import { wcClockText, wcCurrencyPrefix, wcDecimalParts, wcGroupDigits, wcIndianShortBody, wcMarket, wcMinorUnits, wcZonedParts } from '@wc/ui/lib/format/market';

/**
 * Formatting rules (03 A.14, 01 §8) for money carried as decimal strings (`WcMoney`), dates and numbers.
 * Pure functions so they are trivially testable and usable outside templates; the pipes wrap them.
 *
 * D-003: they read the market in force (`wcMarket()`, the one configuration in `@wc/ui/lib/format/market`,
 * re-exported here) for currency, digit grouping, short form and time zone. The library default is the UK.
 * This is the second of the two formatting implementations (the other is `@wc/ui` `format.ts`, which takes
 * numbers); both read the same market helpers, so the market rules exist once. Consolidation is backlog.
 */

/** The UK library default; formatting reads `wcMarket().locale`. Kept for callers that referenced it. */
export const WC_LOCALE = 'en-GB';
/** The UK library default; formatting reads `wcMarket().timeZone`. Kept for callers that referenced it. */
export const WC_TIME_ZONE = 'Europe/London';
/** U+2212 MINUS SIGN — never a hyphen for negative money (03 A.14). */
export const MINUS = '−';
/** Rendered for a missing value; its accessible text is "Not available" (never £0.00). */
export const EM_DASH = '—';

/** Money as the contracts carry it: a decimal string, never a float (Engineering Guide §5). */
export interface WcMoney {
  readonly amount: string;
  readonly currency: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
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
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Exact grouping of an integer digit string in the market's style (western 1,234,567 / Indian 12,34,567). */
function groupThousands(digits: string): string {
  return wcGroupDigits(digits);
}

/** Splits a decimal string exactly, rounding half away from zero (the shared market helper, so the rule exists once). */
const decimalParts = wcDecimalParts;

/**
 * `£1,234.56` · `−£1,250.00` · `£0.00` · `—` for null; India `₹12,34,567.89`. A currency other than the
 * market's shows the ISO code: `USD 1,234.56`.
 */
export function formatMoney(money: WcMoney | null | undefined, dp?: number): string {
  if (!money) return EM_DASH;
  // r.precision: an amount takes its currency's minor units unless the caller asks for fewer (0 = whole units).
  dp ??= wcMinorUnits(money.currency);
  const parts = decimalParts(money.amount, dp);
  if (!parts) return EM_DASH;
  const number = groupThousands(parts.int) + (dp ? '.' + parts.frac : '');
  const symbol = wcCurrencyPrefix(money.currency);
  return (parts.negative ? MINUS : '') + symbol + number;
}

/**
 * `£1.2m` · `£845k` · `£2.1bn`; India `₹4.52 L` · `₹1.25 Cr` · `₹1,250 Cr` — tiles and chart axes only
 * (03 A.14, D-003).
 */
export function formatMoneyShort(money: WcMoney | null | undefined): string {
  if (!money) return EM_DASH;
  const value = Number(money.amount);
  if (!Number.isFinite(value)) return EM_DASH;
  const abs = Math.abs(value);
  const market = wcMarket();
  const symbol = wcCurrencyPrefix(money.currency, market);
  if (market.shortForm === 'lakh-crore') {
    const body = wcIndianShortBody(abs, market);
    return `${value < 0 && body !== '0' ? MINUS : ''}${symbol}${body}`;
  }
  const sign = value < 0 ? MINUS : '';
  const trim = (n: number, d: number) => n.toFixed(d).replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1');
  // The GCC style (r.precision, K-M-B): upper-case suffixes.
  const up = market.shortForm === 'K-M-B';
  if (abs >= 1e9) return `${sign}${symbol}${trim(abs / 1e9, 1)}${up ? 'B' : 'bn'}`;
  if (abs >= 1e6) return `${sign}${symbol}${trim(abs / 1e6, abs >= 1e8 ? 0 : 1)}${up ? 'M' : 'm'}`;
  if (abs >= 1e3) return `${sign}${symbol}${trim(abs / 1e3, 0)}${up ? 'K' : 'k'}`;
  return `${sign}${symbol}${trim(abs, 0)}`;
}

/** The full accessible name for a money value ("minus £1,250.00", "Not available"). */
export function moneyAccessibleName(money: WcMoney | null | undefined): string {
  const text = formatMoney(money);
  if (text === EM_DASH) return 'Not available';
  return text.startsWith(MINUS) ? `minus ${text.slice(1)}` : text;
}

/** `1,312`; India `12,34,567` */
export function formatNumber(value: number | null | undefined, dp = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return EM_DASH;
  const fixed = Math.abs(value).toFixed(dp);
  const [int, frac] = fixed.split('.');
  return (value < 0 ? MINUS : '') + groupThousands(int) + (frac ? '.' + frac : '');
}

/** `4.25%`; `pp` for a percentage-point change: `+0.30 pp` (03 A.14). */
export function formatPercent(value: number | null | undefined, dp = 2, opts: { signed?: boolean; pp?: boolean } = {}): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return EM_DASH;
  const body = formatNumber(Math.abs(value), dp);
  const sign = value < 0 ? MINUS : opts.signed && value > 0 ? '+' : '';
  return opts.pp ? `${sign}${body} pp` : `${sign}${body}%`;
}

/** Parses `yyyy-MM-dd` as a calendar date (no time-zone shift) or an ISO date-time. */
export function parseIsoDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) {
    return new Date(Date.UTC(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]), 12));
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

interface LondonParts {
  year: number;
  month: number;
  day: number;
  weekday: number;
  hour: number;
  minute: number;
}

/** Calendar parts of an instant in the market's time zone (was London only). */
function londonParts(d: Date): LondonParts {
  const z = wcZonedParts(d);
  return { year: z.y, month: z.m, day: z.d, weekday: z.weekday, hour: z.h, minute: z.min };
}

export type WcDateStyle = 'medium' | 'column' | 'long' | 'weekday-long' | 'time' | 'date-time';

/**
 * `medium` 29 Sep 2026 (prose) · `column` 09 Sep 2026 (tables, aligned) · `long` 29 September 2026 ·
 * `weekday-long` Tuesday 29 September 2026 · `time` 5:30pm · `date-time` 29 Sep 2026, 5:30pm. India (h23): `time` 07:10.
 */
function formatDate__raw(value: string | Date | null | undefined, style: WcDateStyle = 'medium'): string {
  const d = parseIsoDate(value);
  if (!d) return EM_DASH;
  const p = londonParts(d);
  // The market's clock (CR-ORD-04): India h23 `07:10`; the UK keeps this library's `5:30pm` / `9:00am`.
  const time =
    wcMarket().hourCycle === 'h23'
      ? wcClockText(p.hour, p.minute)
      : `${p.hour % 12 === 0 ? 12 : p.hour % 12}:${String(p.minute).padStart(2, '0')}${p.hour < 12 ? 'am' : 'pm'}`;
  switch (style) {
    case 'column':
      return `${String(p.day).padStart(2, '0')} ${MONTHS[p.month - 1]} ${p.year}`;
    case 'long':
      return `${p.day} ${MONTHS_LONG[p.month - 1]} ${p.year}`;
    case 'weekday-long':
      return `${WEEKDAYS_LONG[p.weekday]} ${p.day} ${MONTHS_LONG[p.month - 1]} ${p.year}`;
    case 'time':
      return time;
    case 'date-time':
      return `${p.day} ${MONTHS[p.month - 1]} ${p.year}, ${time}`;
    default:
      return `${p.day} ${MONTHS[p.month - 1]} ${p.year}`;
  }
}

/** Whole days from `from` to `to` (calendar dates in the market's time zone). Positive when `to` is later. */
export function daysBetween(from: string | Date, to: string | Date): number {
  const a = parseIsoDate(from);
  const b = parseIsoDate(to);
  if (!a || !b) return NaN;
  const pa = londonParts(a);
  const pb = londonParts(b);
  return Math.round((Date.UTC(pb.year, pb.month - 1, pb.day) - Date.UTC(pa.year, pa.month - 1, pa.day)) / 86_400_000);
}

/**
 * "2 hours ago" — only in the notification centre and activity feed, always paired with the absolute
 * value in a `<time datetime>` (03 A.14).
 */
export function formatRelative(value: string | Date, now: Date): string {
  const d = parseIsoDate(value);
  if (!d) return EM_DASH;
  const minutes = Math.round((now.getTime() - d.getTime()) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24 && daysBetween(d, now) === 0) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  const days = daysBetween(d, now);
  if (days === 1) return `Yesterday, ${formatDate(d, 'time')}`;
  if (days < 7) return `${days} days ago`;
  return formatDate(d);
}

// Right-to-left UI (26 Nov 2026): every figure is an isolated left-to-right run (wcIsolate), so "₹3,259 Cr" never
// reorders to "Cr ₹3,259" inside Arabic text. A no-op in a left-to-right UI.
export function formatDate(...args: Parameters<typeof formatDate__raw>): string {
  return wcIsolate(formatDate__raw(...args));
}
