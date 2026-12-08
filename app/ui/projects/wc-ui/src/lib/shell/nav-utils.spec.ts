import { wcBadgeText } from './nav-utils';

describe('wcBadgeText (catalogue PMS-DSK-00 rail badges)', () => {
  it('shows the count up to 99 and "99+" above it', () => {
    expect([1, 7, 99, 100, 1234].map(wcBadgeText)).toEqual(['1', '7', '99', '99+', '99+']);
  });

  it('shows no badge for 0, negative, null, undefined or non-finite counts', () => {
    expect([0, -3, null, undefined, Number.NaN].map(wcBadgeText)).toEqual(['', '', '', '', '']);
  });
});
