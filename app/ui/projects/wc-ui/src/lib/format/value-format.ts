import { wcIsolate } from './display-locale';
import { WC_DASH, WC_MINUS, formatMoneyShort } from './format';
import { type WcMarket, wcCurrencyPrefix, wcDecimalParts, wcGroupDigits, wcMarket, wcMinorUnits } from './market';

export { WC_MINOR_UNITS, wcMinorUnits } from './market';

/**
 * One formatter for every displayed figure, by its KIND (r.precision in the semantic catalogue, integration 26 Nov 2026):
 *
 * | kind | decimals |
 * |---|---|
 * | amount | the currency's minor units (INR / AED / USD / SAR 2; OMR / BHD / KWD 3; JPY 0), shown with the value's currency |
 * | price (price / NAV) | the security's precision when known (2–6), else mutual-fund NAV 4, equity / ETF 2, bond 4, alternatives 4 |
 * | units | the security's precision when known (1–6), else mutual-fund 3 in India / 4 elsewhere, equity 0, bonds 2, alternatives 4 |
 * | fx_rate | 4, or 6 when the rate is below 0.1 |
 * | pct | 1 (input is a fraction: 0.2941 = 29.4%) |
 * | bps · count · days | 0 |
 *
 * Grouping follows the market (Indian 12,34,567 only for en-IN; western elsewhere). Short forms (`short: true`: ₹4.52 L,
 * AED 1.2M) are for KPI tiles and chart axes only; tables, exports and regulatory output use full figures. Decimal
 * strings (the contract's amounts) are formatted from their digits, never through a float.
 */
export type WcValueKind = 'amount' | 'price' | 'units' | 'fx_rate' | 'pct' | 'bps' | 'count' | 'days';
export type WcAssetClass = 'mutual_fund' | 'equity' | 'bond' | 'alternative' | 'other';

export interface WcValueOptions {
  /** ISO currency of an amount (or of a price); the market's local currency when absent. */
  readonly currency?: string | null;
  /** The security's own precision (NAV_PRECISION / UNITPREC); used when it lies in the sane range. */
  readonly precision?: number | null;
  readonly assetClass?: WcAssetClass | null;
  /** Abbreviated (tiles and axes only). */
  readonly short?: boolean;
  /** "+" on positive values (changes). */
  readonly signed?: boolean;
}

/** The decimals a kind takes (r.precision). */
export function wcDecimalsFor(kind: WcValueKind, value: number, opts: WcValueOptions = {}, market: WcMarket = wcMarket()): number {
  const p = opts.precision;
  switch (kind) {
    case 'amount':
      return wcMinorUnits(opts.currency ?? market.currency.code, market);
    case 'price':
      if (p !== null && p !== undefined && p >= 2 && p <= 6) return p;
      return opts.assetClass === 'equity' ? 2 : 4;
    case 'units':
      if (p !== null && p !== undefined && p >= 1 && p <= 6) return p;
      if (opts.assetClass === 'equity') return 0;
      if (opts.assetClass === 'bond') return 2;
      if (opts.assetClass === 'mutual_fund') return market.digitGrouping === 'indian' ? 3 : 4;
      return 4;
    case 'fx_rate':
      return Math.abs(value) < 0.1 && value !== 0 ? 6 : 4;
    case 'pct':
      return 1;
    default:
      return 0;
  }
}

function numberText(raw: string | number, dp: number, market: WcMarket): { negative: boolean; body: string; zero: boolean } | null {
  const s = typeof raw === 'number' ? (Number.isFinite(raw) ? raw.toFixed(Math.min(20, dp + 2)) : '') : raw.trim();
  const parts = wcDecimalParts(s, dp);
  if (!parts) return null;
  const body = wcGroupDigits(parts.int, market) + (dp ? `.${parts.frac}` : '');
  return { negative: parts.negative, body, zero: /^0*$/.test(parts.int + parts.frac) };
}

/** A value by its kind, as text. Null, undefined, empty or non-numeric → "—" (never 0). */
function formatValue__raw(value: string | number | null | undefined, kind: WcValueKind, opts: WcValueOptions = {}, market: WcMarket = wcMarket()): string {
  if (value === null || value === undefined || value === '') return WC_DASH;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return WC_DASH;
  if (kind === 'amount' && opts.short) return formatMoneyShort(n, opts.currency ?? undefined, market);
  const scaled = kind === 'pct' ? n * 100 : n;
  const dp = wcDecimalsFor(kind, scaled, opts, market);
  const t = numberText(kind === 'pct' ? scaled : value, dp, market);
  if (!t) return WC_DASH;
  const sign = t.negative && !t.zero ? WC_MINUS : opts.signed && !t.zero && n > 0 ? '+' : '';
  switch (kind) {
    case 'amount':
      return `${sign}${wcCurrencyPrefix(opts.currency ?? undefined, market)}${t.body}`;
    case 'pct':
      return `${sign}${t.body}%`;
    case 'bps':
      return `${sign}${t.body} bps`; // i18n-ok: unit symbol
    default:
      return `${sign}${t.body}`;
  }
}

/** The raw number for an export cell (full precision, no grouping or symbol); null when missing. */
export function exportNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

// Right-to-left UI (26 Nov 2026): every figure is an isolated left-to-right run (wcIsolate), so "₹3,259 Cr" never
// reorders to "Cr ₹3,259" inside Arabic text. A no-op in a left-to-right UI.
export function formatValue(...args: Parameters<typeof formatValue__raw>): string {
  return wcIsolate(formatValue__raw(...args));
}
