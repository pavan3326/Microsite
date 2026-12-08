import { WcLabelPipe } from '../core/text';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, model, output } from '@angular/core';
import { WcButton } from '../actions/button.component';
import { WcMenuItem } from '../core/types';
import { formatNumber } from '../format/format';

/**
 * B6.5 Bulk action bar: replaces the toolbar while rows are selected (LT-10). "{n} selected" ·
 * "Select all 1,312 matching" once the page is fully selected · actions (ghost; destructive last,
 * danger-ghost) · Cancel. Sticky at the bottom on phones (RS-05). Announces on appearance.
 */
@Component({
  selector: 'wc-bulk-action-bar',
  imports: [WcButton, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-bulk-bar', role: 'region', '[attr.aria-label]': 'regionLabel' },
  template: `
    <span class="wc-bulk__count">{{ countText() }}</span>
    @if (canSelectAll()) {
      <button type="button" class="wc-bulk__link" (click)="allMatching.set(true)">{{ 'wc.bulkBar.selectAll' | transloco: { count: fmt(total()) } }}</button>
    } @else if (allMatching()) {
      <button type="button" class="wc-bulk__link" (click)="allMatching.set(false)">{{ 'wc.bulkBar.selectPage' | transloco }}</button>
    }
    <span class="wc-bulk__actions">
      @for (a of ordered(); track a.id) {
        <button
          wcButton
          size="small"
          [variant]="a.destructive ? 'danger-ghost' : 'ghost'"
          [disabledReason]="a.disabledReason ?? ''"
          (click)="act.emit(a.id)"
        >
          {{ a.label | wcLabel }}
        </button>
      }
      <button wcButton size="small" variant="tertiary" (click)="cancelled.emit()">{{ 'common.cancel' | transloco }}</button>
    </span>
  `,
  styles: `
    :host {
      display: flex; align-items: center; flex-wrap: wrap; gap: var(--wc-space-2) var(--wc-space-4);
      min-height: 54px; padding: 8px 20px; background: var(--color-aurum-50); border-bottom: 1px solid var(--color-aurum-200);
    }
    .wc-bulk__count { font: var(--wc-type-body-m-bold); color: var(--color-aurum-900); font-variant-numeric: var(--wc-numeric); }
    .wc-bulk__link { padding: 0; border: 0; background: none; color: var(--color-text-link); font: var(--wc-type-body-m-bold); cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
    .wc-bulk__actions { display: flex; flex-wrap: wrap; gap: var(--wc-space-2); margin-inline-start: auto; }
    @media (max-width: 599.98px) {
      :host {
        position: fixed; inset-inline-start: 0; inset-inline-end: 0; bottom: 0; z-index: var(--wc-z-sticky);
        padding: 12px 16px calc(12px + env(safe-area-inset-bottom, 0px));
        border-top: 1px solid var(--color-aurum-200); border-bottom: 0; box-shadow: var(--wc-elevation-3);
      }
      .wc-bulk__actions { margin-inline-start: 0; width: 100%; }
    }
  `,
})
export class WcBulkActionBar implements OnInit {
  readonly count = input.required<number>();
  readonly total = input<number>(0);
  /** Rows on the current page - "Select all matching" appears once they are all selected. */
  readonly pageSize = input<number>(0);
  readonly allMatching = model<boolean>(false);
  readonly actions = input<WcMenuItem[]>([]);
  readonly noun = input<string>('');
  readonly act = output<string>();
  readonly cancelled = output<void>();

  private readonly announcer = inject(LiveAnnouncer);
  private readonly i18n = inject(TranslocoService);
  protected readonly regionLabel = this.i18n.translate('wc.bulkBar.label');
  protected readonly fmt = formatNumber;
  protected readonly ordered = computed(() => [
    ...this.actions().filter((a) => !a.destructive),
    ...this.actions().filter((a) => a.destructive),
  ]);
  protected readonly countText = computed(() =>
    this.allMatching()
      ? this.i18n.translate('wc.bulkBar.allSelected', { count: formatNumber(this.total()) })
      : this.i18n.translate('wc.bulkBar.selected', { count: formatNumber(this.count()) }),
  );
  protected readonly canSelectAll = computed(
    () => !this.allMatching() && this.total() > this.count() && this.pageSize() > 0 && this.count() >= this.pageSize(),
  );

  ngOnInit(): void {
    this.announcer.announce(this.i18n.translate('wc.bulkBar.announce', { count: this.count() }), 'polite');
  }
}
