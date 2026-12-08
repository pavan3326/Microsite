import { daysBetween, formatDate, formatMoney, formatMoneyShort, formatPercent, formatRelative, moneyAccessibleName } from './format';

const gbp = (amount: string) => ({ amount, currency: 'GBP' });

describe('formatting (03 A.14)', () => {
  it('formats money exactly, with U+2212 for negatives and an em dash for missing', () => {
    expect(formatMoney(gbp('2840500'))).toBe('£2,840,500.00');
    expect(formatMoney(gbp('-1250'))).toBe('−£1,250.00');
    expect(formatMoney(gbp('0.005'))).toBe('£0.01');
    expect(formatMoney(gbp('999999999999999.995'))).toBe('£1,000,000,000,000,000.00');
    expect(formatMoney(null)).toBe('—');
    expect(formatMoney({ amount: '1234.5', currency: 'USD' })).toBe('USD 1,234.50');
    expect(moneyAccessibleName(null)).toBe('Not available');
  });

  it('formats short money for tiles', () => {
    expect(formatMoneyShort(gbp('182400000'))).toBe('£182m');
    expect(formatMoneyShort(gbp('1280000'))).toBe('£1.3m');
    expect(formatMoneyShort(gbp('845000'))).toBe('£845k');
    expect(formatMoneyShort(gbp('2100000000'))).toBe('£2.1bn');
  });

  it('formats dates in en-GB, London', () => {
    expect(formatDate('2026-09-29')).toBe('29 Sep 2026');
    expect(formatDate('2026-09-09', 'column')).toBe('09 Sep 2026');
    expect(formatDate('2026-09-29', 'weekday-long')).toBe('Tuesday 29 September 2026');
    expect(formatDate('2026-09-29T17:30:00+01:00', 'date-time')).toBe('29 Sep 2026, 5:30pm');
  });

  it('computes day differences and relative times', () => {
    expect(daysBetween('2026-03-15', '2026-09-29')).toBe(198);
    const now = new Date('2026-09-29T08:40:00+01:00');
    expect(formatRelative('2026-09-29T07:00:00+01:00', now)).toBe('2 hours ago');
    expect(formatRelative('2026-09-28T16:00:00+01:00', now)).toBe('Yesterday, 4:00pm');
  });

  it('formats percentages and percentage points', () => {
    expect(formatPercent(4.25)).toBe('4.25%');
    expect(formatPercent(0.3, 2, { signed: true, pp: true })).toBe('+0.30 pp');
    expect(formatPercent(-1.7, 1)).toBe('−1.7%');
  });
});
