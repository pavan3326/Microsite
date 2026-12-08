/**
 * The person's display preferences, as opposed to the entity's market (`market.ts`): the UI language and its
 * direction, the digits numbers are written in, and whether dates also show the Islamic (Hijri) calendar.
 * eMACH Insights, 26 Nov 2026: Arabic and right-to-left.
 *
 * - Language and direction follow the UI text language (`en-GB`, `ar`). Month names follow it too ("25 نوفمبر 2026").
 * - Numbers stay Western digits (0-9) by default, as GCC banks commonly display them, even in Arabic; `numerals:
 *   'arab'` switches every formatter to Arabic-Indic digits (٠-٩). Grouping and decimals still follow the market.
 * - `hijri: true` adds the Umm al-Qura date as SECONDARY text beside a Gregorian date (`formatHijri`), never instead.
 *
 * Module state (like the market), set once at start-up by the application's locale service; formatters read it.
 */
export type WcUiLang = 'en-GB' | 'ar';
export type WcNumerals = 'latn' | 'arab';

export interface WcDisplayLocale {
  readonly lang: WcUiLang;
  readonly numerals: WcNumerals;
  readonly hijri: boolean;
}

export const WC_DISPLAY_LOCALE_DEFAULT: WcDisplayLocale = { lang: 'en-GB', numerals: 'latn', hijri: false };

const RTL = new Set(['ar', 'he', 'fa', 'ur']);

let active: WcDisplayLocale = WC_DISPLAY_LOCALE_DEFAULT;
const listeners = new Set<() => void>();

export function wcDisplayLocale(): WcDisplayLocale {
  return active;
}

export function setWcDisplayLocale(next: Partial<WcDisplayLocale>): void {
  active = { ...active, ...next };
  listeners.forEach((l) => l());
}

export function resetWcDisplayLocale(): void {
  active = WC_DISPLAY_LOCALE_DEFAULT;
  listeners.forEach((l) => l());
}

/** Called when the display locale changes (formatter caches drop their entries). */
export function onWcDisplayLocaleChange(fn: () => void): void {
  listeners.add(fn);
}

/** `rtl` for a right-to-left language (`ar`, `ar-AE`, `he` …), else `ltr`. */
export function wcDirOf(lang: string): 'rtl' | 'ltr' {
  return RTL.has(lang.toLowerCase().split('-')[0]) ? 'rtl' : 'ltr';
}

/** The Unicode numbering-system extension for the digits in force (`-u-nu-latn`). */
export function wcNumberingSystem(): WcNumerals {
  return active.numerals;
}

const monthCache = new Map<string, string[]>();

/** Month names in the UI language (null = the formatter's English tables). `short` = abbreviated. */
export function wcMonthNames(short: boolean): string[] | null {
  if (active.lang === 'en-GB') return null;
  const key = `${active.lang}|${short}`;
  let m = monthCache.get(key);
  if (!m) {
    const f = new Intl.DateTimeFormat(`${active.lang}-u-nu-latn`, { month: short ? 'short' : 'long', timeZone: 'UTC' });
    m = Array.from({ length: 12 }, (_, i) => f.format(new Date(Date.UTC(2026, i, 15))));
    monthCache.set(key, m);
  }
  return m;
}

/** Western digits → Arabic-Indic when `numerals` is `arab` (for text the formatters assemble themselves). */
export function wcDigits(text: string): string {
  return active.numerals === 'arab' ? text.replace(/[0-9]/g, (d) => String.fromCharCode(0x0660 + Number(d))) : text;
}

/**
 * The Islamic (Umm al-Qura) date for a calendar date, in the UI language, with the digits in force:
 * `formatHijri('2026-11-25')` → "15 Jumada II 1448 AH" (English) / "15 جمادى الآخرة 1448 هـ" (Arabic). `—` if invalid.
 * Calendar date strings are read as dates (noon UTC), never shifted by the time zone.
 */
export function formatHijri(input: Date | string | null | undefined, lang: string = active.lang): string {
  if (input === null || input === undefined || input === '') return '—';
  const m = typeof input === 'string' ? /^(\d{4})-(\d{2})-(\d{2})/.exec(input) : null;
  const date = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12)) : input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '—';
  const base = lang.toLowerCase().startsWith('ar') ? 'ar-SA' : 'en-GB';
  try {
    return new Intl.DateTimeFormat(`${base}-u-ca-islamic-umalqura-nu-${active.numerals}`, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
  } catch {
    return '—';
  }
}

/**
 * A figure as an isolated left-to-right run when the UI is right to left (U+2066 … U+2069): amounts, percentages and
 * Latin-month dates keep their order inside Arabic text. Unchanged in a left-to-right UI.
 */
export function wcIsolate(text: string): string {
  return wcDirOf(active.lang) === 'rtl' && text ? `\u2066${text}\u2069` : text;
}
