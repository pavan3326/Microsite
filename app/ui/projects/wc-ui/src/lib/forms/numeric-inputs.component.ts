import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, forwardRef, inject, input, signal } from '@angular/core';
import { LucideMinus, LucidePlus } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { formatMoney, formatNumber } from '../format/format';
import { WC_MARKET, wcCurrencySymbol } from '../format/market';
import { parseMoney, parseNumber, penceToGrouped, penceToPlain, sanitiseNumeric } from '../format/parse';
import { WcFieldControl } from './field-control';
import { WC_INPUT_ATTRS, WcParseResult, WcTextControlBase } from './text-control-base';

const AFFIX_STYLES = `
  :host { display: flex; align-items: center; gap: var(--wc-space-1); flex: 1 1 auto; min-width: 0; }
  .wc-affix { color: var(--wc-color-text-secondary); font: var(--wc-type-body-m); white-space: nowrap; }
  .wc-note { color: var(--wc-color-text-secondary); font: var(--wc-type-body-s); white-space: nowrap; }
  .wc-step {
    display: inline-grid; place-items: center; flex: none;
    width: 28px; height: 28px; padding: 0; border: 0; border-radius: var(--wc-radius-inner);
    background: var(--color-aurum-50); color: var(--color-icon-action); cursor: pointer;
  }
  .wc-step:hover { background: var(--color-aurum-100); }
  .wc-step:disabled { color: var(--color-icon-disabled); background: transparent; cursor: not-allowed; }
`;

/**
 * B9.21 Currency input in the market's currency (D-003: £ for the UK default, ₹ for India). Value is an
 * integer in minor units (pence, paise; no floating-point error). Accepts digits, one point, commas,
 * spaces, the currency symbol and (if allowed) a minus; "1,234.5" -> 123450. Raw `1234.50` while focused,
 * grouped on blur in the market's style (`1,234.50`, India `12,34,567.50`); rounds to 2 dp and says so.
 * The inputs `wholePounds` and the "pence" wording in names are kept from WealthConnect (backlog).
 */
@Component({
  selector: 'wc-currency-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: WcFieldControl, useExisting: forwardRef(() => WcCurrencyInput) }],
  template: `
    <span class="wc-affix" aria-hidden="true">{{ symbol() }}</span>
    <input ${WC_INPUT_ATTRS} inputmode="decimal" autocomplete="off" class="wc-input wc-input--numeric" />
    @if (roundedNote()) {
      <span class="wc-note" aria-live="polite">{{ roundedNote() }}</span>
    }
    @if (suffix()) {
      <span class="wc-affix">{{ suffix() }}</span>
    }
  `,
  styles: AFFIX_STYLES,
})
export class WcCurrencyInput extends WcTextControlBase<number> {
  /** Defaults to the market's currency. */
  readonly currency = input<string>(inject(WC_MARKET).currency.code);
  /** Limits in minor units (pence, paise). */
  readonly min = input<number | null>(null);
  readonly max = input<number | null>(null);
  readonly allowNegative = input<boolean>(false);
  readonly wholePounds = input<boolean>(false);
  readonly suffix = input<string>('');

  protected readonly symbol = computed(() => wcCurrencySymbol(this.currency()));
  protected readonly roundedNote = signal('');

  protected parse(text: string): WcParseResult<number> {
    const r = parseMoney(text, { allowNegative: this.allowNegative() });
    this.roundedNote.set('');
    if (r.invalid) {
      return { value: null, error: r.negative ? { wcMoneyNegative: true } : { wcMoney: true } };
    }
    let pence = r.pence;
    if (pence !== null && this.wholePounds()) {
      pence = Math.round(pence / 100) * 100;
    }
    if (r.rounded && pence !== null) {
      this.roundedNote.set(`Rounded to ${formatMoney(pence / 100, { currency: this.currency() })}`);
    }
    const min = this.min();
    const max = this.max();
    if (pence !== null && min !== null && pence < min) {
      return { value: pence, error: { wcMoneyMin: { min } } };
    }
    if (pence !== null && max !== null && pence > max) {
      return { value: pence, error: { wcMoneyMax: { max } } };
    }
    return { value: pence, error: null };
  }

  protected display(value: number | null, focused: boolean): string {
    return focused ? penceToPlain(value) : penceToGrouped(value, this.wholePounds());
  }

  protected override handleFocus(): void {
    this.roundedNote.set('');
    super.handleFocus();
  }
}

/**
 * B9.22 Percentage input. Value in percent units (4.25 means 4.25%), `decimals` fixed per field,
 * range 0-100 unless set. The "%" suffix is aria-hidden; the label should say "per cent" if needed.
 */
@Component({
  selector: 'wc-percentage-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: WcFieldControl, useExisting: forwardRef(() => WcPercentageInput) }],
  template: `
    <input ${WC_INPUT_ATTRS} inputmode="decimal" autocomplete="off" class="wc-input wc-input--numeric wc-input--end" />
    <span class="wc-affix" aria-hidden="true">%</span>
  `,
  styles: AFFIX_STYLES,
})
export class WcPercentageInput extends WcTextControlBase<number> {
  readonly min = input<number>(0);
  readonly max = input<number>(100);
  readonly decimals = input<number>(2);
  readonly allowNegative = input<boolean>(false);

