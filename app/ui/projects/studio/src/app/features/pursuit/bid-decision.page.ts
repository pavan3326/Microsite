import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { PursuitApi } from '@wc/api/lib/domains/pursuit/pursuit.api';
import type { OpportunityRecord } from '@wc/api/lib/domains/pursuit/pursuit.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcBanner } from '@wc/ui/lib/feedback';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { OfflineUploadPanel } from '../../shared/offline-upload-panel.component';
import { problemText, pursuitContext } from './pursuit-context';

@Component({
  selector: 'ds-bid-decision',
  imports: [FormsModule, TranslocoPipe, WcPageHeader, WcButton, WcBanner, WcSkeleton, WcState, OfflineUploadPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./pursuit.scss'],
  templateUrl: './bid-decision.page.html',
})
export class BidDecisionPage {
  private readonly api = inject(PursuitApi);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = pursuitContext();

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly items = signal<readonly OpportunityRecord[]>([]);
  protected readonly selectedRef = signal('');
  protected readonly verdict = signal<'bid' | 'no_bid'>('bid');
  protected readonly callDate = signal('2027-01-12');
  protected readonly rfpDueDate = signal('');
  protected readonly winThemes = signal('');
  protected readonly competitiveEdge = signal('');
  protected readonly commercialNotes = signal('');
  protected readonly busy = signal(false);

  protected readonly current = computed(() => this.items().find((o) => o.ref === this.selectedRef()) ?? this.items()[0] ?? null);
  protected readonly canRecommend = computed(() => this.ctx.hasRole('SEL') && this.current()?.outcome === 'open');
  protected readonly canAgree = computed(() => this.ctx.hasRole('BUH') && this.current()?.outcome === 'open');

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const res = await firstValueFrom(this.api.listOpportunities());
      this.items.set(res.items);
      const first = res.items.find((o) => o.outcome === 'open') ?? res.items[0];
      if (first) this.select(first.ref);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected select(ref: string): void {
    this.selectedRef.set(ref);
    const opp = this.items().find((o) => o.ref === ref);
    if (!opp) return;
    this.verdict.set(opp.bidDecision.verdict === 'no_bid' ? 'no_bid' : 'bid');
    this.callDate.set(opp.bidDecision.callDate ?? '2027-01-12');
    this.rfpDueDate.set(opp.bidDecision.rfpDueDate ?? '');
    this.winThemes.set(opp.bidDecision.winThemes ?? '');
    this.competitiveEdge.set(opp.bidDecision.competitiveEdge ?? '');
    this.commercialNotes.set(opp.bidDecision.commercialNotes ?? '');
  }

  private replace(updated: OpportunityRecord): void {
    this.items.update((list) => list.map((o) => (o.ref === updated.ref ? updated : o)));
    this.select(updated.ref);
  }

  protected async submit(mode: 'recommend' | 'agree'): Promise<void> {
    const opp = this.current();
    if (!opp || this.busy()) return;
    this.busy.set(true);
    try {
      const updated = await firstValueFrom(
        this.api.recordBidDecision(opp.ref, opp.version, {
          mode,
          verdict: this.verdict(),
          callDate: this.callDate(),
          rfpDueDate: this.rfpDueDate() || undefined,
          winThemes: this.winThemes(),
          competitiveEdge: this.competitiveEdge(),
          commercialNotes: this.commercialNotes(),
        }),
      );
      this.replace(updated);
      this.toast.show({
        tone: 'success',
        message: this.i18n.translate(mode === 'agree' ? 'pursuit.bidDecision.agreedToast' : 'pursuit.bidDecision.savedToast'),
      });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('pursuit.bidDecision.failed')) });
    } finally {
      this.busy.set(false);
    }
  }
}
