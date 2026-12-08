import { WcLabelPipe } from '../core/text';
import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatRadioButton, MatRadioGroup } from '@angular/material/radio';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { LucideCircleX } from '@lucide/angular';
import { wcUniqueId } from '../core/id';
import { WcIcon } from '../core/icon.component';
import { WcOption } from '../core/types';
import { WcSpinner } from '../feedback/spinner.component';
import { WcErrorMessages } from './error-messages';
import { WcChoiceBase } from './choice-base';

/**
 * B4.9 Checkbox: an independent on/off choice, consent and declaration ticks (never pre-ticked).
 * mat-checkbox themed: 18 px box, Slate 500 border, Aurum 700 when checked, 38 px target.
 */
@Component({
  selector: 'wc-checkbox',
  imports: [MatCheckbox, WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-checkbox', '[class.is-single-line]': 'singleLine()' },
  template: `
    <mat-checkbox
      [id]="id"
      [checked]="value()"
      [indeterminate]="indeterminate()"
      [disabled]="disabled() || cvaDisabled()"
      [disabledInteractive]="readonly()"
      [aria-describedby]="describedBy()"
      [required]="required()"
      (change)="set($event.checked)"
      (blur)="onTouched()"
      ><span class="wc-choice__label">{{ label() | wcLabel }}</span></mat-checkbox
    >
    @if (hint()) {
      <div class="wc-choice__hint" [id]="id + '-hint'">{{ hint() | wcLabel }}</div>
    }
    @if (error()) {
      <div class="wc-choice__error" [id]="id + '-err'">
        <wc-icon [icon]="errorIcon" size="xs" /><span><span class="wc-visually-hidden">{{ 'wc.field.errorPrefix' | transloco }} </span>{{ error() }}</span>
      </div>
    }
  `,
  styleUrl: './choice-controls.scss',
})
export class WcCheckbox extends WcChoiceBase<boolean> {
  readonly label = input.required<string>();
  readonly hint = input<string>('');
  readonly error = input<string>('');
  readonly indeterminate = input<boolean>(false);
  readonly disabled = input<boolean>(false);
  readonly readonly = input<boolean>(false);
  readonly required = input<boolean>(false);
  /**
   * The label on one line, cut with an ellipsis at `--wc-choice-label-max` (default 40ch), shown in full on hover or
   * focus; the accessible name is always the full label (decision panel's collapsed bar, merge B7).
   */
  readonly singleLine = input<boolean>(false);
  readonly value = model<boolean>(false);

  protected readonly id = wcUniqueId('wc-checkbox');
  protected readonly errorIcon = LucideCircleX;
  protected readonly describedBy = computed(
    () => [this.hint() ? `${this.id}-hint` : '', this.error() ? `${this.id}-err` : ''].filter(Boolean).join(' '),
  );

  writeValue(v: boolean): void {
    this.value.set(!!v);
  }

  protected set(checked: boolean): void {
    if (this.readonly()) {
      return;
    }
    this.value.set(checked);
    this.onChange(checked);
  }
}

/**
 * B4.9 Checkbox group: several choices from a visible set, inside a fieldset with a legend.
 */
@Component({
  selector: 'wc-checkbox-group',
  imports: [MatCheckbox, WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-choice-group' },
  template: `
    <fieldset class="wc-choice__fieldset" [attr.aria-describedby]="describedBy() || null">
      <legend class="wc-choice__legend">{{ legend() }}@if (required()) {<span class="wc-choice__asterisk" aria-hidden="true"> *</span>}</legend>
      <div class="wc-choice__options" [class.is-horizontal]="orientation() === 'horizontal'">
        @for (o of options(); track $index; let first = $first) {
          <mat-checkbox
            [id]="first ? id + '-first' : ''"
            [checked]="isChecked(o.value)"
            [disabled]="!!o.disabled || cvaDisabled()"
            (change)="toggle(o.value, $event.checked)"
            (blur)="onTouched()"
          >
            {{ o.label | wcLabel }}
            @if (o.hint) {
              <span class="wc-choice__option-hint">{{ o.hint | wcLabel }}</span>
            }
          </mat-checkbox>
        }
      </div>
      @if (shownError()) {
        <div class="wc-choice__error" [id]="id + '-err'">
          <wc-icon [icon]="errorIcon" size="xs" /><span><span class="wc-visually-hidden">{{ 'wc.field.errorPrefix' | transloco }} </span>{{ shownError() }}</span>
        </div>
      }
      @if (hint()) {
        <div class="wc-choice__hint" [id]="id + '-hint'">{{ hint() | wcLabel }}</div>
      }
    </fieldset>
  `,
  styleUrl: './choice-controls.scss',
})
export class WcCheckboxGroup<T = string> extends WcChoiceBase<T[]> {
  readonly legend = input.required<string>();
  readonly options = input.required<WcOption<T>[]>();
  readonly hint = input<string>('');
  readonly error = input<string>('');
  /** Wording overrides for the bound control's errors, as on wc-field. */
  readonly errorMessages = input<WcErrorMessages>({});
  readonly required = input<boolean>(false);
  readonly orientation = input<'vertical' | 'horizontal'>('vertical');
  readonly value = model<T[]>([]);

  protected readonly id = wcUniqueId('wc-checkbox-group');
  protected readonly errorIcon = LucideCircleX;
  /** The screen's message, else the bound control's error after touch or submit (CR-F4-06). */
  protected readonly shownError = computed(() => this.error() || this.controlError(this.legend(), this.errorMessages()));
  protected readonly describedBy = computed(() =>
    [this.hint() ? `${this.id}-hint` : '', this.shownError() ? `${this.id}-err` : ''].filter(Boolean).join(' '),
  );

  writeValue(v: T[]): void {
    this.value.set(v ?? []);
  }

  protected isChecked(v: T): boolean {
    return this.value().includes(v);
  }

  protected toggle(v: T, checked: boolean): void {
    const next = checked ? [...this.value(), v] : this.value().filter((x) => x !== v);
    this.value.set(next);
    this.onChange(next);
  }
}

/**
 * B4.10 Radio group: one choice from 2-7 visible options, fieldset + legend, vertical by default.
 * Read-only shows only the selected value as text (a read-only radio list is noise).
 */
@Component({
  selector: 'wc-radio-group',
  imports: [MatRadioGroup, MatRadioButton, WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-choice-group' },
  template: `
    <fieldset class="wc-choice__fieldset" [attr.aria-describedby]="describedBy() || null">
      <legend class="wc-choice__legend">{{ legend() }}@if (required()) {<span class="wc-choice__asterisk" aria-hidden="true"> *</span>}</legend>
      @if (readonly()) {
        <div class="wc-choice__readonly">{{ selectedLabel() ?? ('wc.descriptionList.notProvided' | transloco) }}</div>
      } @else {
        <mat-radio-group
          class="wc-choice__options"
          [class.is-horizontal]="orientation() === 'horizontal'"
          [name]="id"
          [value]="value()"
          [disabled]="cvaDisabled()"
          [required]="required()"
          [attr.aria-invalid]="shownError() ? 'true' : null"
          (change)="set($event.value)"
        >
          @for (o of options(); track $index; let first = $first) {
            <mat-radio-button [id]="first ? id + '-first' : ''" [value]="o.value" [disabled]="!!o.disabled" (blur)="onTouched()">
              {{ o.label | wcLabel }}
              @if (o.hint) {
                <span class="wc-choice__option-hint">{{ o.hint | wcLabel }}</span>
              }
            </mat-radio-button>
          }
        </mat-radio-group>
      }
      @if (shownError()) {
        <div class="wc-choice__error" [id]="id + '-err'">
          <wc-icon [icon]="errorIcon" size="xs" /><span><span class="wc-visually-hidden">{{ 'wc.field.errorPrefix' | transloco }} </span>{{ shownError() }}</span>
        </div>
      }
      @if (hint()) {
        <div class="wc-choice__hint" [id]="id + '-hint'">{{ hint() | wcLabel }}</div>
      }
    </fieldset>
  `,
  styleUrl: './choice-controls.scss',
})
export class WcRadioGroup<T = string> extends WcChoiceBase<T | null> {
  readonly legend = input.required<string>();
  readonly options = input.required<WcOption<T>[]>();
  readonly hint = input<string>('');
  readonly error = input<string>('');
  /** Wording overrides for the bound control's errors, as on wc-field. */
  readonly errorMessages = input<WcErrorMessages>({});
  readonly required = input<boolean>(false);
  readonly readonly = input<boolean>(false);
  readonly orientation = input<'vertical' | 'horizontal'>('vertical');
  readonly value = model<T | null>(null);

  protected readonly id = wcUniqueId('wc-radio');
  protected readonly errorIcon = LucideCircleX;
  protected readonly selectedLabel = computed(
    () => this.options().find((o) => o.value === this.value())?.label ?? null,
  );
  /** The screen's message, else the bound control's error after touch or submit (CR-F4-06). */
  protected readonly shownError = computed(() => this.error() || this.controlError(this.legend(), this.errorMessages()));
  protected readonly describedBy = computed(() =>
    [this.hint() ? `${this.id}-hint` : '', this.shownError() ? `${this.id}-err` : ''].filter(Boolean).join(' '),
  );

  writeValue(v: T | null): void {
    this.value.set(v ?? null);
  }

  protected set(v: T): void {
    this.value.set(v);
    this.onChange(v);
  }
}

/**
 * B4.11 Toggle: an immediate setting that takes effect without a save. 36 x 20 track, 16 px thumb.
 * `pending` shows a spinner while the setting saves (the owner reverts and toasts on failure).
 */
@Component({
  selector: 'wc-toggle',
  imports: [MatSlideToggle, WcSpinner, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-toggle' },
  template: `
    <mat-slide-toggle
      [checked]="value()"
      [disabled]="disabled() || cvaDisabled() || pending()"
      [hideIcon]="false"
      [attr.aria-busy]="pending() ? 'true' : null"
      (change)="set($event.checked)"
      (blur)="onTouched()"
      >{{ label() | wcLabel }}</mat-slide-toggle
    >
    @if (pending()) {
      <wc-spinner size="sm" [delay]="0" [hideLabel]="true" [label]="'wc.saveState.saving' | transloco" />
    }
  `,
  styleUrl: './choice-controls.scss',
})
export class WcToggle extends WcChoiceBase<boolean> {
  readonly label = input.required<string>();
  readonly pending = input<boolean>(false);
  readonly disabled = input<boolean>(false);
  readonly value = model<boolean>(false);

  writeValue(v: boolean): void {
    this.value.set(!!v);
  }

  protected set(v: boolean): void {
    this.value.set(v);
    this.onChange(v);
  }
}
