import { formatMoney, formatMoneyShort } from './format';
import { resetWcMarket, setWcMarket, wcIndiaMarket, wcUaeMarket } from './market';
import { formatValue, wcDecimalsFor } from './value-format';

/** r.precision (integration 26 Nov 2026): one formatter, by kind, per region and currency. */
const IN = wcIndiaMarket({ apiBasePath: '/api/insights/v1', recordNoun: 'client' });
const AE = wcUaeMarket({ apiBasePath: '/api/insights/v1', recordNoun: 'client' });

describe('formatValue (r.precision)', () => {
  afterEach(() => resetWcMarket());

  it('formats amounts in the currency of the value with its minor units and the region grouping', () => {
    expect(formatValue('1234567.5', 'amount', { currency: 'INR' }, IN)).toBe('₹12,34,567.50');
    expect(formatValue('1234567.5', 'amount', { currency: 'AED' }, AE)).toBe('AED 1,234,567.50');
    expect(formatValue('1234.5675', 'amount', { currency: 'OMR' }, AE)).toBe('OMR 1,234.568');
    expect(formatValue('-1500', 'amount', { currency: 'USD' }, IN)).toBe('−USD 1,500.00');
    expect(formatValue(null, 'amount', {}, IN)).toBe('—');
  });

  it('shows a mutual-fund NAV at 4 dp and an equity price at 2 dp, or the security precision when sane', () => {
    expect(formatValue('45.12345', 'price', { assetClass: 'mutual_fund' }, IN)).toBe('45.1235');
    expect(formatValue('2450.5', 'price', { assetClass: 'equity' }, IN)).toBe('2,450.50');
    expect(formatValue('10.123456', 'price', { precision: 6 }, IN)).toBe('10.123456');
    expect(formatValue('10.12', 'price', { precision: 55, assetClass: 'mutual_fund' }, IN)).toBe('10.1200');
  });

  it('shows mutual-fund units at 3 dp in India and 4 dp in the UAE, equity units at 0', () => {
    expect(formatValue('1234.56789', 'units', { assetClass: 'mutual_fund' }, IN)).toBe('1,234.568');
    expect(formatValue('1234.56789', 'units', { assetClass: 'mutual_fund' }, AE)).toBe('1,234.5679');
    expect(formatValue('1234.4', 'units', { assetClass: 'equity' }, IN)).toBe('1,234');
  });

  it('shows an FX rate at 4 dp, and at 6 dp below 0.1', () => {
    expect(formatValue(83.123456, 'fx_rate', {}, IN)).toBe('83.1235');
    expect(formatValue(0.0120345, 'fx_rate', {}, IN)).toBe('0.012035');
    expect(wcDecimalsFor('fx_rate', 0.05)).toBe(6);
  });

  it('formats percent from a fraction, bps and counts', () => {
    expect(formatValue('0.2941', 'pct', {}, IN)).toBe('29.4%');
    expect(formatValue(-12, 'bps', {}, IN)).toBe('−12 bps');
    expect(formatValue(1234567, 'count', {}, IN)).toBe('12,34,567');
    expect(formatValue(1234567, 'count', {}, AE)).toBe('1,234,567');
  });

  it('abbreviates only on request: lakh / crore in India, K / M / B with the code in the UAE', () => {
    expect(formatValue(12500000, 'amount', { currency: 'INR', short: true }, IN)).toBe('₹1.25 Cr');
    expect(formatValue(48200000, 'amount', { currency: 'AED', short: true }, AE)).toBe('AED 48.2M');
    setWcMarket(AE);
    expect(formatMoneyShort(2_100_000_000, 'AED')).toBe('AED 2.1B');
    expect(formatMoney('1234.5', { currency: 'OMR' })).toBe('OMR 1,234.500');
  });
});
