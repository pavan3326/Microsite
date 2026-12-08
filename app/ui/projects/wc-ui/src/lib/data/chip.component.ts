import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';
import { LucideCheck, LucideChevronDown, LucideX } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { formatNumber } from '../format/format';

export type WcChipVariant = 'filter-applied' | 'filter-toggle' | 'input' | 'dropdown';

/**
 * B5.4 Chip: interactive pill - an applied filter ("Stage: Plan" with remove), a quick-filter
 * toggle with a count ("Overdue (12)"), a value inside a multi-select, or a dropdown chip.
 * Removing a chip emits `remove`; the owner moves focus to the next chip or "Clear all" (UX 49).
 */
@Component({
  selector: 'wc-chip',
  imports: [WcIcon, MatTooltip, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-chip',
    '[class]': '"wc-chip--" + variant()',
    '[class.is-selected]': 'selected() || variant() === "filter-applied"',
    '[class.is-small]': 'small()',
  },
  template: `
    @if (variant() === 'filter-applied' || variant() === 'input') {
      <span class="wc-chip__body" [matTooltip]="truncated() ? label() : ''">{{ shown() }}</span>
      <button type="button" class="wc-chip__remove wc-hit"[attr.aria-label]="'wc.chip.remove' | transloco: { label: label() }" [disabled]="disabled()" (click)="remove.emit()">
        <wc-icon [icon]="xIcon" [size]="14" />
      </button>
    } @else {
      <button
        type="button"
        class="wc-chip__body wc-chip__button wc-hit"
        [disabled]="disabled()"
        [attr.aria-pressed]="variant() === 'filter-toggle' ? selected() : null"
        [attr.aria-haspopup]="variant() === 'dropdown' ? 'menu' : null"
        [attr.aria-label]="accessibleLabel() || null"
        (click)="onClick()"
      >
        <!-- Decision GAP-72 (5 Oct 2026): a selected filter toggle carries a leading check, so its state is not colour alone (WCAG 1.4.1). -->
        @if (variant() === 'filter-toggle' && selected()) {
          <wc-icon class="wc-chip__check" [icon]="checkIcon" [size]="14" data-testid="wc-chip__check" />
        }
        <ng-content select="[wcChipLead]" />
        {{ shown() }}
        @if (count() !== null) {
          <span class="wc-chip__count">{{ countText() }}</span>
        }
        @if (variant() === 'dropdown') {
          <wc-icon [icon]="chevron" [size]="14" />
        }
      </button>
    }
  `,
  styles: `
    :host {
      --_h: 30px;
      display: inline-flex; align-items: center; flex: none; height: max(var(--_h), var(--wc-target-min));      border: 1px solid var(--color-slate-300); border-radius: var(--wc-radius-pill); background: var(--color-container);
      color: var(--color-slate-950); font: var(--wc-type-body-s-bold); white-space: nowrap;
      transition: background-color var(--wc-motion-control) ease, border-color var(--wc-motion-control) ease;
    }
    :host(.is-small) { --_h: 24px; }
    :host(:hover) { background: var(--color-aurum-50); border-color: var(--color-aurum-500); }
    :host(.is-selected) { background: var(--color-aurum-100); border-color: var(--color-aurum-600); color: var(--color-aurum-900); }
    .wc-chip__body { display: inline-flex; align-items: center; gap: 6px; height: 100%; padding: 0 12px; }
    :host(.wc-chip--filter-applied) .wc-chip__body, :host(.wc-chip--input) .wc-chip__body { padding-inline-end: 2px; }
    .wc-chip__button { border: 0; border-radius: inherit; background: none; color: inherit; font: inherit; cursor: pointer; }
    .wc-chip__button:disabled { color: var(--color-slate-400); cursor: not-allowed; }
    .wc-chip__count { font-weight: 400; color: var(--wc-color-text-secondary); font-variant-numeric: var(--wc-numeric); }
    :host(.is-selected) .wc-chip__count { color: var(--color-aurum-800); }
    .wc-chip__remove {
      display: inline-grid; place-items: center; width: 20px; height: 20px; margin-inline-end: 5px; padding: 0; border: 0;
      border-radius: var(--wc-radius-pill); background: none; color: var(--color-icon-default); cursor: pointer;
    }
    .wc-chip__remove:hover { color: var(--color-error-600); background: var(--color-error-100); }
  `,
})
export class WcChip {
  readonly label = input.required<string>();
  readonly variant = input<WcChipVariant>('filter-toggle');
  readonly selected = model<boolean>(false);
  readonly count = input<number | null>(null);
  readonly disabled = input<boolean>(false);
  readonly small = input<boolean>(false);
  readonly accessibleLabel = input<string>('');
  readonly remove = output<void>();
  readonly activate = output<void>();

  protected readonly xIcon = LucideX;
  protected readonly checkIcon = LucideCheck;
  protected readonly chevron = LucideChevronDown;
  protected readonly truncated = computed(() => this.label().length > 32);
  protected readonly shown = computed(() => (this.truncated() ? `${this.label().slice(0, 31)}…` : this.label()));
  protected readonly countText = computed(() => `(${formatNumber(this.count())})`);

  protected onClick(): void {
    if (this.variant() === 'filter-toggle') {
      this.selected.set(!this.selected());
    }
    this.activate.emit();
  }
}
