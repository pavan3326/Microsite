import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { CommercialApi } from '@wc/api/lib/domains/commercial/commercial.api';
import type { CommercialProposal, DiscountGuidance } from '@wc/api/lib/domains/commercial/commercial.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { commercialContext, commercialProblemText } from './commercial-context';

@Component({
  selector: 'ds-discount-approval',
  imports: [FormsModule, DatePipe, TranslocoPipe, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./commercial.scss'],
  templateUrl: './discount-approval.page.html',
})
export class DiscountApprovalPage {
  private readonly api = inject(CommercialApi);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = commercialContext();
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly items = signal<readonly CommercialProposal[]>([]);
  protected readonly guidance = signal<DiscountGuidance | null>(null);
  protected readonly selectedId = signal('');
  protected readonly discountPct = signal(10);
  protected readonly reason = signal('');
  protected readonly decisionNote = signal('');
  protected readonly busy = signal(false);
  protected readonly notice = signal('');
  constructor() { void this.load(); }
  protected get current(): CommercialProposal | null { return this.items().find((p) => p.id === this.selectedId()) ?? this.items()[0] ?? null; }
  protected get canRequest(): boolean { return this.ctx.hasRole('COM'); }
  protected get canDecide(): boolean { return this.ctx.hasRole('BUH') || this.ctx.hasRole('FAP'); }
  protected get canApproveExecutive(): boolean { return this.ctx.hasRole('FAP'); }
  protected hasPending(p: CommercialProposal): boolean { return p.discounts.some((d) => d.status === 'pending'); }
  protected async load(): Promise<void> {
    this.state.set('loading'); this.error.set('');
    try {
      const result = await firstValueFrom(this.api.listProposals());
      this.items.set(result.items); this.guidance.set(result.discountGuidance); this.selectedId.set(result.items[0]?.id ?? ''); this.state.set('ready');
    } catch (e) { this.error.set(commercialProblemText(e, this.i18n.translate('commercial.common.loadError'))); this.state.set('error'); }
  }
  protected select(id: string): void { this.selectedId.set(id); this.decisionNote.set(''); }
  protected money(p: CommercialProposal): string { return new Intl.NumberFormat('en-GB', { style: 'currency', currency: p.currency, maximumFractionDigits: 0 }).format(p.yearOneTotal); }
  protected async request(): Promise<void> {
    const p = this.current;
    if (!p || this.busy() || !this.canRequest) return;
    this.busy.set(true); this.error.set('');
    try {
      const updated = await firstValueFrom(this.api.requestDiscount(p.id, p.version, { discountPct: Number(this.discountPct()), reason: this.reason() }));
      this.replace(updated); this.reason.set(''); this.notice.set(this.i18n.translate('commercial.discount.submitted'));
    } catch (e) { this.error.set(commercialProblemText(e, this.i18n.translate('commercial.common.saveError'))); }
    finally { this.busy.set(false); }
  }
  protected async decide(requestId: string, decision: 'approve' | 'reject'): Promise<void> {
    const p = this.current;
    if (!p || this.busy() || !this.canDecide) return;
    this.busy.set(true); this.error.set('');
    try {
      const updated = await firstValueFrom(this.api.decideDiscount(p.id, requestId, p.version, decision, this.decisionNote()));
      this.replace(updated); this.decisionNote.set(''); this.notice.set(this.i18n.translate(decision === 'approve' ? 'commercial.discount.approved' : 'commercial.discount.rejected'));
    } catch (e) { this.error.set(commercialProblemText(e, this.i18n.translate('commercial.common.saveError'))); }
    finally { this.busy.set(false); }
  }
  private replace(updated: CommercialProposal): void { this.items.update((rows) => rows.map((p) => p.id === updated.id ? updated : p)); }
}
