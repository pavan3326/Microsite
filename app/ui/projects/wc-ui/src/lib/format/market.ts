import { registerLocaleData } from '@angular/common';
import localeEnGb from '@angular/common/locales/en-GB';
import localeEnIn from '@angular/common/locales/en-IN';
import { wcNumberingSystem } from './display-locale';
import { EnvironmentProviders, InjectionToken, makeEnvironmentProviders, provideEnvironmentInitializer } from '@angular/core';

/**
 * The market an application runs in (D-003): locale, time zone, currency, number style, financial year,
 * API base path and the word for the record a user works on. ONE configuration that every formatter,
 * pipe, input, date adapter and HTTP path reads, so one library serves any market.
 *
 * The library default is the UK (`WC_MARKET_UK`): an application that provides nothing behaves exactly as
 * WealthConnect did. The PMS applications provide India with `provideWcMarket(wcIndiaMarket({...}))`.
 *
 * Why it lives in @wc/ui and not @wc/core: @wc/ui never imports @wc/core (WCUI_APPROACH_BRIEF section 7.3),
 * and the formatters it configures are here. @wc/core re-exports every symbol, so applications import
 * `provideWcMarket` from `@wc/core` like every other platform provider.
 */
export interface WcMarket {
  /** A short id for logs and tests: `uk`, `in`. */
  readonly id: string;
  /** BCP 47 locale for number formatting, collation and Angular's `LOCALE_ID`: `en-GB`, `en-IN`. */
  readonly locale: string;
  /** IANA time zone in which instants become calendar dates and clock times: `Europe/London`, `Asia/Kolkata`. */
  readonly timeZone: string;
  /** The zone's short name as the bank says it ("GST"); when absent, screens derive one from `timeZone`. */
  readonly timeZoneLabel?: string;
  /** The home currency: amounts in it show the symbol; any other currency shows its ISO code (`USD 1,234.56`). */
  readonly currency: { readonly code: string; readonly symbol: string };
  /** `western` 1,234,567.89 · `indian` 12,34,567.89. Must agree with `locale` (a spec checks the presets). */
  readonly digitGrouping: 'western' | 'indian';
  /**
   * Abbreviated amounts on tiles and chart axes: `k-m-bn` (£48.2m), `K-M-B` (AED 48.2M, the GCC style in r.precision)
   * or `lakh-crore` (₹45.2 L, ₹1.25 Cr).
   */
  readonly shortForm: 'k-m-bn' | 'K-M-B' | 'lakh-crore';
  /**
   * How the home currency is shown (r.precision, integration 26 Nov 2026): `symbol` (₹, £ — the default) or `code`
   * (AED 1,234.56, as GCC banks show it). Any other currency always shows its ISO code.
   */
  readonly currencyDisplay?: 'symbol' | 'code';
  /** ISO currency → minor units (CA800MB.DECIMALS), overriding the library table (`WC_MINOR_UNITS`). */
  readonly minorUnits?: Readonly<Record<string, number>>;
  /**
   * First day of the financial year (month 1-12, day). `term` picks the wording of the date-range presets:
   * `taxYear` (UK: "This tax year") or `financialYear` (India: "This financial year").
   */
  readonly financialYear: { readonly startMonth: number; readonly startDay: number; readonly term: 'taxYear' | 'financialYear' };
  /** Every contract lives under this path: `/api/uk/v1`, `/api/pms/v1`. */
  readonly apiBasePath: string;
  /**
   * The record a user works on, as a text-key id: `wc.recordNoun.<id>.one|other` (`household`, `client`,
   * `account`). Components never hard-code the noun.
   */
  readonly recordNoun: string;
  /** Angular locale data for `locale` (`@angular/common/locales/<locale>`), registered by `provideWcMarket`. */
  readonly localeData?: unknown[];
  /**
   * Clock style for displayed times (PMS 7 Oct 2026, CR-ORD-04): `h12` (UK default: `5:30pm`, `9am`, `midday`)
   * or `h23` (India, catalogue 0.5 / D-003: `07:10`, `17:30`). Omitted = `h12`, so the UK is unchanged.
   */
  readonly hourCycle?: 'h12' | 'h23';
}

/**
 * A GCC entity (r.precision): en-AE number style with western grouping, K / M / B short forms, the currency shown as its
 * ISO code (AED 1,234.56), financial year from January. Used by the Insights demo's UAE profile and DIB.
 */
