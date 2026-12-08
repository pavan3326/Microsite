import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';
import { WC_DASH, WC_MINUS, WcMoneyVariant, formatMoney } from '../format/format';
import { WC_MARKET, wcDecimalParts } from '../format/market';

/**
 * B9.5 Money display. Tabular numerals; negatives carry the true minus (U+2212) and - only when
 * `adverse` - the money-negative colour (FD-05: colour follows meaning, never colour alone).
 * Positive values are never green. Null renders "—" read as "Not available" (FD-01); `short`
 * (tiles and axes only) keeps the full value in the tooltip and accessible name.
 */
@Component({
  selector: 'wc-money',
  imports: [MatTooltip, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-money',
    '[class.wc-money--negative]': 'negative() && adverse()',
  },
  template: `@switch (kind()) {
    @case ('missing') {<span aria-hidden="true">{{ dash }}</span><span class="wc-visually-hidden">{{ missingText() || ('wc.money.notAvailable' | transloco) }}</span>}
    @case ('na') {<span>{{ 'wc.money.notApplicable' | transloco }}</span>}
    @case ('mixed') {<span>{{ 'wc.money.mixed' | transloco }}</span>}
    @default {<span [attr.aria-hidden]="'true'" [matTooltip]="variant() === 'short' ? full() : ''">{{ text() }}</span><span class="wc-visually-hidden">{{ spoken() }}</span>}
  }@if (pending()) {<span class="wc-money__pending"> {{ 'wc.money.pending' | transloco }}</span>}`,
  styles: `
    :host { font-variant-numeric: var(--wc-numeric); white-space: nowrap; }
    :host(.wc-money--negative) { color: var(--wc-color-money-negative); }
    .wc-money__pending { font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
  `,
})
export class WcMoney {
  /**
   * Major units (pounds, rupees), or the contract's 2-dp decimal string (`"1250000.50"`, CR-T2), which is formatted
   * exactly from its digits. Use `amountMinor` for minor units (pence, paise).
   */
  readonly amount = input<number | string | null | undefined>(undefined);
  readonly amountMinor = input<number | null | undefined>(undefined);
  /** Defaults to the market's currency (D-003). */
  readonly currency = input<string>(inject(WC_MARKET).currency.code);
  readonly variant = input<WcMoneyVariant>('full');
  readonly pending = input<boolean>(false);
  readonly notApplicable = input<boolean>(false);
  readonly mixedCurrencies = input<boolean>(false);
  /** An adverse negative (loss, shortfall, overdrawn) is shown in the error colour (FD-05). */
  readonly adverse = input<boolean>(true);
  readonly missingText = input<string>('');
  private readonly i18n = inject(TranslocoService);

  protected readonly dash = WC_DASH;
  protected readonly value = computed<number | string | null>(() => {
    const minor = this.amountMinor();
    if (minor !== undefined) {
      return minor === null ? null : minor / 100;
    }
    const a = this.amount();
    // A decimal string that is not a number (or is blank) is missing, never zero.
    return typeof a === 'string' ? (wcDecimalParts(a, 2) ? a : null) : (a ?? null);
  });
  protected readonly kind = computed(() => {
    if (this.notApplicable()) {
      return 'na';
    }
    if (this.mixedCurrencies()) {
      return 'mixed';
    }
    return this.value() === null ? 'missing' : 'value';
  });
  protected readonly negative = computed(() => {
    const v = this.value();
    return typeof v === 'string' ? !!wcDecimalParts(v, 2)?.negative : (v ?? 0) < 0;
  });
  protected readonly text = computed(() => formatMoney(this.value(), { currency: this.currency(), variant: this.variant() }));
  protected readonly full = computed(() => formatMoney(this.value(), { currency: this.currency() }));
  /** Screen readers get "minus £1,250.00" / "minus ₹4,52,000.00" (some readers skip U+2212). */
  /** A `whole` amount is read as shown (whole units, N9); every other variant is read in full. */
  protected readonly spoken = computed(() => (this.variant() === 'whole' ? this.text() : this.full()).replace(WC_MINUS, this.i18n.translate('wc.money.minus') + ' '));
}
