import { Signal, WritableSignal } from '@angular/core';
import { NgControl } from '@angular/forms';

/**
 * The contract between `wc-field` and the control inside it (03 B4.1), similar to Material's
 * MatFormFieldControl. Every B4/B9 input provides it, so one shell serves every input type.
 */
export abstract class WcFieldControl {
  /** The id of the focusable element; the field's `<label for>` points at it. */
  abstract readonly controlId: string;
  abstract readonly focused: Signal<boolean>;
  abstract readonly empty: Signal<boolean>;
  abstract readonly disabled: Signal<boolean>;
  abstract readonly readonly: Signal<boolean>;
  /** The Angular forms control bound to this input, if any. */
  abstract readonly ngControl: NgControl | null;
  /** Structured identifiers validate on blur; everything else on submit (ER-05). */
  readonly validateOnBlur: boolean = false;
  /** Current text length, for the character counter. */
  readonly textLength?: Signal<number>;
  /** How "missing" is phrased for this control: "Enter …" or "Select …" (04 section 3.1). */
  readonly missingVerb: 'Enter' | 'Select' = 'Enter';
  /** Written by the field: aria-describedby, aria-invalid, aria-required, the label id. */
  abstract readonly fieldState: WritableSignal<WcFieldState>;
  /** Focus the control (container click, error-summary link). */
  abstract focus(): void;
}

export interface WcFieldState {
  describedBy: string | null;
  invalid: boolean;
  required: boolean;
  labelId: string | null;
  /** The visible label text, for accessible names that are built rather than labelled. */
  label: string;
}

export const WC_EMPTY_FIELD_STATE: WcFieldState = {
  describedBy: null,
  invalid: false,
  required: false,
  labelId: null,
  label: '',
};