export function wcUaeMarket(product: { apiBasePath: string; recordNoun: string }): WcMarket {
  return {
    id: 'ae',
    locale: 'en-GB',
    timeZone: 'Asia/Dubai',
    currency: { code: 'AED', symbol: 'AED' },
    digitGrouping: 'western',
    shortForm: 'K-M-B',
    currencyDisplay: 'code',
    financialYear: { startMonth: 1, startDay: 1, term: 'financialYear' },
    apiBasePath: product.apiBasePath,
    recordNoun: product.recordNoun,
    localeData: localeEnGb,
    hourCycle: 'h23',
  };
}

/** The library default: WealthConnect UK, unchanged. */
export const WC_MARKET_UK: WcMarket = {
  id: 'uk',
  locale: 'en-GB',
  timeZone: 'Europe/London',
  currency: { code: 'GBP', symbol: '£' },
  digitGrouping: 'western',
  shortForm: 'k-m-bn',
  financialYear: { startMonth: 4, startDay: 6, term: 'taxYear' },
  apiBasePath: '/api/uk/v1',
  recordNoun: 'household',
  localeData: localeEnGb,
};

/**
 * India (D-003): en-IN, Asia/Kolkata, ₹, Indian grouping, lakh / crore, financial year 1 April - 31 March.
 * The API base path and the record noun belong to the product, not the region, so the application names them.
 */
export function wcIndiaMarket(product: { apiBasePath: string; recordNoun: string }): WcMarket {
  return {
    id: 'in',
    locale: 'en-IN',
    timeZone: 'Asia/Kolkata',
    currency: { code: 'INR', symbol: '₹' },
    digitGrouping: 'indian',
    shortForm: 'lakh-crore',
    financialYear: { startMonth: 4, startDay: 1, term: 'financialYear' },
    apiBasePath: product.apiBasePath,
    recordNoun: product.recordNoun,
    localeData: localeEnIn,
    hourCycle: 'h23',
  };
}

let active: WcMarket = WC_MARKET_UK;

/**
 * The market in force. The plain formatting functions read this (they are used outside templates and
 * injection contexts); components may inject `WC_MARKET`, which resolves to the same value.
 */
export function wcMarket(): WcMarket {
  return active;
}

/** Sets the market in force. `provideWcMarket` calls it; specs call it and `resetWcMarket()` afterwards. */
export function setWcMarket(market: WcMarket): void {
  if (market.localeData) {
    registerLocaleData(market.localeData, market.locale);
  }
  active = market;
}

/** Back to the library default (UK). For specs. */
export function resetWcMarket(): void {
  active = WC_MARKET_UK;
}

/** The market in force, for injection. Defaults to the active market (UK unless `provideWcMarket` ran). */
export const WC_MARKET = new InjectionToken<WcMarket>('WC_MARKET', { providedIn: 'root', factory: () => wcMarket() });

/**
 * Provides the application's market. Sets it at once (so module-level code and the first render already
 * format correctly) and again when the environment initialises (so a test bed that provides a market wins
 * over one set earlier in the same run). `provideWcCore` takes `LOCALE_ID` from it.
 */
export function provideWcMarket(market: WcMarket): EnvironmentProviders {
  setWcMarket(market);
  return makeEnvironmentProviders([
    { provide: WC_MARKET, useValue: market },
    provideEnvironmentInitializer(() => setWcMarket(market)),
  ]);
}

// --------------------------------------------------------------------------- shared formatting helpers
// Both formatting implementations (@wc/ui `format.ts`, @wc/core `format.ts`) use these, so the market
// rules exist once.

/**
 * A clock time in the market's style (CR-ORD-04): `h23` → `07:10`, `00:15`; `h12` → `5:30pm`, `9am`, `midday`,
 * `midnight` (16.2). Both formatting implementations call this, so the rule exists once.
 */
export function wcClockText(h: number, min: number, market: WcMarket = active): string {
  if (market.hourCycle === 'h23') {
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }
  if (min === 0 && h === 12) {
    return 'midday'; // i18n-ok: UK 16.2 clock wording, part of the formatted value
  }
  if (min === 0 && h === 0) {
    return 'midnight'; // i18n-ok: UK 16.2 clock wording, part of the formatted value
  }
  const suffix = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return min === 0 ? `${h12}${suffix}` : `${h12}:${String(min).padStart(2, '0')}${suffix}`;
}

