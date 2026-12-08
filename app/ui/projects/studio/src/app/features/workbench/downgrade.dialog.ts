import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import type { BidLine, BidScale, Fit } from '@wc/api/lib/domains/bid/bid.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcField, WcInput } from '@wc/ui/lib/forms';
import { formatMoney } from '@wc/ui/lib/format/format';
import { WcDialogShell } from '@wc/ui/lib/overlays';
import { codeFor } from './workbench.model';

export interface DowngradeDialogData {
  readonly line: BidLine;
  readonly to: Fit;
  readonly scale: BidScale | null;
}

/**
 * Lowering a fit away from Extend, Roadmap or Partner (the prototype's openDowngrade). It shows what changes for the
 * bank and for us, and asks why; the service needs the reason (`downgradeReason`) and the product reviewer sees it.
 * Closes with the reason, or nothing to keep the fit.
 */
@Component({
  selector: 'ds-downgrade',
  imports: [WcDialogShell, WcButton, WcField, WcInput, FormsModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-dialog [title]="'workbench.downgrade.title' | transloco: { ref: data.line.ref, from: data.line.fit, to: data.to }">
      <div class="dg" data-testid="DS-BID-04__downgrade">
        <p>{{ (data.to === 'Standard' || data.to === 'Configure') ? ('workbench.downgrade.free' | transloco: { to: data.to }) : ('workbench.downgrade.commit' | transloco) }}</p>
        <dl class="dg__conseq">
          @for (r of rows(); track r.k) { <div><dt>{{ r.k }}</dt><dd>{{ r.v }}</dd></div> }
        </dl>
        <wc-field [label]="'workbench.downgrade.reason' | transloco" [required]="true" [hint]="'workbench.downgrade.reasonHint' | transloco" [maxLength]="2000">
          <textarea wcInput rows="3" [ngModel]="reason()" (ngModelChange)="reason.set($event)" data-testid="DS-BID-04__downgrade-reason"></textarea>
        </wc-field>
        <p class="dg__note">{{ 'workbench.downgrade.reviewer' | transloco }}</p>
      </div>
      <div wcDialogFooter class="dg__foot">
        <button wcButton variant="ghost" type="button" (click)="ref.close()">{{ 'workbench.downgrade.keep' | transloco: { fit: data.line.fit } }}</button>
        <button wcButton variant="primary" type="button" [disabledReason]="reason().trim() ? '' : ('workbench.downgrade.needsReason' | transloco)" (click)="ref.close(reason().trim())" data-testid="DS-BID-04__downgrade-save">
          {{ 'workbench.downgrade.change' | transloco }}
        </button>
      </div>
    </wc-dialog>
  `,
  styles: `
    .dg { display: grid; gap: var(--wc-space-4); font: var(--wc-type-body-m); color: var(--color-body-m); }
    .dg p { margin: 0; }
    .dg__conseq { margin: 0; border: 1px solid var(--color-divider); border-radius: var(--wc-radius-card); }
    .dg__conseq div { display: flex; justify-content: space-between; gap: var(--wc-space-3); padding: var(--wc-space-2) var(--wc-space-3); border-bottom: 1px solid var(--color-divider); }
    .dg__conseq div:last-child { border-bottom: 0; }
    .dg__conseq dd { margin: 0; font-weight: 700; color: var(--color-heading); text-align: right; font-variant-numeric: tabular-nums; }
    .dg__note { font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    .dg__foot { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--wc-space-3); width: 100%; }
  `,
})
export class DowngradeDialog {
  protected readonly data = inject<DowngradeDialogData>(MAT_DIALOG_DATA);
  protected readonly ref = inject<MatDialogRef<DowngradeDialog, string>>(MatDialogRef);
  private readonly i18n = inject(TranslocoService);
  protected readonly reason = signal('');

  protected readonly rows = computed(() => {
    const l = this.data.line;
    const from = codeFor(this.data.scale, l.fit);
    const to = codeFor(this.data.scale, this.data.to);
    const t = (k: string, p?: Record<string, unknown>) => this.i18n.translate('workbench.downgrade.' + k, p);
    const rows: { k: string; v: string }[] = [];
    if (from && to) {
      rows.push({ k: t('code'), v: t('codeTo', { from: from.code, to: to.code }) });
      rows.push({ k: t('score'), v: t('codeTo', { from: from.score, to: to.score }) });
    }
    const whole = (amount: string | undefined, currency: string | undefined) => (amount ? formatMoney(Number(amount), { currency, variant: 'whole' }) : '');
    if (l.fit === 'Extend' && l.costDays != null) rows.push({ k: t('leavesPrice'), v: [this.i18n.translate('workbench.age.days', { n: l.costDays }), whole(l.cost?.amount, l.cost?.currency)].filter(Boolean).join(', ') });
    if (l.fit === 'Roadmap' && l.promise) rows.push({ k: t('leavesContract'), v: l.promise.release });
    if (l.fit === 'Partner' && l.partnerCost) rows.push({ k: t('partnerCarry'), v: `${whole(l.partnerCost.amount, l.partnerCost.currency)} ${l.partnerCost.per ?? ''}`.trim() });
    return rows;
  });
}
