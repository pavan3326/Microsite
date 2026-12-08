import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { TranslocoPipe } from '@jsverse/transloco';
import type { BidLine } from '@wc/api/lib/domains/bid/bid.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcDialogShell } from '@wc/ui/lib/overlays';

export interface BulkAcceptDialogData {
  readonly lines: readonly BidLine[];
  readonly held: { readonly needs: number; readonly costs: number; readonly other: number };
  /** Who is accepting, for the record line. */
  readonly me: string;
}

/**
 * DS-BID-05 Bulk accept under policy (slice 1b). The prototype's dialog (openBulk): the stated policy, how many lines
 * it approves in one step that can be undone, what it holds back, and every line by ref so any can be opened first.
 * Closes with `{ accept: true }`, `{ spot: ref }` to look at one line first, or nothing.
 */
@Component({
  selector: 'ds-bulk-accept',
  imports: [WcDialogShell, WcButton, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-dialog [title]="'workbench.bulk.title' | transloco">
      <div class="bulk" data-testid="DS-BID-05__dialog">
        <div class="bulk__policy">
          <b>{{ 'workbench.bulk.policyTitle' | transloco }}</b>
          <ul>
            <li>{{ 'workbench.bulk.rule1' | transloco }}</li>
            <li>{{ 'workbench.bulk.rule2' | transloco }}</li>
            <li>{{ 'workbench.bulk.rule3' | transloco }}</li>
            <li>{{ 'workbench.bulk.rule4' | transloco }}</li>
          </ul>
        </div>
        <div class="bulk__nums">
          <div class="bulk__num"><b>{{ data.lines.length }}</b><span>{{ 'workbench.bulk.accepted' | transloco }}</span></div>
          <div class="bulk__num"><b>{{ data.held.needs + data.held.costs + data.held.other }}</b><span>{{ 'workbench.bulk.held' | transloco: { needs: data.held.needs, costs: data.held.costs } }}</span></div>
        </div>
        <p class="bulk__refs">
          @for (l of data.lines; track l.ref; let last = $last) {
            <button type="button" class="bulk__link" (click)="ref.close({ accept: false, spot: l.ref })">{{ l.ref }}</button>@if (!last) {<span>, </span>}
          }
        </p>
        <p class="bulk__rec">{{ 'workbench.bulk.recorded' | transloco: { name: data.me } }}</p>
      </div>
      <div wcDialogFooter class="bulk__foot">
        <button wcButton variant="ghost" type="button" (click)="ref.close()">{{ 'workbench.bulk.cancel' | transloco }}</button>
        <button wcButton variant="primary" type="button" (click)="ref.close({ accept: true })" data-testid="DS-BID-05__confirm">
          {{ data.lines.length === 1 ? ('workbench.bulk.confirmOne' | transloco) : ('workbench.bulk.confirm' | transloco: { n: data.lines.length }) }}
        </button>
      </div>
    </wc-dialog>
  `,
  styles: `
    .bulk { display: grid; gap: var(--wc-space-4); font: var(--wc-type-body-m); color: var(--color-body-m); }
    .bulk__policy { background: var(--color-bg); border: 1px solid var(--color-divider); border-radius: var(--wc-radius-card); padding: var(--wc-space-3) var(--wc-space-4); }
    .bulk__policy b { color: var(--color-heading); }
    .bulk__policy ul { margin: var(--wc-space-2) 0 0; padding-left: var(--wc-space-5); display: grid; gap: var(--wc-space-1); }
    .bulk__nums { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: var(--wc-space-3); }
    .bulk__num { border: 1px solid var(--color-divider); border-radius: var(--wc-radius-card); padding: var(--wc-space-3); display: grid; gap: var(--wc-space-1); }
    .bulk__num b { font: var(--wc-type-kpi); color: var(--color-heading); font-variant-numeric: tabular-nums; }
    .bulk__num span { font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    .bulk__refs { margin: 0; line-height: 1.8; }
    .bulk__link { background: none; border: 0; padding: 0; font: inherit; font-weight: 700; color: var(--color-text-link); text-decoration: underline; cursor: pointer; border-radius: 2px; }
    .bulk__link:focus-visible { outline: var(--wc-focus-ring-width) solid var(--wc-color-focus-ring); outline-offset: 2px; }
    .bulk__rec { margin: 0; font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    .bulk__foot { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--wc-space-3); width: 100%; }
  `,
})
export class BulkAcceptDialog {
  protected readonly data = inject<BulkAcceptDialogData>(MAT_DIALOG_DATA);
  protected readonly ref = inject<MatDialogRef<BulkAcceptDialog, { accept: boolean; spot?: string }>>(MatDialogRef);
}
