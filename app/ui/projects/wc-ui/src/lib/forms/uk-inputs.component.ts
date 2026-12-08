import { ChangeDetectionStrategy, Component, forwardRef } from '@angular/core';
import {
  checkNino,
  compactNino,
  digitsOnly,
  formatNino,
  formatSortCode,
  isValidAccountNumber,
  isValidSortCode,
  isValidUkPostcode,
  normaliseUkPostcode,
} from '../format/uk-identifiers';
import { WcFieldControl } from './field-control';
import { WC_INPUT_ATTRS, WcParseResult, WcTextControlBase } from './text-control-base';

const HOST_STYLES = `
  :host { display: flex; align-items: center; flex: 1 1 auto; min-width: 0; }
  .wc-upper { text-transform: uppercase; }
  .wc-upper::placeholder { text-transform: none; }
`;

/**
 * B9.28 UK postcode. Upper-cased as typed (display only), normalised on blur (`sw1a1aa` -> `SW1A 1AA`),
 * format validated on blur (includes GIR 0AA). No address lookup (open point, 03 E.3).
 */
@Component({
  selector: 'wc-postcode-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: WcFieldControl, useExisting: forwardRef(() => WcPostcodeInput) }],
  template: `<input ${WC_INPUT_ATTRS} class="wc-input wc-upper" autocomplete="postal-code" spellcheck="false" autocapitalize="characters" />`,
  styles: HOST_STYLES,
})
export class WcPostcodeInput extends WcTextControlBase<string> {
  override readonly validateOnBlur = true;

  protected parse(text: string): WcParseResult<string> {
    const t = text.trim();
    if (!t) {
      return { value: null, error: null };
    }
    const value = normaliseUkPostcode(t);
    return { value, error: isValidUkPostcode(t) ? null : { ukPostcode: true } };
  }

  protected display(value: string | null): string {
    return value ? normaliseUkPostcode(value) : '';
  }
}

/**
 * B9.29 National Insurance number. Any spacing accepted; stored compact upper-case (`QQ123456C`);
 * shown grouped `QQ 12 34 56 C` on blur. TN (temporary reference) has its own message.
 * Read-only display is masked - use wc-description-list `masked`.
 */
@Component({
  selector: 'wc-ni-number-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: WcFieldControl, useExisting: forwardRef(() => WcNiNumberInput) }],
  template: `<input ${WC_INPUT_ATTRS} class="wc-input wc-input--numeric wc-upper" autocomplete="off" spellcheck="false" autocapitalize="characters" inputmode="text" />`,
  styles: HOST_STYLES,
})
export class WcNiNumberInput extends WcTextControlBase<string> {
  override readonly validateOnBlur = true;

  protected parse(text: string): WcParseResult<string> {
    const value = compactNino(text);
    if (!value) {
      return { value: null, error: null };
    }
    const check = checkNino(value);
    const error = check === 'valid' ? null : check === 'temporary' ? { ukNinoTemporary: true } : { ukNino: true };
    return { value, error };
  }

  protected display(value: string | null, focused: boolean): string {
    if (!value) {
      return '';
    }
    return focused ? value : formatNino(value);
  }
}

/**
 * B9.30 Sort code. Six digits; spaces and hyphens accepted; shown in spaced pairs `30 94 51`
 * after blur (04 section 16.2; never reformatted while typing, FM-08). Value is digits only.
 */
@Component({
  selector: 'wc-sort-code-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: WcFieldControl, useExisting: forwardRef(() => WcSortCodeInput) }],
  template: `<input ${WC_INPUT_ATTRS} class="wc-input wc-input--numeric" inputmode="numeric" autocomplete="off" maxlength="8" />`,
  styles: HOST_STYLES,
})
export class WcSortCodeInput extends WcTextControlBase<string> {
  override readonly validateOnBlur = true;

  protected parse(text: string): WcParseResult<string> {
    if (!text.trim()) {
      return { value: null, error: null };
    }
    return { value: digitsOnly(text), error: isValidSortCode(text) ? null : { ukSortCode: true } };
  }

  protected display(value: string | null, focused: boolean): string {
    if (!value) {
      return '';
    }
    return focused ? value : formatSortCode(value);
  }
}

/** B9.30 Account number: eight digits, value digits only. */
@Component({
  selector: 'wc-account-number-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: WcFieldControl, useExisting: forwardRef(() => WcAccountNumberInput) }],
  template: `<input ${WC_INPUT_ATTRS} class="wc-input wc-input--numeric" inputmode="numeric" autocomplete="off" maxlength="10" />`,
  styles: HOST_STYLES,
})
export class WcAccountNumberInput extends WcTextControlBase<string> {
  override readonly validateOnBlur = true;

  protected parse(text: string): WcParseResult<string> {
    if (!text.trim()) {
      return { value: null, error: null };
    }
    return { value: digitsOnly(text), error: isValidAccountNumber(text) ? null : { ukAccountNumber: true } };
  }

  protected display(value: string | null): string {
    return value ?? '';
  }
}
