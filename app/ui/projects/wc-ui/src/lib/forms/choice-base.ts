import { DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { ControlValueAccessor, FormGroupDirective, NgControl, NgForm } from '@angular/forms';
import { TranslocoService } from '@jsverse/transloco';
import { Subscription } from 'rxjs';
import { WC_ERROR_MESSAGES, WcErrorMessages, resolveErrorMessage, wcSetMissingVerb } from './error-messages';

/** Shared CVA plumbing for the choice controls (checkbox, groups, toggle, segmented, chip select). */
export abstract class WcChoiceBase<T> implements ControlValueAccessor {
  readonly ngControl = inject(NgControl, { self: true, optional: true });
  protected readonly cvaDisabled = signal(false);
  protected onChange: (v: T) => void = () => undefined;
  protected onTouched: () => void = () => undefined;
  private readonly form = inject(FormGroupDirective, { optional: true }) ?? inject(NgForm, { optional: true });
  private readonly errorRegistry = inject(WC_ERROR_MESSAGES, { optional: true });
  private readonly i18n = inject(TranslocoService);
  private readonly controlTick = signal(0);

  constructor() {
    if (this.ngControl) {
      this.ngControl.valueAccessor = this;
    }
    // Re-read the bound control's state on every value, status or touched change and on submit, as wc-field does.
    const destroyRef = inject(DestroyRef);
    const bump = () => this.controlTick.update((n) => n + 1);
    const submitSub = this.form?.ngSubmit.subscribe(bump);
    let sub: Subscription | undefined;
    const attach = () => {
      const c = this.ngControl?.control;
      if (!c || sub) {
        return;
      }
      // A choice is "selected", not "entered": the error summary words it the same way (ER-03).
      wcSetMissingVerb(c, 'Select');
      sub = c.events.subscribe(bump);
      bump();
    };
    effect(() => {
      untracked(() => {
        attach();
        // formControlName creates its control after the first check: attach once it exists.
        queueMicrotask(attach);
      });
    });
    destroyRef.onDestroy(() => {
      submitSub?.unsubscribe();
      sub?.unsubscribe();
    });
  }

  abstract writeValue(v: T): void;
  registerOnChange(fn: (v: T) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(d: boolean): void {
    this.cvaDisabled.set(d);
  }
  /**
   * The bound control's error text, shown after touch or submit (as wc-field shows it, ER-05), worded
   * from the visible label with "Select …" for a missing choice. Empty when there is no bound control,
   * it is valid or disabled, or it has not been touched or submitted. Screens still pass `error` for a
   * message the control cannot know (a cross-field rule); that text wins.
   */
  protected controlError(label: string, overrides: WcErrorMessages = {}): string {
    this.controlTick();
    const c = this.ngControl?.control;
    if (!c || !c.invalid || c.disabled || !(c.touched || this.form?.submitted)) {
      return '';
    }
    return resolveErrorMessage(c.errors, label, overrides, this.errorRegistry, 'Select', (k, p) => this.i18n.translate(k, p));
  }
}

/**
 * Roving-focus keys for a one-tab-stop group (segmented control, chip select): Arrow keys move to the
 * next or previous enabled item (wrapping), Home and End to the first and last. Returns the new
 * index, or null when the key is not a navigation key.
 */
export function wcRovingKey(e: KeyboardEvent, current: number, disabled: readonly boolean[]): number | null {
  const n = disabled.length;
  if (!n) {
    return null;
  }
  const step = (from: number, dir: 1 | -1): number => {
    let i = from;
    for (let k = 0; k < n; k++) {
      i = (i + dir + n) % n;
      if (!disabled[i]) {
        return i;
      }
    }
    return from;
  };
  switch (e.key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return step(current, 1);
    case 'ArrowLeft':
    case 'ArrowUp':
      return step(current, -1);
    case 'Home':
      return step(n - 1, 1);
    case 'End':
      return step(0, -1);
    default:
      return null;
  }
}
