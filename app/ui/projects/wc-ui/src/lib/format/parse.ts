import { wcGroupDigits, wcMarket } from './market';

/**
 * Parsing of typed numeric input (03 B4.5, B9.21, B9.22; 04 FM-06, FM-08).
 * Money is parsed with string arithmetic into integer pence, so no floating-point error.
 */

export interface WcMoneyParse {
  /** Integer pence, or null when the text is empty or not a number. */
  pence: number | null;
  /** True when the text could not be read as money. */
  invalid: boolean;
  /** True when more than 2 decimal places were typed and the value was rounded. */
  rounded: boolean;
  /** True when the value is negative. */
  negative: boolean;
}

const EMPTY: WcMoneyParse = { pence: null, invalid: false, rounded: false, negative: false };

/**
 * Parse typed money: accepts digits, one decimal point, commas as grouping separators in either style
 * (western 1,234,567 or Indian 12,34,567), spaces, a leading currency symbol ("£", "₹", or the market's)
 * and a leading minus (or U+2212). Never accepts "k", "m", "L" or "Cr" shorthand.
 * Examples: "1,234.5" -> 123450; "£1 234.567" -> 123457 (rounded); "₹12,34,567" -> 123456700; "-12" -> -1200.
 */
export function parseMoney(text: string | null | undefined, options: { allowNegative?: boolean } = {}): WcMoneyParse {
  const raw = (text ?? '').trim();
  if (raw === '') {
    return EMPTY;
  }
  let s = raw.replace(/\u2212/g, '-').replace(/[\s\u00A0]/g, '');
  let negative = false;
  if (s.startsWith('-')) {
    negative = true;
    s = s.slice(1);
  }
  for (const sym of ['\u00A3', '\u20B9', wcMarket().currency.symbol]) {
    if (sym && s.startsWith(sym)) {
      s = s.slice(sym.length);
      break;
    }
  }
  if (s.startsWith('-') && !negative) {
    negative = true;
    s = s.slice(1);
  }
  // Commas are only grouping separators: strip them, but reject a comma after the decimal point.
  const dot = s.indexOf('.');
  if (dot >= 0 && s.indexOf(',', dot) >= 0) {
    return { ...EMPTY, invalid: true };
  }
  s = s.replace(/,/g, '');
  if (!/^\d*(\.\d*)?$/.test(s) || s === '' || s === '.') {
    return { ...EMPTY, invalid: true };
  }
  if (negative && !options.allowNegative) {
    return { ...EMPTY, invalid: true, negative: true };
  }
  const [intPart, fracPart = ''] = s.split('.');
  const whole = intPart === '' ? 0 : Number(intPart);
  const firstTwo = (fracPart + '00').slice(0, 2);
  let pence = whole * 100 + Number(firstTwo);
  const rest = fracPart.slice(2);
  const rounded = /[1-9]/.test(rest);
  if (rest.length > 0 && Number(rest[0]) >= 5) {
    pence += 1; // half away from zero on the magnitude
  }
  if (!Number.isSafeInteger(pence)) {
    return { ...EMPTY, invalid: true };
  }
  return { pence: negative && pence !== 0 ? -pence : pence, invalid: false, rounded, negative };
}

/** Pence to the editable text shown while focused: 123450 -> "1234.50". */
export function penceToPlain(pence: number | null): string {
  if (pence === null) {
    return '';
  }
  const neg = pence < 0;
  const abs = Math.abs(pence);
  const pounds = Math.floor(abs / 100);
  const p = String(abs % 100).padStart(2, '0');
  return `${neg ? '-' : ''}${pounds}.${p}`;
}

/** Minor units to the blurred display text in the market's grouping (no symbol): 123450 -> "1,234.50"; India 123456700 -> "12,34,567.00". */
export function penceToGrouped(pence: number | null, wholePounds = false): string {
  if (pence === null) {
    return '';
  }
  const neg = pence < 0;
  const abs = Math.abs(pence);
  const pounds = Math.floor(abs / 100);
  const grouped = wcGroupDigits(pounds.toString());
  const body = wholePounds ? grouped : `${grouped}.${String(abs % 100).padStart(2, '0')}`;
  return `${neg ? '\u2212' : ''}${body}`;
}

export interface WcNumberParse {
  value: number | null;
  invalid: boolean;
}

/**
 * Parse a typed number (English-locale rules in both markets: commas are grouping, western or Indian, and
 * are stripped; one decimal point; optional minus).
 * `decimals` caps the precision (extra digits round half away from zero).
 */
export function parseNumber(
  text: string | null | undefined,
  options: { decimals?: number; allowNegative?: boolean } = {},
): WcNumberParse {
  const raw = (text ?? '').trim();
  if (raw === '') {
    return { value: null, invalid: false };
  }
  let s = raw.replace(/\u2212/g, '-').replace(/[\s\u00A0,]/g, '').replace(/%$/, '');
  let negative = false;
  if (s.startsWith('-')) {
    negative = true;
    s = s.slice(1);
  }
  if (!/^\d*(\.\d*)?$/.test(s) || s === '' || s === '.') {
    return { value: null, invalid: true };
  }
  if (negative && options.allowNegative === false) {
    return { value: null, invalid: true };
  }
  const decimals = options.decimals ?? 0;
  const [intPart, fracPart = ''] = s.split('.');
  if (decimals === 0 && /[1-9]/.test(fracPart)) {
    return { value: null, invalid: true };
  }
  const f = 10 ** decimals;
  const kept = (fracPart + '0'.repeat(decimals)).slice(0, decimals);
  let scaled = Number(intPart || '0') * f + Number(kept || '0');
  const rest = fracPart.slice(decimals);
  if (rest.length > 0 && Number(rest[0]) >= 5) {
    scaled += 1;
  }
  const value = scaled / f;
  return { value: negative && value !== 0 ? -value : value, invalid: false };
}

/** Strip every character that cannot appear in a typed number (used on input for number fields). */
export function sanitiseNumeric(text: string, allowDecimal: boolean, allowNegative: boolean): string {
  let pattern = '0-9,';
  if (allowDecimal) {
    pattern += '.';
  }
  if (allowNegative) {
    pattern += '\\-\u2212';
  }
  return text.replace(new RegExp(`[^${pattern}\\s]`, 'g'), '');
}
