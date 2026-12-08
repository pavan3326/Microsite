import { wcIsolate } from './display-locale';
import { wcDigits, wcMonthNames } from './display-locale';
import { WcMarket, wcClockText, wcCurrencyPrefix, wcDecimalParts, wcFinancialYear, wcGroupDigits, wcIndianShortBody, wcMarket, wcMinorUnits, wcNumberFormat, wcZonedParts } from './market';

/**
 * Formatting functions (03 A.14, 04 section 16.2 and FD-01 to FD-14). Pure functions that read the market
 * in force (`market.ts`, D-003): locale, time zone, currency, digit grouping and short form. The library
 * default is en-GB / Europe/London / GBP; the PMS apps run en-IN / Asia/Kolkata / INR. The pipes and
 * wc-money wrap these, so every screen formats the same way.
 */

/** True minus sign, U+2212 (FD-04). */
export const WC_MINUS = '−';
/** Em dash rendered for a missing value; the accessible text is "Not available" (FD-01). */
export const WC_DASH = '—';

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

/**
 * The library default time zone. Formatting reads the market's (`wcMarket().timeZone`); this constant is
 * kept for callers that referenced it and is the UK default only.
 */
export const WC_TIME_ZONE = 'Europe/London';

export type WcMoneyVariant = 'full' | 'short' | 'signed' | 'whole';

export interface WcMoneyOptions {
  currency?: string;
  variant?: WcMoneyVariant;
}

function isMissing(v: number | null | undefined): v is null | undefined {
  return v === null || v === undefined || Number.isNaN(v);
}

/**
 * Money: `£1,234.56` · `−£1,250.00` · `£0.00` · `—` · `USD 1,234.56` · short `£1.2m` · signed `+£120.00`;
 * India: `₹12,34,567.89` · short `₹4.52 L`. `amount` is in major units (pounds, rupees). The currency
 * defaults to the market's. Null or undefined renders an em dash, never a zero. A decimal string (the contract's
 * `Money.amount`, `"1250000.50"`) is formatted exactly from its digits, never through a float (CR-T2).
 */
function formatMoney__raw(amount: number | string | null | undefined, options: WcMoneyOptions = {}): string {
  if (typeof amount === 'string') {
    return formatDecimalMoney(amount, options);
  }
  if (isMissing(amount)) {
    return WC_DASH;
  }
  const market = wcMarket();
  const currency = options.currency ?? market.currency.code;
  const variant = options.variant ?? 'full';
  const prefix = wcCurrencyPrefix(currency, market);
  if (variant === 'short') {
    return formatMoneyShort(amount, currency);
  }
  const abs = Math.abs(amount);
  // r.precision: full figures take the currency's minor units (OMR 3, JPY 0).
  const dp = variant === 'whole' ? 0 : wcMinorUnits(currency, market);
  const body = wcNumberFormat(dp, market).format(roundHalfAwayFromZero(abs, dp));
  const isZero = Number(body.replace(/,/g, '')) === 0;
  if (amount < 0 && !isZero) {
    return `${WC_MINUS}${prefix}${body}`;
  }
  if (variant === 'signed' && amount > 0 && !isZero) {
    return `+${prefix}${body}`;
  }
  return `${prefix}${body}`;
}

/**
 * Money from a decimal string, exactly (CR-T2): digits are grouped and rounded on the string itself
 * (`wcDecimalParts`), so `"98765432109876.555"` keeps every digit. Only the abbreviated `short` variant goes
 * through a number, because it is an approximation by definition (FD-09). Not a decimal: an em dash.
 */
function formatDecimalMoney(amount: string, options: WcMoneyOptions): string {
  const market = wcMarket();
  const currency = options.currency ?? market.currency.code;
  const variant = options.variant ?? 'full';
  if (variant === 'short') {
    const n = Number(amount);
    return amount.trim() !== '' && Number.isFinite(n) ? formatMoneyShort(n, currency, market) : WC_DASH;
  }
  const parts = wcDecimalParts(amount, variant === 'whole' ? 0 : wcMinorUnits(currency, market));
  if (!parts) {
    return WC_DASH;
  }
  const prefix = wcCurrencyPrefix(currency, market);
  const body = wcGroupDigits(parts.int, market) + (parts.frac ? `.${parts.frac}` : '');
  if (parts.negative) {
    return `${WC_MINUS}${prefix}${body}`;
  }
  const isZero = /^0*$/.test(parts.int + parts.frac);
  return variant === 'signed' && !isZero && !amount.trim().startsWith('-') ? `+${prefix}${body}` : `${prefix}${body}`;
}

