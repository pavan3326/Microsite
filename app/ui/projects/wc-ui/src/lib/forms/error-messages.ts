import { InjectionToken } from '@angular/core';
import { AbstractControl, ValidationErrors } from '@angular/forms';
import { formatMoney } from '../format/format';

/** A message: fixed text, or built from the label and the error value. */
export type WcErrorMessage = string | ((label: string, error: unknown) => string);

export type WcErrorMessages = Record<string, WcErrorMessage>;

function lower(label: string): string {
  // "Date of birth" -> "date of birth"; acronyms (NI, ISA) stay as written.
  return /^[A-Z][a-z]/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label;
}

/** A default message: a text key (wc.json `wc.errors.*`) and its parameters, built from the label and error. */
type WcDefaultMessage = (label: string, error: unknown) => { key: string; params?: Record<string, unknown> };

const k =
  (key: string, params?: (label: string, error: unknown) => Record<string, unknown>): WcDefaultMessage =>
  (label, error) => ({ key: `wc.errors.${key}`, params: params ? params(label, error) : { label } });

/**
 * Default wording (04 section 3.1 formula and section 3.2 examples), held as keys in wc.json. Screens
 * override per field through `wc-field [errorMessages]` so the message names the client and the context.
 * Never "invalid", "please" or "sorry" (ER-02).
 */
export const WC_DEFAULT_ERROR_MESSAGES: Record<string, WcDefaultMessage> = {
  required: k('required', (label) => ({ label: lower(label) })),
  requiredSelect: k('requiredSelect', (label) => ({ label: lower(label) })),
  requiredTrue: k('requiredTrue', (label) => ({ label: lower(label) })),
  minlength: k('minlength', (label, e) => ({ label, length: (e as { requiredLength: number }).requiredLength })),
  maxlength: k('maxlength', (label, e) => ({ label, length: (e as { requiredLength: number }).requiredLength })),
  min: k('min', (label, e) => ({ label, min: (e as { min: number }).min })),
  max: k('max', (label, e) => ({ label, max: (e as { max: number }).max })),
  email: k('email'),
  wcNumber: k('wcNumber'),
  wcMoney: k('wcMoney'),
  wcMoneyNegative: k('wcMoneyNegative'),
  wcMoneyMin: k('wcMoneyMin', (label, e) => ({ label, min: formatMoney((e as { min: number }).min / 100) })),
  wcMoneyMax: k('wcMoneyMax', (label, e) => ({ label, max: formatMoney((e as { max: number }).max / 100) })),
  wcPercent: k('wcPercent'),
  wcPercentRange: k('wcPercentRange', (label, e) => ({ label, min: (e as { min: number }).min, max: (e as { max: number }).max })),
  wcDate: k('wcDate'),
  wcDatePast: k('wcDatePast'),
  wcDateFuture: k('wcDateFuture'),
  wcDateMin: k('wcDateMin', (label, e) => ({ label, min: (e as { min: string }).min })),
  wcDateMax: k('wcDateMax', (label, e) => ({ label, max: (e as { max: string }).max })),
  wcDateRange: k('wcDateRange'),
  wcTime: k('wcTime'),
  wcTimeMin: k('wcTimeMin', (label, e) => ({ label, min: (e as { min: string }).min })),
  wcTimeMax: k('wcTimeMax', (label, e) => ({ label, max: (e as { max: string }).max })),
  ukPostcode: k('ukPostcode'),
  ukNino: k('ukNino'),
  ukNinoTemporary: k('ukNinoTemporary'),
  ukSortCode: k('ukSortCode'),
  ukAccountNumber: k('ukAccountNumber'),
  wcMaxSelected: k('wcMaxSelected', (_label, e) => ({ max: (e as { max: number }).max })),
};

/** Resolves a text key with `{{param}}` interpolation (components pass `TranslocoService.translate`). */
export type WcErrorTranslate = (key: string, params?: Record<string, unknown>) => string;

const MISSING_VERB = new WeakMap<AbstractControl, 'Enter' | 'Select'>();

/** Records how a control's missing value is phrased, so the error summary uses the inline wording (ER-03). */
export function wcSetMissingVerb(control: AbstractControl, verb: 'Enter' | 'Select'): void {
  MISSING_VERB.set(control, verb);
}

/** How a control's missing value is phrased: "Select …" for choices and selects, otherwise "Enter …". */
export function wcMissingVerb(control: AbstractControl): 'Enter' | 'Select' {
  return MISSING_VERB.get(control) ?? 'Enter';
}

/** App-level overrides of the default wording (merged over the defaults). */
export const WC_ERROR_MESSAGES = new InjectionToken<WcErrorMessages>('WC_ERROR_MESSAGES');

/**
 * Resolve the first error to its message: field override -> app registry -> defaults (text keys,
 * resolved through `t`). An error whose value is a string (e.g. a server `{ 'VAL-08': 'message' }`) is
 * its own message.
 */
export function resolveErrorMessage(
  errors: ValidationErrors | null | undefined,
  label: string,
  overrides: WcErrorMessages,
  registry: WcErrorMessages | null,
  missingVerb: 'Enter' | 'Select' = 'Enter',
  t: WcErrorTranslate = (key) => key,
): string {
  if (!errors) {
    return '';
  }
  const key = Object.keys(errors)[0];
  if (!key) {
    return '';
  }
  const value = errors[key];
  const lookupKey = key === 'required' && missingVerb === 'Select' && !overrides['required'] ? 'requiredSelect' : key;
  const message = overrides[key] ?? overrides[lookupKey] ?? registry?.[lookupKey];
  if (message !== undefined) {
    return typeof message === 'function' ? message(label, value) : message;
  }
  const fallback = WC_DEFAULT_ERROR_MESSAGES[lookupKey];
  if (fallback) {
    const m = fallback(label, value);
    return t(m.key, m.params);
  }
  if (typeof value === 'string') {
    return value;
  }
  return t('wc.errors.check', { label: lower(label) });
}