  protected parse(text: string): WcParseResult<number> {
    const r = parseNumber(text, { decimals: this.decimals(), allowNegative: this.allowNegative() });
    if (r.invalid) {
      return { value: null, error: { wcPercent: true } };
    }
    if (r.value !== null && (r.value < this.min() || r.value > this.max())) {
      return { value: r.value, error: { wcPercentRange: { min: this.min(), max: this.max() } } };
    }
    return { value: r.value, error: null };
  }

  protected display(value: number | null, focused: boolean): string {
    if (value === null) {
      return '';
    }
    return focused ? String(value) : formatNumber(value, this.decimals()).replace('−', '-');
  }
}

/**
 * B4.5 Number input: counts and quantities. `type="text" inputmode="numeric"` (never type=number),
 * value right-aligned, optional unit suffix; `stepper` adds - / + buttons and spinbutton semantics.
 */
@Component({
  selector: 'wc-number-input',
  imports: [WcIcon, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: WcFieldControl, useExisting: forwardRef(() => WcNumberInput) }],
  template: `
    @if (stepper()) {
      <button type="button" class="wc-step" tabindex="-1" [attr.aria-label]="'wc.numberInput.decrease' | transloco" [disabled]="disabled() || atMin()" (click)="step(-1)">
        <wc-icon [icon]="minusIcon" size="xs" />
      </button>
    }
    <input
      ${WC_INPUT_ATTRS}
      [attr.inputmode]="decimals() > 0 ? 'decimal' : 'numeric'"
      autocomplete="off"
      class="wc-input wc-input--numeric wc-input--end"
      [attr.role]="stepper() ? 'spinbutton' : null"
      [attr.aria-valuemin]="stepper() ? min() : null"
      [attr.aria-valuemax]="stepper() ? max() : null"
      [attr.aria-valuenow]="stepper() ? value() : null"
      (keydown)="onKey($event)"
    />
    @if (unit()) {
      <span class="wc-affix">{{ unit() }}</span>
    }
    @if (stepper()) {
      <button type="button" class="wc-step" tabindex="-1" [attr.aria-label]="'wc.numberInput.increase' | transloco" [disabled]="disabled() || atMax()" (click)="step(1)">
        <wc-icon [icon]="plusIcon" size="xs" />
      </button>
    }
  `,
  styles: AFFIX_STYLES,
})
export class WcNumberInput extends WcTextControlBase<number> {
  readonly min = input<number | null>(null);
  readonly max = input<number | null>(null);
  // eslint-disable-next-line @angular-eslint/no-input-rename -- mirrors the native attribute name
  readonly stepSize = input<number>(1, { alias: 'step' });
  readonly decimals = input<number>(0);
  readonly unit = input<string>('');
  readonly stepper = input<boolean>(false);
  readonly allowNegative = input<boolean>(false);

  protected readonly minusIcon = LucideMinus;
  protected readonly plusIcon = LucidePlus;
  protected readonly atMin = computed(() => this.min() !== null && (this.value() ?? 0) <= this.min()!);
  protected readonly atMax = computed(() => this.max() !== null && (this.value() ?? 0) >= this.max()!);

  protected override handleInput(text: string): void {
    // Invalid characters are ignored on input (B4.5).
    const clean = sanitiseNumeric(text, this.decimals() > 0, this.allowNegative());
    const el = this.inputEl()?.nativeElement;
    if (el && clean !== text) {
      el.value = clean;
    }
    super.handleInput(clean);
  }

  protected parse(text: string): WcParseResult<number> {
    const r = parseNumber(text, { decimals: this.decimals(), allowNegative: this.allowNegative() });
    if (r.invalid) {
      return { value: null, error: { wcNumber: true } };
    }
    const min = this.min();
    const max = this.max();
    if (r.value !== null && min !== null && r.value < min) {
      return { value: r.value, error: { min: { min, actual: r.value } } };
    }
    if (r.value !== null && max !== null && r.value > max) {
      return { value: r.value, error: { max: { max, actual: r.value } } };
    }
    return { value: r.value, error: null };
  }

  protected display(value: number | null, focused: boolean): string {
    if (value === null) {
      return '';
    }
    return focused ? String(value) : formatNumber(value, this.decimals()).replace('−', '-');
  }

  protected step(direction: 1 | -1, multiplier = 1): void {
    let next = (this.value() ?? 0) + direction * this.stepSize() * multiplier;
    const min = this.min();
    const max = this.max();
    if (min !== null) {
      next = Math.max(min, next);
    }
    if (max !== null) {
      next = Math.min(max, next);
    }
    this.commit(Number(next.toFixed(this.decimals())));
  }

  protected onKey(e: KeyboardEvent): void {
    if (!this.stepper()) {
      return;
    }
    const map: Record<string, [1 | -1, number]> = {
      ArrowUp: [1, 1],
      ArrowDown: [-1, 1],
      PageUp: [1, 10],
      PageDown: [-1, 10],
    };
    const hit = map[e.key];
    if (hit) {
      e.preventDefault();
      this.step(hit[0], hit[1]);
    }
  }
}