/**
 * Abbreviated money for tiles and chart axes only (FD-09). `k-m-bn` markets: `£48.2m`, `£845k`, `£2.1bn`.
 * `lakh-crore` markets (D-003): `₹99,999` below 1 lakh, `₹4.52 L`, `₹1.25 Cr`, `₹1,250 Cr` (rules in
 * `wcIndianShortBody`). The currency defaults to the market's.
 */
function formatMoneyShort__raw(amount: number | null | undefined, currency?: string, market: WcMarket = wcMarket()): string {
  if (isMissing(amount)) {
    return WC_DASH;
  }
  const prefix = wcCurrencyPrefix(currency, market);
  const abs = Math.abs(amount);
  // Lakh / crore are words for the home currency; a foreign amount (a display currency such as USD, Insights
  // 26 Nov 2026) reads in K / M / B even in an Indian-grouping market: "USD 1.2M", never "USD 12 L".
  const foreign = !!currency && currency !== market.currency.code;
  if (market.shortForm === 'lakh-crore' && !foreign) {
    const body = wcIndianShortBody(abs, market);
    return `${amount < 0 && body !== '0' ? WC_MINUS : ''}${prefix}${body}`;
  }
  if (market.shortForm === 'lakh-crore') {
    return formatMoneyShort(amount, currency, { ...market, shortForm: 'K-M-B', digitGrouping: 'western', locale: 'en-GB' });
  }
  const sign = amount < 0 ? WC_MINUS : '';
  let text: string;
  if (abs >= 1e9) {
    text = `${trimZero(roundHalfAwayFromZero(abs / 1e9, 1).toFixed(1))}bn`;
  } else if (abs >= 1e6) {
    text = `${trimZero(roundHalfAwayFromZero(abs / 1e6, 1).toFixed(1))}m`;
  } else if (abs >= 1e5) {
    text = `${roundHalfAwayFromZero(abs / 1e3, 0)}k`;
  } else if (abs >= 1e3) {
    text = `${trimZero(roundHalfAwayFromZero(abs / 1e3, 1).toFixed(1))}k`;
  } else {
    text = wcNumberFormat(0, market).format(roundHalfAwayFromZero(abs, 0));
  }
  // 999,950 rounds to 1,000k: promote to the next unit.
  if (text === '1000k') {
    text = '1m';
  }
  // The GCC style (r.precision): upper-case K / M / B.
  if (market.shortForm === 'K-M-B') {
    text = text.replace(/bn$/, 'B').replace(/m$/, 'M').replace(/k$/, 'K');
  }
  return `${sign}${prefix}${text}`;
}

/** Plain numbers with the market's grouping: `1,312`; India `12,34,567.89`. */
function formatNumber__raw(value: number | null | undefined, decimals = 0): string {
  if (isMissing(value)) {
    return WC_DASH;
  }
  const text = wcNumberFormat(decimals).format(Math.abs(value));
  return value < 0 && Number(text.replace(/,/g, '')) !== 0 ? `${WC_MINUS}${text}` : text;
}

/** A percentage value: `4.25%` (precision fixed per measure, FD-09). */
function formatPercent__raw(value: number | null | undefined, decimals = 2, signed = false): string {
  if (isMissing(value)) {
    return WC_DASH;
  }
  const body = formatNumber(Math.abs(value), decimals);
  if (value < 0 && Number(body.replace(/,/g, '')) !== 0) {
    return `${WC_MINUS}${body}%`;
  }
  return `${signed && value > 0 ? '+' : ''}${body}%`;
}

/** A percentage-point change: `+2.4 pp` (FD-12). */
function formatPercentagePoints__raw(value: number | null | undefined, decimals = 1): string {
  if (isMissing(value)) {
    return WC_DASH;
  }
  const body = formatNumber(Math.abs(value), decimals);
  if (Number(body) === 0) {
    return `${body} pp`;
  }
  return `${value < 0 ? WC_MINUS : '+'}${body} pp`;
}

/** Half away from zero (FD-09 display rounding). */
export function roundHalfAwayFromZero(value: number, decimals: number): number {
  const f = 10 ** decimals;
  const scaled = Math.abs(value) * f;
  // Guard binary noise such as 1.005 * 100 = 100.49999999999999.
  const r = Math.floor(scaled + 0.5 + 1e-9);
  return (Math.sign(value) || 1) * (r / f);
}

function trimZero(text: string): string {
  return text.endsWith('.0') ? text.slice(0, -2) : text;
}

// --------------------------------------------------------------------------- dates

export type WcDateValue = Date | string | number | null | undefined;

interface Parts {
  y: number;
  m: number; // 1-12
  d: number;
  h: number;
  min: number;
}

