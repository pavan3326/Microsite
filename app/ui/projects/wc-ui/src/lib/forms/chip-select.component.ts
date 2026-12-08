import { ChangeDetectionStrategy, Component, ElementRef, computed, input, model, signal, viewChildren } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { LucideCheck, LucideCircleX } from '@lucide/angular';
import { wcUniqueId } from '../core/id';
import { WcIcon } from '../core/icon.component';
import { WcLabelPipe } from '../core/text';
import { WcOption } from '../core/types';
import { WcErrorMessages } from './error-messages';
import { WcChoiceBase, wcRovingKey } from './choice-base';

/**
 * Chip select (08 §4): several choices from up to about 10 short options, shown as selectable chips.
 * Each chip is a toggle button (aria-pressed) in a labelled group with one tab stop: arrows move,
 * Space or Enter toggles. Works with reactive forms (ControlValueAccessor; the value is an array in
 * option order). Anatomy per 08 §3: label on top, chips, then message and hint below.
 */
@Component({
  selector: 'wc-chip-select',
  imports: [WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-chip-select' },
  template: `
    @if (label()) {
      <span class="wc-cs__label" [id]="id + '-label'">{{ label() | wcLabel }}@if (required()) {<span class="wc-cs__asterisk" aria-hidden="true"> *</span>}</span>
    }
    <div
      class="wc-cs__chips"
      role="group"
      [attr.aria-labelledby]="label() ? id + '-label' : null"
      [attr.aria-label]="label() ? null : ariaLabel() || null"
      [attr.aria-describedby]="describedBy() || null"
      (focusout)="onFocusOut($event)"
    >
      @for (o of options(); track $index; let i = $index) {
        <button #chip
          type="button"
          class="wc-cs__chip"
          [class.is-selected]="isSelected(o.value)"
          [attr.aria-pressed]="isSelected(o.value)"
          [attr.tabindex]="i === focusIndex() ? 0 : -1"
          [disabled]="isDisabled() || !!o.disabled"
          (click)="toggle(i)"
          (keydown)="onKey($event)"
          (focus)="focusIndex.set(i)"
        >
          <span class="wc-cs__tick" aria-hidden="true"><wc-icon [icon]="checkIcon" [size]="14" /></span>
          {{ o.label | wcLabel }}
        </button>
      }
    </div>
    @if (shownError()) {
      <div class="wc-cs__error" [id]="id + '-err'">
        <wc-icon [icon]="errorIcon" size="xs" /><span><span class="wc-visually-hidden">{{ 'wc.field.errorPrefix' | transloco }} </span>{{ shownError() }}</span>
      </div>
    }
    @if (hint()) {
      <div class="wc-cs__hint" [id]="id + '-hint'">{{ hint() | wcLabel }}</div>
    }
  `,
  styleUrl: './chip-select.component.scss',
})
export class WcChipSelect<T = string> extends WcChoiceBase<T[]> {
  readonly options = input.required<WcOption<T>[]>();
  readonly label = input<string>('');
  readonly ariaLabel = input<string>('');
  readonly hint = input<string>('');
  readonly error = input<string>('');
  /** Wording overrides for the bound control's errors, as on wc-field. */
  readonly errorMessages = input<WcErrorMessages>({});
  readonly required = input<boolean>(false);
  readonly disabled = input<boolean>(false);
  readonly value = model<T[]>([]);

  protected readonly id = wcUniqueId('wc-chip-select');
  protected readonly errorIcon = LucideCircleX;
  protected readonly checkIcon = LucideCheck;
  protected readonly focusIndex = signal(0);
  private readonly chips = viewChildren<ElementRef<HTMLButtonElement>>('chip');

  protected readonly isDisabled = computed(() => this.disabled() || this.cvaDisabled());
  /** The screen's message, else the bound control's error after touch or submit (CR-F4-06). */
  protected readonly shownError = computed(() => this.error() || this.controlError(this.label() || this.ariaLabel(), this.errorMessages()));
  protected readonly describedBy = computed(() =>
    [this.shownError() ? `${this.id}-err` : '', this.hint() ? `${this.id}-hint` : ''].filter(Boolean).join(' '),
  );

  writeValue(v: T[]): void {
    this.value.set(v ?? []);
  }

  protected isSelected(v: T): boolean {
    return this.value().includes(v);
  }

  protected toggle(i: number): void {
    const o = this.options()[i];
    if (!o || o.disabled || this.isDisabled()) {
      return;
    }
    this.focusIndex.set(i);
    const chosen = new Set(this.value());
    if (chosen.has(o.value)) {
      chosen.delete(o.value);
    } else {
      chosen.add(o.value);
    }
    // Keep the value in option order, whatever order the chips were clicked in.
    const next = this.options().map((x) => x.value).filter((x) => chosen.has(x));
    this.value.set(next);
    this.onChange(next);
  }

  protected onKey(e: KeyboardEvent): void {
    const next = wcRovingKey(e, this.focusIndex(), this.options().map((o) => !!o.disabled));
    if (next === null) {
      return;
    }
    e.preventDefault();
    this.focusIndex.set(next);
    this.chips()[next]?.nativeElement.focus();
  }

  protected onFocusOut(e: FocusEvent): void {
    const to = e.relatedTarget as Node | null;
    if (!to || !(e.currentTarget as HTMLElement).contains(to)) {
      this.onTouched();
    }
  }
}
