import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, effect, inject, input, model, output, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { WcLabelPipe, isWcTextKey } from '../core/text';
import { WcButton } from '../actions/button.component';
import { WcOption } from '../core/types';
import { WcCheckboxGroup, WcRadioGroup, WcToggle } from '../forms/choice-controls.component';
import { WcDateRangeInput } from '../forms/date-range-input.component';
import { WcField } from '../forms/field.component';
import { formatNumber } from '../format/format';
import { WC_SIDE_PANEL_DATA, WcSidePanel, WcSidePanelRef, WcSidePanelShell } from '../overlays/side-panel';
import { WcFacet, WcFilterValue } from './table.models';

/**
 * B6.3 Filter panel (the advanced set behind "Filters" / "More filters", LT-08). One control per
 * facet: single (radios), multi (checkboxes with counts, OR within a facet), toggle and date range.
 * Facets combine with AND. `draft` holds the unapplied state; Apply and Clear all live in the host
 * drawer's footer (WcFilterDrawer) or in this component when `showActions` is set.
 */
@Component({
  selector: 'wc-filter-panel',
  imports: [WcCheckboxGroup, WcRadioGroup, WcToggle, WcDateRangeInput, WcField, WcButton, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-filter-panel' },
  template: `
    @for (f of facets(); track f.id) {
      <div class="wc-fp__facet">
        @switch (f.kind) {
          @case ('multi') {
            <wc-checkbox-group [legend]="f.label | wcLabel" [options]="options(f)" [value]="arrayValue(f.id)" (valueChange)="set(f.id, $event)" />
          }
          @case ('single') {
            <wc-radio-group [legend]="f.label | wcLabel" [options]="options(f)" [value]="stringValue(f.id)" (valueChange)="set(f.id, $event)" />
          }
          @case ('toggle') {
            <wc-toggle [label]="f.label | wcLabel" [value]="!!draft()[f.id]" (valueChange)="set(f.id, $event)" />
          }
          @case ('date-range') {
            <wc-field [label]="f.label | wcLabel">
              <wc-date-range-input [value]="$any(draft()[f.id]) ?? { start: null, end: null }" (valueChange)="set(f.id, $event)" />
            </wc-field>
          }
        }
      </div>
    }
    @if (showActions()) {
      <div class="wc-fp__actions">
        <button wcButton variant="tertiary" (click)="clear()">{{ 'wc.filterPanel.clearAll' | transloco }}</button>
        <button wcButton variant="primary" (click)="applied.emit(draft())">{{ 'wc.filterPanel.apply' | transloco }}</button>
      </div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: var(--wc-space-6); }
    .wc-fp__facet { padding-bottom: var(--wc-space-4); border-bottom: 1px solid var(--color-divider); }
    .wc-fp__facet:last-of-type { border-bottom: 0; }
    .wc-fp__actions { display: flex; justify-content: flex-end; gap: var(--wc-space-3); }
  `,
})
export class WcFilterPanel {
  readonly facets = input.required<WcFacet[]>();
  readonly value = input<WcFilterValue>({});
  readonly draft = model<WcFilterValue>({});
  readonly showActions = input<boolean>(false);
  readonly applied = output<WcFilterValue>();
  private readonly i18n = inject(TranslocoService);

  constructor() {
    effect(() => {
      const v = this.value();
      untracked(() => this.draft.set({ ...v }));
    });
  }

  protected options(f: WcFacet): WcOption<string>[] {
    return (f.options ?? []).map((o) => {
      const label = isWcTextKey(o.label) ? this.i18n.translate(o.label) : o.label;
      return {
        value: o.value,
        label: o.count !== undefined ? this.i18n.translate('wc.filterPanel.optionCount', { label, count: formatNumber(o.count) }) : label,
      };
    });
  }

  protected arrayValue(id: string): string[] {
    const v = this.draft()[id];
    return Array.isArray(v) ? (v as string[]) : [];
  }

  protected stringValue(id: string): string | null {
    const v = this.draft()[id];
    return typeof v === 'string' ? v : null;
  }

  protected set(id: string, v: unknown): void {
    this.draft.update((d) => ({ ...d, [id]: v }));
  }

  clear(): void {
    this.draft.set({});
  }
}

interface WcFilterDrawerData {
  facets: WcFacet[];
  value: WcFilterValue;
  title: string;
  resultCount?: (v: WcFilterValue) => number;
}

/** The filter side panel: facets, sticky footer [Clear all] [Apply] (modal; full screen on phones). */
@Component({
  selector: 'wc-filter-drawer',
  imports: [WcSidePanelShell, WcFilterPanel, WcButton, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-side-panel [title]="data.title | wcLabel">
      <wc-filter-panel #panel [facets]="data.facets" [value]="data.value" [(draft)]="draftValue" />
      <div wcPanelFooter class="wc-fd__footer">
        <button wcButton variant="tertiary" (click)="panel.clear()">{{ 'wc.filterPanel.clearAll' | transloco }}</button>
        <button wcButton variant="primary" (click)="ref.forceClose(draftValue)">{{ 'wc.filterPanel.applyFilters' | transloco }}</button>
      </div>
    </wc-side-panel>
  `,
  styles: `
    :host { display: block; height: 100%; }
    .wc-fd__footer { display: flex; justify-content: space-between; width: 100%; }
  `,
})
export class WcFilterDrawer {
  protected readonly data = inject<WcFilterDrawerData>(WC_SIDE_PANEL_DATA);
  protected readonly ref = inject<WcSidePanelRef<WcFilterValue>>(WcSidePanelRef);
  protected draftValue: WcFilterValue = { ...this.data.value };
}

/** Open the filter drawer; resolves with the applied value, or undefined when closed without applying. */
export function wcOpenFilterDrawer(
  panel: WcSidePanel,
  options: { facets: WcFacet[]; value: WcFilterValue; title?: string; urlKey?: string },
): Promise<WcFilterValue | undefined> {
  const ref = panel.open<WcFilterDrawer, WcFilterDrawerData, WcFilterValue>(WcFilterDrawer, {
    data: { facets: options.facets, value: options.value, title: options.title ?? 'wc.filterPanel.title' },
    modal: true,
    urlKey: options.urlKey ?? 'filters',
    label: options.title ?? 'wc.filterPanel.title',
  });
  return firstValueFrom(ref.afterClosed());
}