/** Calendar date strings (`2026-09-29`) are dates, not instants: no time-zone shift. */
function toParts(input: WcDateValue): Parts | null {
  if (input === null || input === undefined || input === '') {
    return null;
  }
  if (typeof input === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input);
    if (m) {
      return { y: +m[1], m: +m[2], d: +m[3], h: 0, min: 0 };
    }
  }
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  // An instant becomes a calendar date and clock time in the market's time zone.
  const z = wcZonedParts(date);
  return { y: z.y, m: z.m, d: z.d, h: z.h, min: z.min };
}

/** Date in the UI: `29 Sep 2026`. Tables use `table: true` for the aligned `04 Jun 2026` (DV-11). */
export function formatDate(input: WcDateValue, options: { table?: boolean; long?: boolean } = {}): string {
  const p = toParts(input);
  if (!p) {
    return WC_DASH;
  }
  const day = options.table ? String(p.d).padStart(2, '0') : String(p.d);
  // Month names follow the UI language (Arabic: "25 نوفمبر 2026"); digits follow the person's numerals.
  const local = wcMonthNames(!options.long);
  const month = local ? local[p.m - 1] : options.long ? MONTHS_LONG[p.m - 1] : MONTHS[p.m - 1];
  return wcDigits(`${day} ${month} ${p.y}`);
}

/**
 * 30-Nov-2026 (chart showcase, one house month style): a month as `Sep 2026`, everywhere a chart axis, tooltip or
 * category names a month. Charts had both "Sep 25" (two-digit year) and "Sept 2025" (en-GB Intl, which writes
 * "Sept"); the month names come from the house table (or the UI language's short names), never from Intl en-GB.
 * Takes `yyyy-MM`, `yyyy-MM-dd` or a date; an unreadable input comes back as given (a dash for null).
 */
export function formatMonthYear(input: WcDateValue): string {
  if (typeof input === 'string' && /^\d{4}-\d{2}$/.test(input)) input = `${input}-01`;
  const p = toParts(input);
  if (!p) return input === null || input === undefined ? WC_DASH : String(input);
  const local = wcMonthNames(true);
  return wcDigits(`${local ? local[p.m - 1] : MONTHS[p.m - 1]} ${p.y}`);
}

/** The short month name alone (`Sep`), from the same house table as `formatMonthYear`. */
export function formatMonthShort(month1to12: number): string {
  const local = wcMonthNames(true);
  return (local ? local[month1to12 - 1] : MONTHS[month1to12 - 1]) ?? '';
}

/**
 * Time in the market's clock style (16.2; CR-ORD-04): UK 12-hour, lower case, no space: `5:30pm`, `9am`,
 * `midday`, `midnight`; India 24-hour `07:10` (`WcMarket.hourCycle`).
 */
export function formatTime(input: WcDateValue): string {
  const p = toParts(input);
  if (!p) {
    return WC_DASH;
  }
  return wcClockText(p.h, p.min);
}

/** Date and time: `29 Sep 2026, 5:30pm`; India `6 Oct 2026, 07:10`. */
export function formatDateTime(input: WcDateValue, options: { table?: boolean } = {}): string {
  const p = toParts(input);
  if (!p) {
    return WC_DASH;
  }
  return `${formatDate(input, options)}, ${wcClockText(p.h, p.min)}`;
}

/** The financial-year label for a date in the market (D-003): `FY 2026-27` for 15 Jan 2027 in India; `—` if missing. */
export function formatFinancialYear(input: Date | string | null | undefined): string {
  return wcFinancialYear(input)?.label ?? WC_DASH;
}

