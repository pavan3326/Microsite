import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { WcLabelPipe } from '../core/text';
import { WcRowGroup } from './table.models';

/**
 * A data-table group heading (`wc-data-table` `groupBy`; ported from WealthConnect, UX review 6 Oct 2026): a quiet band with the group's
 * label and its whole-result count; the error tone marks an urgent group (Overdue). Internal to the table.
 */
@Component({
  selector: 'wc-dt-group',
  imports: [WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': '"wc-dt-group is-" + (group().tone ?? "neutral")' },
  template: `
    <span class="wc-dt-group__label">{{ group().label | wcLabel }}</span>&ngsp;<!-- i18n-ok: word space -->
    @if (group().count !== undefined && group().count !== null) {
      <span class="wc-dt-group__count">{{ group().count }}</span>
    }
  `,
  styles: `
    :host {
      display: flex; align-items: center; gap: 4px; padding: 6px var(--wc-table-cell-padding-inline);
      background: var(--color-slate-25);
      color: var(--color-subheading); font: var(--wc-type-body-s-bold);
    }
    .wc-dt-group__count {
      min-width: 24px; padding: 0 6px; border-radius: var(--wc-radius-pill); background: var(--color-slate-100);
      color: var(--color-heading); text-align: center; font-variant-numeric: var(--wc-numeric);
    }
    :host(.is-error) .wc-dt-group__label { color: var(--color-status-error); }
    :host(.is-error) .wc-dt-group__count { background: var(--wc-color-status-error-tint); color: var(--color-status-error); }
    :host(.is-warning) .wc-dt-group__count { background: var(--wc-color-status-warning-tint); }
  `,
})
export class WcDataTableGroup {
  readonly group = input.required<WcRowGroup>();
}
