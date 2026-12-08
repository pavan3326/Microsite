import {
  WC_MINUS,
  wcIsNewFromNearZero,
  calendarDaysBetween,
  formatDate,
  formatDateTime,
  formatMoney,
  formatMoneyShort,
  formatNumber,
  formatPercent,
  formatPercentagePoints,
  formatTime,
  relativeDays,
  roundHalfAwayFromZero,
} from './format';

describe('wc format: money (03 A.14, 04 FD-01/FD-04/FD-09)', () => {
  it('formats sterling to 2 dp with grouping', () => {
    expect(formatMoney(1234.56)).toBe('£1,234.56');
    expect(formatMoney(1234.5)).toBe('£1,234.50');
    expect(formatMoney(48213907.12)).toBe('£48,213,907.12');
  });

  it('uses the true minus sign before the currency, never brackets', () => {
    expect(formatMoney(-1250)).toBe(`${WC_MINUS}£1,250.00`);
    expect(formatMoney(-1250)).not.toContain('(');
  });

  it('shows a real zero as £0.00 and missing as an em dash (never £0.00)', () => {
    expect(formatMoney(0)).toBe('£0.00');
    expect(formatMoney(null)).toBe('—');
    expect(formatMoney(undefined)).toBe('—');
    expect(formatMoney(Number.NaN)).toBe('—');
  });

  it('does not produce a negative zero', () => {
    expect(formatMoney(-0.001)).toBe('£0.00');
  });

  it('rounds half away from zero', () => {
    expect(formatMoney(1.005)).toBe('£1.01');
    expect(formatMoney(-1.005)).toBe(`${WC_MINUS}£1.01`);
    expect(roundHalfAwayFromZero(2.5, 0)).toBe(3);
    expect(roundHalfAwayFromZero(-2.5, 0)).toBe(-3);
  });

  it('handles very large values (>= £1bn) in full', () => {
    expect(formatMoney(2_100_000_000)).toBe('£2,100,000,000.00');
  });

  it('prefixes non-GBP values with the ISO code', () => {
    expect(formatMoney(1200, { currency: 'USD' })).toBe('USD 1,200.00');
    expect(formatMoney(-1200, { currency: 'EUR' })).toBe(`${WC_MINUS}EUR 1,200.00`);
  });

  it('signs positive changes and supports whole pounds', () => {
    expect(formatMoney(120, { variant: 'signed' })).toBe('+£120.00');
    expect(formatMoney(-120, { variant: 'signed' })).toBe(`${WC_MINUS}£120.00`);
    expect(formatMoney(0, { variant: 'signed' })).toBe('£0.00');
    expect(formatMoney(1234.56, { variant: 'whole' })).toBe('£1,235');
  });

  it('abbreviates for tiles and axes only', () => {
    expect(formatMoneyShort(48_213_907)).toBe('£48.2m');
    expect(formatMoneyShort(845_000)).toBe('£845k');
    expect(formatMoneyShort(2_100_000_000)).toBe('£2.1bn');
    expect(formatMoneyShort(12_500)).toBe('£12.5k');
    expect(formatMoneyShort(2_000_000)).toBe('£2m');
    expect(formatMoneyShort(999_950)).toBe('£1m');
    expect(formatMoneyShort(-1_250_000)).toBe(`${WC_MINUS}£1.3m`);
    expect(formatMoneyShort(null)).toBe('—');
  });
});

describe('wc format: numbers and percentages', () => {
  it('groups numbers', () => {
    expect(formatNumber(1312)).toBe('1,312');
    expect(formatNumber(1234.5678, 4)).toBe('1,234.5678');
    expect(formatNumber(-3)).toBe(`${WC_MINUS}3`);
  });

  it('formats percentages and percentage points distinctly (FD-12)', () => {
    expect(formatPercent(4.25)).toBe('4.25%');
    expect(formatPercent(38.5, 1)).toBe('38.5%');
    expect(formatPercent(1.7, 1, true)).toBe('+1.7%');
    expect(formatPercentagePoints(2.4)).toBe('+2.4 pp');
    expect(formatPercentagePoints(-4.1)).toBe(`${WC_MINUS}4.1 pp`);
    expect(formatPercent(null)).toBe('—');
  });
});

describe('wc format: dates (04 section 16.2)', () => {
  it('writes UI and table dates', () => {
    expect(formatDate('2026-09-29')).toBe('29 Sep 2026');
    expect(formatDate('2026-06-04', { table: true })).toBe('04 Jun 2026');
    expect(formatDate('2026-06-04', { long: true })).toBe('4 June 2026');
    expect(formatDate(null)).toBe('—');
  });

  it('writes 12-hour lower-case times in Europe/London', () => {
    // 16:30 UTC on 29 Sep 2026 is 5:30pm BST.
    expect(formatTime(new Date(Date.UTC(2026, 8, 29, 16, 30)))).toBe('5:30pm');
    expect(formatTime(new Date(Date.UTC(2026, 8, 29, 8, 0)))).toBe('9am');
    expect(formatTime(new Date(Date.UTC(2026, 8, 29, 11, 0)))).toBe('midday');
    expect(formatTime(new Date(Date.UTC(2026, 11, 1, 0, 0)))).toBe('midnight');
    expect(formatDateTime(new Date(Date.UTC(2026, 8, 29, 16, 30)))).toBe('29 Sep 2026, 5:30pm');
  });

  it('phrases due dates relative to today', () => {
    const today = '2026-09-29';
    expect(relativeDays('2026-09-26', today)?.text).toBe('Overdue by 3 days');
    expect(relativeDays('2026-09-28', today)?.text).toBe('Overdue by 1 day');
    expect(relativeDays('2026-09-29', today)?.text).toBe('Due today');
    expect(relativeDays('2026-10-03', today)?.text).toBe('Due in 4 days');
    expect(relativeDays('2026-09-26', today)?.overdue).toBe(true);
    expect(calendarDaysBetween('2026-12-31', '2027-01-01')).toBe(1);
  });
});

// 02-Dec-2026 (usability re-gate T1): one rule for a % change from a near-zero base.
describe('wcIsNewFromNearZero', () => {
  it('is new when the prior figure is under 1% of the current one', () => {
    expect(wcIsNewFromNearZero(201_000, 177_181_795)).toBe(true); // +88,050%
    expect(wcIsNewFromNearZero(0, 5)).toBe(true);
    expect(wcIsNewFromNearZero(718_505_530, 719_817_401)).toBe(false);
    expect(wcIsNewFromNearZero(null, 5)).toBe(false);
    expect(wcIsNewFromNearZero(5, 0)).toBe(false);
  });
});