/** ISO calendar date (`2026-09-29`) for `<time datetime>` and exports. */
export function toIsoDate(input: WcDateValue): string {
  const p = toParts(input);
  if (!p) {
    return '';
  }
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

/** Whole calendar days from `from` to `to` in the market's time zone (positive when `to` is later). */
export function calendarDaysBetween(from: WcDateValue, to: WcDateValue): number | null {
  const a = toParts(from);
  const b = toParts(to);
  if (!a || !b) {
    return null;
  }
  const ua = Date.UTC(a.y, a.m - 1, a.d);
  const ub = Date.UTC(b.y, b.m - 1, b.d);
  return Math.round((ub - ua) / 86_400_000);
}

/**
 * Resolves a UI-text key (`wc.relativeDays.overdue.other`) with `{{param}}` interpolation. Components
 * pass `TranslocoService.translate`; the formatters stay free of Angular so they remain plain functions.
 */
export type WcTranslate = (key: string, params?: Record<string, unknown>) => string;

/** English wording used only when no translator is passed (plain-function callers and unit tests). */
const FALLBACK_TEXT: Record<string, string> = {
  'wc.relativeDays.overdue.one': 'Overdue by {{count}} day', // i18n-ok: fallback when no translator is passed
  'wc.relativeDays.overdue.other': 'Overdue by {{count}} days', // i18n-ok: fallback when no translator is passed
  'wc.relativeDays.today': 'Due today', // i18n-ok: fallback when no translator is passed
  'wc.relativeDays.dueIn.one': 'Due in {{count}} day', // i18n-ok: fallback when no translator is passed
  'wc.relativeDays.dueIn.other': 'Due in {{count}} days', // i18n-ok: fallback when no translator is passed
  'wc.feedTime.today': 'Today, {{time}}', // i18n-ok: fallback when no translator is passed
  'wc.feedTime.yesterday': 'Yesterday, {{time}}', // i18n-ok: fallback when no translator is passed
  'wc.tableToolbar.chip': '{{facet}}: {{value}}',
  'wc.dateRange.custom': 'Custom', // i18n-ok: fallback when no translator is passed
};

/** The English fallback translator for plain-function callers that pass no translator. */
export const wcFallbackTranslate: WcTranslate = (key, params) => fallbackTranslate(key, params);

const fallbackTranslate: WcTranslate = (key, params = {}) =>
  (FALLBACK_TEXT[key] ?? key).replace(/\{\{\s*(\w+)\s*\}\}/g, (_, p: string) => String(params[p] ?? ''));

export interface WcRelativeDays {
  text: string;
  /** The text key and its parameters, for callers that resolve the text themselves. */
  key: string;
  params: { count: number };
  overdue: boolean;
  days: number;
}

/** Due-date phrasing: `Overdue by 3 days` · `Due today` · `Due in 4 days` (keys `wc.relativeDays.*`). */
export function relativeDays(due: WcDateValue, today: WcDateValue = new Date(), t: WcTranslate = fallbackTranslate): WcRelativeDays | null {
  const diff = calendarDaysBetween(today, due);
  if (diff === null) {
    return null;
  }
  const n = Math.abs(diff);
  const plural = n === 1 ? 'one' : 'other';
  const key = diff < 0 ? `wc.relativeDays.overdue.${plural}` : diff === 0 ? 'wc.relativeDays.today' : `wc.relativeDays.dueIn.${plural}`;
  const params = { count: n };
  return { text: t(key, params), key, params, overdue: diff < 0, days: diff };
}

/** Feed timestamps (16.2): `Today, 5:30pm` · `Yesterday, 9:12am`, up to 6 days, then the date-time. */
export function formatFeedTime(input: WcDateValue, now: WcDateValue = new Date(), t: WcTranslate = fallbackTranslate): string {
  const diff = calendarDaysBetween(input, now);
  if (diff === null) {
    return WC_DASH;
  }
  const time = formatTime(input);
  if (diff === 0) {
    return t('wc.feedTime.today', { time });
  }
  if (diff === 1) {
    return t('wc.feedTime.yesterday', { time });
  }
  if (diff > 1 && diff <= 6) {
    const p = toParts(input);
    const weekday = new Date(Date.UTC(p!.y, p!.m - 1, p!.d)).toLocaleDateString(wcMarket().locale, {
      weekday: 'long',
      timeZone: 'UTC',
    });
    return `${weekday}, ${time}`;
  }
  return formatDateTime(input);
}

// Right-to-left UI (26 Nov 2026): every figure is an isolated left-to-right run (wcIsolate), so "₹3,259 Cr" never
// reorders to "Cr ₹3,259" inside Arabic text. A no-op in a left-to-right UI.
export function formatMoney(...args: Parameters<typeof formatMoney__raw>): string {
  return wcIsolate(formatMoney__raw(...args));
}
export function formatMoneyShort(...args: Parameters<typeof formatMoneyShort__raw>): string {
  return wcIsolate(formatMoneyShort__raw(...args));
}
export function formatNumber(...args: Parameters<typeof formatNumber__raw>): string {
  return wcIsolate(formatNumber__raw(...args));
}
export function formatPercent(...args: Parameters<typeof formatPercent__raw>): string {
  return wcIsolate(formatPercent__raw(...args));
}
export function formatPercentagePoints(...args: Parameters<typeof formatPercentagePoints__raw>): string {
  return wcIsolate(formatPercentagePoints__raw(...args));
}

/**
 * 02-Dec-2026 (usability re-gate T1): the one rule for a % change from a near-zero base. When the prior figure is
 * under 1% of the current one ("+88,050% from AED 201K"), the change reads "New" instead of a percentage. Used by
 * the Explain breakdown and by the shared chart card (sparkline table), so every percent-change display agrees.
 */
export function wcIsNewFromNearZero(prior: number | null | undefined, current: number | null | undefined): boolean {
  if (prior === null || prior === undefined || current === null || current === undefined) return false;
  if (!Number.isFinite(prior) || !Number.isFinite(current) || current === 0 || prior === current) return false;
  return Math.abs(prior) < 0.01 * Math.abs(current);
}
