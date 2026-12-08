import '@angular/compiler';
import { FormControl } from '@angular/forms';
import {
  checkNino,
  formatNino,
  formatSortCode,
  isValidAccountNumber,
  isValidSortCode,
  isValidUkPostcode,
  maskNino,
  normaliseUkPostcode,
  wcValidators,
} from './uk-identifiers';

describe('UK postcode (B9.28)', () => {
  it('normalises spacing and case', () => {
    expect(normaliseUkPostcode('sw1a1aa')).toBe('SW1A 1AA');
    expect(normaliseUkPostcode(' gl50  2pr ')).toBe('GL50 2PR');
    expect(normaliseUkPostcode('m11ae')).toBe('M1 1AE');
  });

  it('accepts real UK formats including GIR 0AA', () => {
    for (const p of ['SW1A 1AA', 'GL50 2PR', 'M1 1AE', 'B33 8TH', 'CR2 6XH', 'DN55 1PT', 'W1A 0AX', 'EC1A 1BB', 'GIR 0AA', 'gl502pr']) {
      expect(isValidUkPostcode(p), p).toBe(true);
    }
  });

  it('rejects malformed postcodes', () => {
    for (const p of ['SW1A', '12345', 'QQ1 1AA', 'GL50 2PRX', 'GL50 2CI', '']) {
      expect(isValidUkPostcode(p), p).toBe(false);
    }
  });
});

describe('National Insurance number (B9.29)', () => {
  it('accepts any spacing and case', () => {
    expect(checkNino('ab 12 34 56 c')).toBe('valid');
    expect(checkNino('AB123456C')).toBe('valid');
    expect(formatNino('ab123456c')).toBe('AB 12 34 56 C');
  });

  it('rejects disallowed prefixes and suffixes', () => {
    expect(checkNino('QQ123456C')).toBe('format'); // Q is never a first letter (example value only)
    expect(checkNino('DA123456A')).toBe('format');
    expect(checkNino('AO123456A')).toBe('format'); // second letter O
    expect(checkNino('BG123456A')).toBe('format');
    expect(checkNino('GB123456A')).toBe('format');
    expect(checkNino('AB123456E')).toBe('format');
    expect(checkNino('AB12345C')).toBe('format');
  });

  it('reports a temporary TN reference separately', () => {
    expect(checkNino('TN123456A')).toBe('temporary');
  });

  it('masks for display', () => {
    expect(maskNino('AB123456C')).toBe('•• •• •• 56 C');
  });

  it('exposes validators with rule keys', () => {
    expect(wcValidators.ukNino(new FormControl('AB123456C'))).toBeNull();
    expect(wcValidators.ukNino(new FormControl('TN123456A'))).toEqual({ ukNinoTemporary: true });
    expect(wcValidators.ukNino(new FormControl('nope'))).toEqual({ ukNino: true });
    expect(wcValidators.ukNino(new FormControl(''))).toBeNull();
  });
});

describe('Sort code and account number (B9.30)', () => {
  it('accepts hyphens and spaces and shows spaced pairs', () => {
    expect(isValidSortCode('30-94-51')).toBe(true);
    expect(isValidSortCode('30 94 51')).toBe(true);
    expect(isValidSortCode('309451')).toBe(true);
    expect(formatSortCode('30-94-51')).toBe('30 94 51');
  });

  it('rejects the wrong length or letters', () => {
    expect(isValidSortCode('30945')).toBe(false);
    expect(isValidSortCode('3094512')).toBe(false);
    expect(isValidSortCode('30-94-5a')).toBe(false);
    expect(wcValidators.ukSortCode(new FormControl('12'))).toEqual({ ukSortCode: true });
  });

  it('requires an eight-digit account number', () => {
    expect(isValidAccountNumber('31926819')).toBe(true);
    expect(isValidAccountNumber('3192 6819')).toBe(true);
    expect(isValidAccountNumber('1234567')).toBe(false);
    expect(wcValidators.ukAccountNumber(new FormControl('1234567'))).toEqual({ ukAccountNumber: true });
  });
});
