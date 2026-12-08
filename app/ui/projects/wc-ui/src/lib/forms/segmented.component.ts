import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, input, isDevMode, model, viewChildren } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { LucideCircleX } from '@lucide/angular';
import { wcUniqueId } from '../core/id';
import { WcIcon } from '../core/icon.component';
import { WcLabelPipe } from '../core/text';
import { WcOption } from '../core/types';
import { WcErrorMessages } from './error-messages';
import { WcChoiceBase, wcRovingKey } from './choice-base';

/**
 * Segmented control (08 §4): one choice from 2-5 short, mutually exclusive options, all visible. Given more than
 * five it warns in development and renders a native select with the same value and form binding.
 * A radio group underneath (role radiogroup / radio, one tab stop, arrows move and select, Home/End),
 * so it works with reactive forms (ControlValueAccessor) and the error summary (focuses the checked
 * segment). Anatomy per 08 §3: label on top, the track, then the message and hint below it.
 * Use radio cards instead when each option needs a description.
 */
@Component({
  selector: 'wc-segmented',
  imports: [WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-segmented', '[class.wc-segmented--full]': 'fullWidth()', '[class.is-disabled]': 'isDisabled()' },
  template: `
    @if (label()) {
      <span class="wc-seg__label" [id]="id + '-label'">{{ label() | wcLabel }}@if (required()) {<span class="wc-seg__asterisk" aria-hidden="true"> *</span>}</span>
    }
    @if (overLimit()) {
      <!-- More than five options is not a segmented choice (review X-09/X-10, step 5): a select, same value. -->
      <select
        class="wc-seg__select"
        [attr.aria-labelledby]="label() ? id + '-label' : null"
        [attr.aria-label]="label() ? null : ariaLabel() || null"
        [attr.aria-describedby]="describedBy() || null"
        [attr.aria-invalid]="shownError() ? 'true' : null"
        [disabled]="isDisabled()"
        (change)="selectIndex($any($event.target).selectedIndex)"
        (blur)="onTouched()"
        data-testid="wc-segmented__select"
      >
        @for (o of options(); track $index) {
          <option [selected]="o.value === value()" [disabled]="!!o.disabled">{{ o.label | wcLabel }}</option>
        }
      </select>
    } @else {
    <div class="wc-seg__frame">
      <div
        class="wc-seg__track"
        [class.is-even]="options().length % 2 === 0"
        [class.is-few]="options().length <= 3"
        [class.is-undecided]="undecided()"
        [style.--_n]="options().length"
        role="radiogroup"
        [attr.aria-labelledby]="label() ? id + '-label' : null"
        [attr.aria-label]="label() ? null : ariaLabel() || null"
        [attr.aria-describedby]="describedBy() || null"
        [attr.aria-required]="required() || null"
        [attr.aria-invalid]="shownError() ? 'true' : null"
        (focusout)="onFocusOut($event)"
      >
        @for (o of options(); track $index; let i = $index) {
          <button #seg
            type="button"
            role="radio"
            class="wc-seg__option"
            [class.is-checked]="o.value === value()"
            [attr.aria-checked]="o.value === value()"
            [attr.tabindex]="i === tabStop() ? 0 : -1"
            [disabled]="isDisabled() || !!o.disabled"
            [attr.data-value]="o.value"
            (click)="select(i)"
            (keydown)="onKey($event)"
          >
            {{ o.label | wcLabel }}
          </button>
        }
      </div>
    </div>
    }
    @if (shownError()) {
      <div class="wc-seg__error" [id]="id + '-err'">
        <wc-icon [icon]="errorIcon" size="xs" /><span><span class="wc-visually-hidden">{{ 'wc.field.errorPrefix' | transloco }} </span>{{ shownError() }}</span>
      </div>
    }
    @if (hint()) {
      <div class="wc-seg__hint" [id]="id + '-hint'">{{ hint() | wcLabel }}</div>
    }
  `,
  styleUrl: './segmented.component.scss',
})
export class WcSegmented<T = string> extends WcChoiceBase<T | null> {
  readonly options = input.required<WcOption<T>[]>();
  readonly label = input<string>('');
  /** Accessible name when there is no visible label. */
  readonly ariaLabel = input<string>('');
  readonly hint = input<string>('');
  readonly error = input<string>('');
  /** Wording overrides for the bound control's errors, as on wc-field. */
  readonly errorMessages = input<WcErrorMessages>({});
  readonly required = input<boolean>(false);
  readonly disabled = input<boolean>(false);
  /** Stretch to the container with equal segments (default: hug the labels). */
  readonly fullWidth = input<boolean>(false);
  readonly value = model<T | null>(null);

  protected readonly id = wcUniqueId('wc-segmented');
  /** The segmented control holds 2-5 options (08 §4); above that it renders a select and warns in development. */
  static readonly MAX_OPTIONS = 5;
  protected readonly overLimit = computed(() => this.options().length > WcSegmented.MAX_OPTIONS);
  protected readonly errorIcon = LucideCircleX;
  private readonly segs = viewChildren<ElementRef<HTMLButtonElement>>('seg');

  protected readonly isDisabled = computed(() => this.disabled() || this.cvaDisabled());
  /** The checked segment holds the tab stop; with nothing checked, the first enabled one does. */
  protected readonly tabStop = computed(() => {
    const opts = this.options();
    const checked = opts.findIndex((o) => o.value === this.value());
    return checked >= 0 ? checked : Math.max(0, opts.findIndex((o) => !o.disabled));
  });
  /** Nothing chosen yet: each segment is drawn as an outlined, actionable choice rather than a grey track. */
  protected readonly undecided = computed(() => !this.options().some((o) => o.value === this.value()));
  /** The screen's message, else the bound control's error after touch or submit (CR-F4-06). */
  protected readonly shownError = computed(() => this.error() || this.controlError(this.label() || this.ariaLabel(), this.errorMessages()));
  protected readonly describedBy = computed(() =>
    [this.shownError() ? `${this.id}-err` : '', this.hint() ? `${this.id}-hint` : ''].filter(Boolean).join(' '),
  );

  constructor() {
    super();
    effect(() => {
      const n = this.options().length;
      if (n > WcSegmented.MAX_OPTIONS && isDevMode()) {
        console.warn(`wc-segmented: ${n} options (more than ${WcSegmented.MAX_OPTIONS}); rendering a select instead. Use wc-select for long choices.`); // i18n-ok: developer warning
      }
    });
  }

  /** The select fallback: choose by position (option values may be any type). */
  protected selectIndex(i: number): void {
    this.select(i);
  }

  writeValue(v: T | null): void {
    this.value.set(v ?? null);
  }

  protected select(i: number): void {
    const o = this.options()[i];
    if (!o || o.disabled || this.isDisabled()) {
      return;
    }
    if (o.value !== this.value()) {
      this.value.set(o.value);
      this.onChange(o.value);
    }
  }

  protected onKey(e: KeyboardEvent): void {
    const next = wcRovingKey(e, this.tabStop(), this.options().map((o) => !!o.disabled));
    if (next === null) {
      return;
    }
    e.preventDefault();
    this.select(next);
    this.segs()[next]?.nativeElement.focus();
  }

  protected onFocusOut(e: FocusEvent): void {
    const to = e.relatedTarget as Node | null;
    if (!to || !(e.currentTarget as HTMLElement).contains(to)) {
      this.onTouched();
    }
  }
}
