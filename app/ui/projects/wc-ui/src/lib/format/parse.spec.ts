import { parseMoney, parseNumber, penceToGrouped, penceToPlain, sanitiseNumeric } from './parse';

describe('wc parse: money (B9.21)', () => {
  it('parses grouped input to integer pence', () => {
    expect(parseMoney('1,234.5').pence).toBe(123450);
    expect(parseMoney('1234.56').pence).toBe(123456);
    expect(parseMoney('£60,000').pence).toBe(6000000);
    expect(parseMoney(' 1 234.00 ').pence).toBe(123400);
    expect(parseMoney('.5').pence).toBe(50);
  });

  it('rounds beyond 2 dp half away from zero and says so', () => {
    const r = parseMoney('1234.567');
    expect(r.pence).toBe(123457);
    expect(r.rounded).toBe(true);
    expect(parseMoney('1234.564').pence).toBe(123456);
    expect(parseMoney('1234.50').rounded).toBe(false);
  });

  it('treats empty text as no value, not an error', () => {
    expect(parseMoney('')).toEqual({ pence: null, invalid: false, rounded: false, negative: false });
    expect(parseMoney(null).pence).toBeNull();
  });

  it('never accepts k or m shorthand, letters or a second point', () => {
    expect(parseMoney('12k').invalid).toBe(true);
    expect(parseMoney('1.2m').invalid).toBe(true);
    expect(parseMoney('abc').invalid).toBe(true);
    expect(parseMoney('1.2.3').invalid).toBe(true);
    expect(parseMoney('1.23,4').invalid).toBe(true);
  });

  it('accepts a minus only when allowed (including U+2212)', () => {
    expect(parseMoney('-12').invalid).toBe(true);
    expect(parseMoney('-12').negative).toBe(true);
    expect(parseMoney('-12', { allowNegative: true }).pence).toBe(-1200);
    expect(parseMoney('−£12.50', { allowNegative: true }).pence).toBe(-1250);
  });

  it('round-trips pence to editable and display text', () => {
    expect(penceToPlain(123450)).toBe('1234.50');
    expect(penceToPlain(5)).toBe('0.05');
    expect(penceToPlain(-1250)).toBe('-12.50');
    expect(penceToGrouped(123456789)).toBe('1,234,567.89');
    expect(penceToGrouped(123400, true)).toBe('1,234');
    expect(penceToGrouped(null)).toBe('');
  });
});

describe('wc parse: numbers (B4.5, B9.22)', () => {
  it('strips commas and caps precision', () => {
    expect(parseNumber('1,312').value).toBe(1312);
    expect(parseNumber('4.256', { decimals: 2 }).value).toBe(4.26);
    expect(parseNumber('4.25%', { decimals: 2 }).value).toBe(4.25);
  });

  it('rejects decimals for whole-number fields and junk', () => {
    expect(parseNumber('2.5').invalid).toBe(true);
    expect(parseNumber('2e3').invalid).toBe(true);
    expect(parseNumber('-3', { allowNegative: false }).invalid).toBe(true);
    expect(parseNumber('').value).toBeNull();
  });

  it('ignores invalid characters as typed', () => {
    expect(sanitiseNumeric('12a3.4', false, false)).toBe('1234');
    expect(sanitiseNumeric('-1,2.5', true, true)).toBe('-1,2.5');
  });
});
