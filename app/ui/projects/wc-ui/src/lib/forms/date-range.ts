import { WC_MARKET_UK, WcMarket, wcMarket } from '../format/market';

/** A date range; `preset` names the preset that produced it (03 B9.27). */
export interface WcDateRange {
  start: Date | null;
  end: Date | null;
  preset?: string;
}

export interface WcRangePreset {
  id: string;
  /** The preset's text, or a text key (the UK defaults use keys `wc.dateRange.preset.*`). */
  label: string;
  range: (today: Date) => { start: Date; end: Date };
}

const d = (y: number, m: number, day: number) => new Date(y, m, day);

/** Start year of the UK tax year containing `today` (the tax year starts on 6 April). */
export function taxYearStart(today: Date): number {
  return financialYearStart(today, WC_MARKET_UK);
}

/**
 * Start year of the market's financial year containing `today` (D-003: India 1 April, UK tax year 6 April).
 * `today` is a local calendar date (callers pass the business date in the market's time zone).
 */
export function financialYearStart(today: Date, market: WcMarket = wcMarket()): number {
  const y = today.getFullYear();
  const start = d(y, market.financialYear.startMonth - 1, market.financialYear.startDay);
  return today >= start ? y : y - 1;
}

function startOfDay(t: Date): Date {
  return d(t.getFullYear(), t.getMonth(), t.getDate());
}

/**
 * The default presets for a market (03 B9.27, D-003), computed from `today` (callers pass the business date
 * in the market's time zone). The first three follow the market's financial year: "This tax year" … for
 * the UK default (6 April - 5 April), "This financial year" … for India (1 April - 31 March).
 */
export function wcDefaultPresets(market: WcMarket = wcMarket()): WcRangePreset[] {
  const { startMonth, startDay, term } = market.financialYear;
  const ids = term === 'taxYear' ? ['this-tax-year', 'last-tax-year', 'tax-year-to-date'] : ['this-financial-year', 'last-financial-year', 'financial-year-to-date'];
  const keys =
    term === 'taxYear'
      ? ['wc.dateRange.preset.thisTaxYear', 'wc.dateRange.preset.lastTaxYear', 'wc.dateRange.preset.taxYearToDate']
      : ['wc.dateRange.preset.thisFinancialYear', 'wc.dateRange.preset.lastFinancialYear', 'wc.dateRange.preset.financialYearToDate'];
  const fyStart = (y: number) => d(y, startMonth - 1, startDay);
  const fyEnd = (y: number) => d(y + 1, startMonth - 1, startDay - 1);
  return [
    { id: ids[0], label: keys[0], range: (t) => ({ start: fyStart(financialYearStart(t, market)), end: fyEnd(financialYearStart(t, market)) }) },
    {
      id: ids[1],
      label: keys[1],
      range: (t) => ({ start: fyStart(financialYearStart(t, market) - 1), end: fyEnd(financialYearStart(t, market) - 1) }),
    },
    { id: ids[2], label: keys[2], range: (t) => ({ start: fyStart(financialYearStart(t, market)), end: startOfDay(t) }) },
    ...COMMON_PRESETS,
  ];
}

const COMMON_PRESETS: WcRangePreset[] = [
  {
    id: 'this-month',
    label: 'wc.dateRange.preset.thisMonth',
    range: (t) => ({ start: d(t.getFullYear(), t.getMonth(), 1), end: d(t.getFullYear(), t.getMonth() + 1, 0) }),
  },
  {
    id: 'last-month',
    label: 'wc.dateRange.preset.lastMonth',
    range: (t) => ({ start: d(t.getFullYear(), t.getMonth() - 1, 1), end: d(t.getFullYear(), t.getMonth(), 0) }),
  },
  {
    id: 'last-3-months',
    label: 'wc.dateRange.preset.last3Months',
    range: (t) => ({ start: d(t.getFullYear(), t.getMonth() - 3, t.getDate() + 1), end: startOfDay(t) }),
  },
  {
    id: 'last-12-months',
    label: 'wc.dateRange.preset.last12Months',
    range: (t) => ({ start: d(t.getFullYear() - 1, t.getMonth(), t.getDate() + 1), end: startOfDay(t) }),
  },
  {
    id: 'calendar-year-to-date',
    label: 'wc.dateRange.preset.calendarYearToDate',
    range: (t) => ({ start: d(t.getFullYear(), 0, 1), end: startOfDay(t) }),
  },
];

/** The UK presets (the library default), kept under their WealthConnect name. */
export const UK_DEFAULT_PRESETS: WcRangePreset[] = wcDefaultPresets(WC_MARKET_UK);