/**
 * Splits a decimal string exactly (no float arithmetic): `'-1250.5'` → `{ negative, int: '1250', frac: '50' }` at
 * `dp` places, rounding half away from zero on the digits. Null when the string is not a plain decimal. Used for
 * money carried as a decimal string (contract `Money.amount`, CR-T2) by both formatting implementations.
 */
export function wcDecimalParts(amount: string, dp: number): { negative: boolean; int: string; frac: string } | null {
  const m = /^\s*([+-])?(\d+)(?:\.(\d+))?\s*$/.exec(amount);
  if (!m) return null;
  const negative = m[1] === '-';
  let intPart = m[2].replace(/^0+(?=\d)/, '');
  let frac = (m[3] ?? '').padEnd(dp + 1, '0');
  const roundDigit = Number(frac[dp] ?? '0');
  frac = frac.slice(0, dp);
  if (roundDigit >= 5) {
    const joined = (intPart + frac).split('').map(Number);
    let i = joined.length - 1;
    while (i >= 0) {
      if (joined[i] === 9) {
        joined[i] = 0;
        i--;
      } else {
        joined[i]++;
        break;
      }
    }
    let s = joined.join('');
    if (i < 0) s = '1' + s;
    intPart = s.slice(0, s.length - dp) || '0';
    frac = dp ? s.slice(s.length - dp) : '';
  }
  const isZero = /^0*$/.test(intPart) && /^0*$/.test(frac);
  return { negative: negative && !isZero, int: intPart, frac };
}

/** U+00A0: keeps "₹4.52 L" on one line in tiles and axes. */
export const WC_NBSP = ' ';

/** `£` / `₹` for the home currency; any other currency shows its ISO code and a space (`USD `). */
export function wcCurrencyPrefix(currency: string | undefined, market: WcMarket = active): string {
  const code = currency ?? market.currency.code;
  return code === market.currency.code && market.currencyDisplay !== 'code' ? market.currency.symbol : `${code} `;
}

/** ISO 4217 minor units the platform meets (CA800MB.DECIMALS, r.precision); a market may override (`minorUnits`). */
export const WC_MINOR_UNITS: Readonly<Record<string, number>> = { INR: 2, AED: 2, USD: 2, SAR: 2, EUR: 2, GBP: 2, SGD: 2, MYR: 2, QAR: 2, OMR: 3, BHD: 3, KWD: 3, JPY: 0 };

/** The minor units of a currency (2 when unknown). */
export function wcMinorUnits(currency: string | null | undefined, market: WcMarket = active): number {
  const code = currency ?? market.currency.code;
  return market.minorUnits?.[code] ?? WC_MINOR_UNITS[code] ?? 2;
}

/** The symbol alone for an input affix: `£`, `₹`, or the ISO code. */
export function wcCurrencySymbol(currency: string | undefined, market: WcMarket = active): string {
  return wcCurrencyPrefix(currency, market).trim();
}

