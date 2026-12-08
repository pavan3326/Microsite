import { financialYearStart, wcDefaultPresets } from '../forms/date-range';
import { formatDate, formatDateTime, formatFinancialYear, formatMoney, formatMoneyShort, formatNumber } from './format';
import {
  WC_MARKET_UK,
  WcMarket,
  resetWcMarket,
  setWcMarket,
  wcCurrencySymbol,
  wcFinancialYear,
  wcGroupDigits,
  wcIndiaMarket,
  wcMarket,
} from './market';
import { parseMoney, penceToGrouped } from './parse';

/** D-003: the India market as the PMS apps provide it. */
const INDIA: WcMarket = wcIndiaMarket({ apiBasePath: '/api/pms/v1', recordNoun: 'client' });
const NBSP = ' ';
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

describe('market configuration (D-003)', () => {
  afterEach(() => resetWcMarket());

  describe('India: en-IN, Asia/Kolkata, ₹, lakh / crore', () => {
    beforeEach(() => setWcMarket(INDIA));

    it('shows amounts below 1 lakh in full', () => {
      expect(formatMoneyShort(99_999)).toBe('₹99,999');
      expect(formatMoney(99_999, { variant: 'short' })).toBe('₹99,999');
    });

    it('shows lakh amounts with three significant figures', () => {
      expect(formatMoneyShort(4_52_000)).toBe(`₹4.52${NBSP}L`);
      expect(formatMoneyShort(45_20_000)).toBe(`₹45.2${NBSP}L`);
      expect(formatMoneyShort(1_00_000)).toBe(`₹1${NBSP}L`);
      expect(formatMoneyShort(4_50_000)).toBe(`₹4.5${NBSP}L`);
    });

    it('shows crore amounts, and whole crore with Indian grouping from 1,000 crore', () => {
      // 1,25,00,000 = 1.25 crore; 1.25e10 = 1,250,00,00,000 = 1,250 crore; 1.25e12 = 1,25,000 crore.
      expect(formatMoneyShort(1_25_00_000)).toBe(`₹1.25${NBSP}Cr`);
      expect(formatMoneyShort(1.25e8)).toBe(`₹12.5${NBSP}Cr`);
      expect(formatMoneyShort(1.25e9)).toBe(`₹125${NBSP}Cr`);
      expect(formatMoneyShort(1.25e10)).toBe(`₹1,250${NBSP}Cr`);
      expect(formatMoneyShort(1.25e12)).toBe(`₹1,25,000${NBSP}Cr`);
    });

    it('moves a value that rounds up into the next unit', () => {
      expect(formatMoneyShort(99_99_600)).toBe(`₹1${NBSP}Cr`);
    });

    it('keeps the true minus sign and the em dash', () => {
      expect(formatMoneyShort(-4_52_000)).toBe(`−₹4.52${NBSP}L`);
      expect(formatMoney(-1250)).toBe('−₹1,250.00');
      expect(formatMoneyShort(null)).toBe('—');
      expect(formatMoney(undefined)).toBe('—');
      expect(formatNumber(null)).toBe('—');
    });

    it('groups digits the Indian way (via Intl en-IN)', () => {
      expect(formatNumber(1234567.89, 2)).toBe('12,34,567.89');
      expect(formatMoney(1234567.89)).toBe('₹12,34,567.89');
      expect(formatMoney(123456789)).toBe('₹12,34,56,789.00');
      expect(wcGroupDigits('123456789')).toBe('12,34,56,789');
      // The exact string grouping and Intl en-IN agree.
      for (const n of [1, 12, 123, 1234, 12345, 123456, 1234567, 12345678, 123456789, 1234567890]) {
        expect(wcGroupDigits(String(n))).toBe(new Intl.NumberFormat('en-IN').format(n));
      }
    });

    it('shows another currency by its code', () => {
      expect(formatMoney(1200, { currency: 'USD' })).toBe('USD 1,200.00');
      expect(wcCurrencySymbol(undefined)).toBe('₹');
    });

    it('reads dates in Asia/Kolkata: 18:45 UTC on 5 Oct is 6 Oct 2026 in India', () => {
      expect(formatDate('2026-10-05T18:45:00Z')).toBe('6 Oct 2026');
      expect(formatDateTime('2026-10-05T18:45:00Z')).toBe('6 Oct 2026, 00:15');
      expect(formatDate('2026-10-06')).toBe('6 Oct 2026');
    });

    it('labels the financial year 1 April - 31 March', () => {
      expect(formatFinancialYear('2027-01-15')).toBe('FY 2026-27');
      expect(formatFinancialYear('2026-04-01')).toBe('FY 2026-27');
      expect(formatFinancialYear('2026-03-31')).toBe('FY 2025-26');
      expect(wcFinancialYear('2027-01-15')).toEqual({ startYear: 2026, start: '2026-04-01', end: '2027-03-31', label: 'FY 2026-27' });
      // 19:00 UTC on 31 March is 00:30 on 1 April in India: the new financial year.
      expect(formatFinancialYear('2026-03-31T19:00:00Z')).toBe('FY 2026-27');
      expect(formatFinancialYear(null)).toBe('—');
    });

    it('gives the date-range presets the financial year', () => {
      const presets = wcDefaultPresets();
      expect(presets.slice(0, 3).map((p) => p.id)).toEqual(['this-financial-year', 'last-financial-year', 'financial-year-to-date']);
      expect(presets[0].label).toBe('wc.dateRange.preset.thisFinancialYear');
      const r = presets[0].range(new Date(2027, 0, 15));
      expect([iso(r.start), iso(r.end)]).toEqual(['2026-04-01', '2027-03-31']);
      expect(financialYearStart(new Date(2026, 2, 31))).toBe(2025);
    });

    it('reads typed rupees, Indian grouping included, and groups them back', () => {
      expect(parseMoney('₹12,34,567').pence).toBe(123456700);
      expect(parseMoney('12,34,567.50').pence).toBe(123456750);
      expect(penceToGrouped(123456750)).toBe('12,34,567.50');
    });
  });

  describe('UK library default (unchanged for WealthConnect)', () => {
    it('is the default market', () => {
      expect(wcMarket()).toBe(WC_MARKET_UK);
      expect(wcMarket().apiBasePath).toBe('/api/uk/v1');
    });

    it('still shows £ and k / m / bn', () => {
      expect(formatMoney(1234567.89)).toBe('£1,234,567.89');
      expect(formatMoneyShort(48_213_907)).toBe('£48.2m');
      expect(formatMoneyShort(845_000)).toBe('£845k');
      expect(formatMoneyShort(2_100_000_000)).toBe('£2.1bn');
      expect(formatMoneyShort(-452_000)).toBe('−£452k');
      expect(formatNumber(1234567.89, 2)).toBe('1,234,567.89');
    });

    it('still reads dates in Europe/London and keeps the 6 April tax year', () => {
      expect(formatDate('2026-10-05T18:45:00Z')).toBe('5 Oct 2026');
      expect(formatFinancialYear('2027-01-15')).toBe('FY 2026-27');
      expect(formatFinancialYear('2026-04-05')).toBe('FY 2025-26');
      expect(wcDefaultPresets()[0].id).toBe('this-tax-year');
    });

    it('returns to the UK after an India run', () => {
      setWcMarket(INDIA);
      expect(formatMoneyShort(4_52_000)).toBe(`₹4.52${NBSP}L`);
      resetWcMarket();
      expect(formatMoneyShort(452_000)).toBe('£452k');
    });
  });
});
