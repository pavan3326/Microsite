import { formatDateTime, formatMoney, formatTime } from '@wc/ui/lib/format/format';
import { WC_MARKET_UK, resetWcMarket, setWcMarket, wcClockText, wcDecimalParts, wcIndiaMarket } from '@wc/ui/lib/format/market';
import { formatDate as coreFormatDate, formatMoney as coreFormatMoney } from './format';

/** PMS 7 Oct 2026 library change requests on formatting: CR-ORD-04 (market clock) and CR-T2 (exact decimal money). */
const INDIA = wcIndiaMarket({ apiBasePath: '/api/pms/v1', recordNoun: 'client' });

describe('times follow the market (CR-ORD-04)', () => {
  afterEach(() => resetWcMarket());

  it('India renders 24-hour HH:MM in both formatting implementations', () => {
    setWcMarket(INDIA);
    expect(INDIA.hourCycle).toBe('h23');
    // 01:40 UTC is 07:10 in Asia/Kolkata.
    expect(formatTime('2026-10-06T01:40:00Z')).toBe('07:10');
    expect(formatDateTime('2026-10-06T01:40:00Z')).toBe('6 Oct 2026, 07:10');
    expect(formatTime('2026-10-06T06:30:00Z')).toBe('12:00');
    expect(formatTime('2026-10-05T18:30:00Z')).toBe('00:00');
    expect(coreFormatDate('2026-10-06T01:40:00Z', 'time')).toBe('07:10');
    expect(coreFormatDate('2026-10-06T11:35:00Z', 'date-time')).toBe('6 Oct 2026, 17:05');
  });

  it('the UK default is unchanged', () => {
    expect(WC_MARKET_UK.hourCycle).toBeUndefined();
    expect(formatTime(new Date(Date.UTC(2026, 8, 29, 16, 30)))).toBe('5:30pm');
    expect(formatTime(new Date(Date.UTC(2026, 8, 29, 11, 0)))).toBe('midday');
    expect(coreFormatDate('2026-09-29T17:30:00+01:00', 'time')).toBe('5:30pm');
    expect(wcClockText(7, 10, INDIA)).toBe('07:10');
    expect(wcClockText(7, 10, WC_MARKET_UK)).toBe('7:10am');
  });
});

describe('money from a decimal string is exact (CR-T2)', () => {
  afterEach(() => resetWcMarket());

  it('formats from the digits, never a float', () => {
    setWcMarket(INDIA);
    // 98765432109876.555 is not representable as a double; the string keeps every digit.
    expect(formatMoney('98765432109876.555')).toBe('₹9,87,65,43,21,09,876.56');
    expect(formatMoney('1250000.50')).toBe('₹12,50,000.50');
    expect(formatMoney('-1250.5')).toBe('−₹1,250.50');
    expect(formatMoney('0.004')).toBe('₹0.00');
    expect(formatMoney('-0.004')).toBe('₹0.00');
    expect(formatMoney('120', { variant: 'signed' })).toBe('+₹120.00');
    expect(formatMoney('1250.5', { variant: 'whole' })).toBe('₹1,251');
    expect(formatMoney('45200000', { variant: 'short' })).toMatch(/^₹4\.52\sCr$/);
    expect(formatMoney('1200', { currency: 'USD' })).toBe('USD 1,200.00');
    expect(formatMoney('abc')).toBe('—');
    expect(formatMoney('')).toBe('—');
    // The same digits as the decimal-string implementation in @wc/core (one shared helper).
    expect(coreFormatMoney({ amount: '98765432109876.555', currency: 'INR' })).toBe(formatMoney('98765432109876.555'));
  });

  it('numbers still format as before', () => {
    expect(formatMoney(1234.56)).toBe('£1,234.56');
    expect(wcDecimalParts('9.995', 2)).toEqual({ negative: false, int: '10', frac: '00' });
    expect(wcDecimalParts('1e5', 2)).toBeNull();
  });
});
