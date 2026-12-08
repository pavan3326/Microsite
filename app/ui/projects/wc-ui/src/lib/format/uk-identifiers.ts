import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/**
 * UK identifiers (03 B9.28 - B9.30; 04 FM-07, FM-08, section 3.2 messages 2-4, 24, 25).
 * Every function accepts natural input (lower case, spaces, hyphens) and normalises quietly.
 */

// ------------------------------------------------------------------ postcode

const POSTCODE =
  /^(GIR0AA|[A-PR-UWYZ](\d{1,2}|[A-HK-Y]\d{1,2}|\d[A-HJKPSTUW]|[A-HK-Y]\d[ABEHMNPRV-Y])\d[ABD-HJLNP-UW-Z]{2})$/;

/** Upper-case, single space before the inward code: `sw1a1aa` -> `SW1A 1AA`. */
export function normaliseUkPostcode(text: string | null | undefined): string {
  const compact = (text ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (compact.length < 5) {
    return compact;
  }
  return `${compact.slice(0, -3)} ${compact.slice(-3)}`;
}

export function isValidUkPostcode(text: string | null | undefined): boolean {
  const compact = (text ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return POSTCODE.test(compact);
}

// ------------------------------------------------------------------ National Insurance number

const NINO_BAD_FIRST = /[DFIQUV]/;
const NINO_BAD_SECOND = /[DFIQUVO]/;
const NINO_UNALLOCATED = new Set(['BG', 'GB', 'KN', 'NK', 'NT', 'TN', 'ZZ']);

export function compactNino(text: string | null | undefined): string {
  return (text ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Grouped display: `QQ123456C` -> `QQ 12 34 56 C`. */
export function formatNino(text: string | null | undefined): string {
  const c = compactNino(text);
  if (c.length !== 9) {
    return c;
  }
  return `${c.slice(0, 2)} ${c.slice(2, 4)} ${c.slice(4, 6)} ${c.slice(6, 8)} ${c.slice(8)}`;
}

export type WcNinoCheck = 'valid' | 'format' | 'temporary';

/**
 * Two prefix letters (neither D, F, I, Q, U, V; second not O; BG, GB, KN, NK, NT, TN, ZZ not
 * allocated), six digits, suffix A-D. `TN` is reported separately: it is a temporary reference.
 */
export function checkNino(text: string | null | undefined): WcNinoCheck {
  const c = compactNino(text);
  if (!/^[A-Z]{2}\d{6}[A-D]$/.test(c)) {
    return 'format';
  }
  const prefix = c.slice(0, 2);
  if (prefix === 'TN') {
    return 'temporary';
  }
  if (NINO_BAD_FIRST.test(prefix[0]) || NINO_BAD_SECOND.test(prefix[1]) || NINO_UNALLOCATED.has(prefix)) {
    return 'format';
  }
  return 'valid';
}

/** Masked display for read-only contexts: `•• •• •• 56 C` (03 B9.29). */
export function maskNino(text: string | null | undefined): string {
  const c = compactNino(text);
  if (c.length !== 9) {
    return '•• •• •• •• •';
  }
  return `•• •• •• ${c.slice(6, 8)} ${c.slice(8)}`;
}

// ------------------------------------------------------------------ bank details

export function digitsOnly(text: string | null | undefined): string {
  return (text ?? '').replace(/\D/g, '');
}

/** Sort code shown in spaced pairs (04 section 16.2): `309451` -> `30 94 51`. */
export function formatSortCode(text: string | null | undefined): string {
  const d = digitsOnly(text);
  if (d.length !== 6) {
    return (text ?? '').trim();
  }
  return `${d.slice(0, 2)} ${d.slice(2, 4)} ${d.slice(4)}`;
}

/** Accepts `30-94-51`, `30 94 51`, `309451`. Rejects letters and anything but six digits. */
export function isValidSortCode(text: string | null | undefined): boolean {
  const t = (text ?? '').trim();
  return /^[\d\s-]+$/.test(t) && digitsOnly(t).length === 6;
}

export function maskSortCode(text: string | null | undefined): string {
  const d = digitsOnly(text);
  return `•• •• ${d.slice(4, 6) || '••'}`;
}

/** Eight digits (7 and 10 digit accounts: open point, 03 E.3). */
export function isValidAccountNumber(text: string | null | undefined): boolean {
  const t = (text ?? '').trim();
  return /^[\d\s-]+$/.test(t) && digitsOnly(t).length === 8;
}

export function maskAccountNumber(text: string | null | undefined): string {
  const d = digitsOnly(text);
  return `••••${d.slice(-4)}`;
}

// ------------------------------------------------------------------ Angular validators

function emptyValue(v: unknown): boolean {
  return v === null || v === undefined || v === '';
}

/** Validator keys carry the rule so the message registry can resolve the wording (Engineering Guide 2). */
export const wcValidators = {
  ukPostcode: ((c: AbstractControl): ValidationErrors | null =>
    emptyValue(c.value) || isValidUkPostcode(String(c.value)) ? null : { ukPostcode: true }) as ValidatorFn,

  ukNino: ((c: AbstractControl): ValidationErrors | null => {
    if (emptyValue(c.value)) {
      return null;
    }
    const r = checkNino(String(c.value));
    if (r === 'valid') {
      return null;
    }
    return r === 'temporary' ? { ukNinoTemporary: true } : { ukNino: true };
  }) as ValidatorFn,

  ukSortCode: ((c: AbstractControl): ValidationErrors | null =>
    emptyValue(c.value) || isValidSortCode(String(c.value)) ? null : { ukSortCode: true }) as ValidatorFn,

  ukAccountNumber: ((c: AbstractControl): ValidationErrors | null =>
    emptyValue(c.value) || isValidAccountNumber(String(c.value)) ? null : { ukAccountNumber: true }) as ValidatorFn,
};
