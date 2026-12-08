import {
  DestroyRef,
  Directive,
  ElementRef,
  OnInit,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ControlValueAccessor, NgControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { wcUniqueId } from '../core/id';
import { WC_EMPTY_FIELD_STATE, WcFieldControl, WcFieldState } from './field-control';

export interface WcParseResult<T> {
  value: T | null;
  error: ValidationErrors | null;
}

/**
 * Shared behaviour of the typed inputs that own their `<input>` (currency, percentage, number,
 * postcode, NI number, sort code, account number): ControlValueAccessor (Reactive Forms and ngModel),
 * a signal `value` model, the WcFieldControl contract, parse on input, normalise on blur and a
 * built-in format validator. The value is never cleared on error (ER-06).
 */
@Directive()
export abstract class WcTextControlBase<T> extends WcFieldControl implements ControlValueAccessor, OnInit {
  readonly value = model<T | null>(null);
  readonly placeholder = input<string>('');
  // eslint-disable-next-line @angular-eslint/no-input-rename -- mirrors the native attribute name
  readonly readonlyInput = input<boolean>(false, { alias: 'readonly' });
  // eslint-disable-next-line @angular-eslint/no-input-rename -- mirrors the native attribute name
  readonly disabledInput = input<boolean>(false, { alias: 'disabled' });
  /** Accessible name when used without a wc-field label. */
  readonly ariaLabel = input<string>('', { alias: 'aria-label' });

  readonly controlId = wcUniqueId('wc-control');
  readonly focused = signal(false);
  readonly fieldState = signal<WcFieldState>(WC_EMPTY_FIELD_STATE);
  protected readonly text = signal('');
  protected readonly cvaDisabled = signal(false);
  protected readonly parseError = signal<ValidationErrors | null>(null);
  readonly disabled = computed(() => this.disabledInput() || this.cvaDisabled());
  readonly readonly = computed(() => this.readonlyInput());
  readonly empty = computed(() => this.text() === '');
  override readonly textLength = computed(() => this.text().length);
  readonly ngControl = inject(NgControl, { self: true, optional: true });

  protected readonly inputEl = viewChild<ElementRef<HTMLInputElement>>('inputEl');
  private readonly destroyRef = inject(DestroyRef);
  private onChange: (v: T | null) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  private readonly formatValidator: ValidatorFn = () => this.parseError();

  constructor() {
    super();
    if (this.ngControl) {
      this.ngControl.valueAccessor = this;
    }
    // A value set through the signal input ([value] / [(value)]) that did not come from typing.
    effect(() => {
      const v = this.value();
      untracked(() => {
        if (v !== this.lastEmitted) {
          this.lastEmitted = v;
          this.text.set(this.display(v, this.focused()));
        }
      });
    });
  }

  private lastEmitted: T | null = null;

  ngOnInit(): void {
    // FormControlName resolves its control after this hook: attach on the next microtask.
    queueMicrotask(() => {
      const c = this.ngControl?.control;
      if (c && !c.hasValidator(this.formatValidator)) {
        c.addValidators(this.formatValidator);
        c.updateValueAndValidity({ emitEvent: false });
        this.destroyRef.onDestroy(() => c.removeValidators(this.formatValidator));
      }
    });
  }

  /** Text -> value, with a validation error when the text cannot be read. */
  protected abstract parse(text: string): WcParseResult<T>;
  /** Value -> text: `focused` shows the editable form, blurred the normalised display form. */
  protected abstract display(value: T | null, focused: boolean): string;

  writeValue(v: T | null): void {
    this.lastEmitted = v ?? null;
    this.value.set(v ?? null);
    // Programmatic values are validated too (e.g. an NI number held in the wrong shape).
    this.parseError.set(v === null || v === undefined ? null : this.parse(this.display(v, true)).error);
    this.text.set(this.display(v ?? null, this.focused()));
  }

  registerOnChange(fn: (v: T | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.cvaDisabled.set(disabled);
  }

  focus(): void {
    this.inputEl()?.nativeElement.focus();
  }

  protected handleInput(text: string): void {
    this.text.set(text);
    const r = this.parse(text);
    this.parseError.set(r.error);
    this.lastEmitted = r.value;
    this.value.set(r.value);
    this.onChange(r.value);
  }

  protected handleFocus(): void {
    this.focused.set(true);
    if (!this.parseError()) {
      this.text.set(this.display(this.value(), true));
    }
  }

  protected handleBlur(): void {
    this.focused.set(false);
    if (!this.parseError()) {
      this.text.set(this.display(this.value(), false));
    }
    this.onTouched();
  }

  /** Parse and commit the current value programmatically (stepper buttons). */
  protected commit(value: T | null): void {
    this.parseError.set(null);
    this.lastEmitted = value;
    this.value.set(value);
    this.text.set(this.display(value, this.focused()));
    this.onChange(value);
  }
}

/** Host bindings shared by the typed inputs' native `<input>`. */
export const WC_INPUT_ATTRS = `
  #inputEl
  [id]="controlId"
  [value]="text()"
  [placeholder]="placeholder()"
  [disabled]="disabled()"
  [readOnly]="readonly()"
  [attr.aria-label]="ariaLabel() || null"
  [attr.aria-describedby]="fieldState().describedBy"
  [attr.aria-invalid]="fieldState().invalid ? 'true' : null"
  [attr.aria-required]="fieldState().required ? 'true' : null"
  [attr.aria-readonly]="readonly() ? 'true' : null"
  (input)="handleInput($any($event.target).value)"
  (focus)="handleFocus()"
  (blur)="handleBlur()"
`;