/** Groups a string of integer digits exactly (no float): western `1,234,567`, indian `12,34,567`. */
export function wcGroupDigits(digits: string, market: WcMarket = active): string {
  if (market.digitGrouping === 'indian' && digits.length > 3) {
    const head = digits.slice(0, -3);
    const tail = digits.slice(-3);
    return `${head.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${tail}`;
  }
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

const numberFormats = new Map<string, Intl.NumberFormat>();

/** A cached `Intl.NumberFormat` for the market's locale with fixed decimals and grouping. */
export function wcNumberFormat(decimals: number, market: WcMarket = active): Intl.NumberFormat {
  // The person's digits (display-locale.ts): Western by default, Arabic-Indic when chosen; grouping stays the market's.
  const nu = wcNumberingSystem();
  const key = `${market.locale}|${decimals}|${nu}`;
  let f = numberFormats.get(key);
  if (!f) {
    f = new Intl.NumberFormat(`${market.locale}-u-nu-${nu}`, { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: true });
    numberFormats.set(key, f);
  }
  return f;
}

/** Half away from zero, guarding binary noise (1.005 * 100 = 100.49999999999999). */
function roundHalfAway(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return (Math.sign(value) || 1) * (Math.floor(Math.abs(value) * f + 0.5 + 1e-9) / f);
}

function trimTrailingZeros(text: string): string {
  return text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text;
}

/**
 * The lakh / crore short form of a non-negative amount, without sign or symbol (D-003):
 * - below 1 lakh (1,00,000) the whole amount with Indian grouping: `99,999`;
 * - 1 lakh to below 1 crore in lakh: `4.52 L`, `45.2 L`;
 * - 1 crore to below 1,000 crore in crore: `1.25 Cr`, `12.5 Cr`, `125 Cr`;
 * - 1,000 crore and above in whole crore with Indian grouping: `1,250 Cr`, `1,25,000 Cr`.
 * Precision: three significant figures (so at most two decimals), half away from zero, trailing zeros
 * dropped (`4.5 L`, not `4.50 L`); a value that rounds up to the next unit is shown in it (99.996 L → 1 Cr).
 * The unit follows a no-break space.
 */
export function wcIndianShortBody(abs: number, market: WcMarket = active): string {
  const sig3 = (v: number) => {
    const dp = v >= 100 ? 0 : v >= 10 ? 1 : 2;
    return roundHalfAway(v, dp);
  };
  if (abs < 1e5) {
    return wcGroupDigits(String(roundHalfAway(abs, 0)), { ...market, digitGrouping: 'indian' });
  }
  if (abs < 1e7) {
    const lakh = sig3(abs / 1e5);
    if (lakh < 100) {
      return `${trimTrailingZeros(lakh.toFixed(2))}${WC_NBSP}L`;
    }
  }
  const crore = abs / 1e7;
  if (crore >= 1000 || sig3(crore) >= 1000) {
    return `${wcGroupDigits(String(roundHalfAway(crore, 0)), { ...market, digitGrouping: 'indian' })}${WC_NBSP}Cr`;
  }
  return `${trimTrailingZeros(sig3(crore).toFixed(2))}${WC_NBSP}Cr`;
}

// --------------------------------------------------------------------------- calendar parts in the market's time zone

export interface WcZonedParts {
  y: number;
  /** 1-12 */
  m: number;
  d: number;
  h: number;
  min: number;
  /** 0 = Sunday */
  weekday: number;
}

const partsFormats = new Map<string, Intl.DateTimeFormat>();
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** The calendar date and clock time of an instant in the market's time zone. */
export function wcZonedParts(date: Date, market: WcMarket = active): WcZonedParts {
  let f = partsFormats.get(market.timeZone);
  if (!f) {
    // en-GB is only the parts vocabulary (numeric parts, English weekday abbreviations); the zone is the market's.
    f = new Intl.DateTimeFormat('en-GB', {
      timeZone: market.timeZone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      weekday: 'short',
      hourCycle: 'h23',
    });
    partsFormats.set(market.timeZone, f);
  }
  const p: Record<string, string> = {};
  for (const part of f.formatToParts(date)) {
    p[part.type] = part.value;
  }
  return {
    y: Number(p['year']),
    m: Number(p['month']),
    d: Number(p['day']),
    h: Number(p['hour']) % 24,
    min: Number(p['minute']),
    weekday: WEEKDAY_SHORT.indexOf(p['weekday']),
  };
}

// --------------------------------------------------------------------------- financial year

export interface WcFinancialYear {
  /** Calendar year in which the financial year starts: 2026 for FY 2026-27. */
  startYear: number;
  /** ISO calendar dates, inclusive: `2026-04-01` … `2027-03-31` (India). */
  start: string;
  end: string;
  /** `FY 2026-27`. */
  label: string;
}

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/**
 * The financial year containing a date (India: 1 April - 31 March; UK library default: 6 April - 5 April).
 * A `yyyy-MM-dd` string is a calendar date; a `Date` or ISO date-time is an instant, read in the market's
 * time zone. Returns null for a missing or invalid value.
 */
export function wcFinancialYear(value: Date | string | null | undefined, market: WcMarket = active): WcFinancialYear | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  let y: number;
  let m: number;
  let d: number;
  const dateOnly = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  if (dateOnly) {
    [y, m, d] = [Number(dateOnly[1]), Number(dateOnly[2]), Number(dateOnly[3])];
  } else {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) {
      return null;
    }
    ({ y, m, d } = wcZonedParts(date, market));
  }
  const { startMonth, startDay } = market.financialYear;
  const beforeStart = m < startMonth || (m === startMonth && d < startDay);
  const startYear = beforeStart ? y - 1 : y;
  // The day before the next start: Date.UTC normalises day 0 to the last day of the previous month.
  const endDate = new Date(Date.UTC(startYear + 1, startMonth - 1, startDay - 1));
  return {
    startYear,
    start: iso(startYear, startMonth, startDay),
    end: iso(endDate.getUTCFullYear(), endDate.getUTCMonth() + 1, endDate.getUTCDate()),
    label: `FY ${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`, // i18n-ok: the financial-year format token (D-003), not prose
  };
}
