import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { PursuitApi } from '@wc/api/lib/domains/pursuit/pursuit.api';
import type { LostReason, OpportunityRecord } from '@wc/api/lib/domains/pursuit/pursuit.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcBanner } from '@wc/ui/lib/feedback';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { problemText, pursuitContext } from './pursuit-context';

@Component({
  selector: 'ds-close-deal',
  imports: [CurrencyPipe, FormsModule, TranslocoPipe, WcPageHeader, WcButton, WcBanner, WcSkeleton, WcState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./pursuit.scss'],
  templateUrl: './close-deal.page.html',
})
export class CloseDealPage {
  private readonly api = inject(PursuitApi);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = pursuitContext();

  protected readonly lostReasons: readonly LostReason[] = ['Deferred', 'Customer No-Go', 'Deal Lost', 'Intellect No-Go', 'Qualified Out'];

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly items = signal<readonly OpportunityRecord[]>([]);
  protected readonly selectedRef = signal('');
  protected readonly outcome = signal<'won' | 'lost'>('won');
  protected readonly actualCloseDate = signal('2027-01-11');
  protected readonly actualRevenue = signal(0);
  protected readonly lostReason = signal<LostReason>('Deal Lost');
  protected readonly competitor = signal('');
  protected readonly summary = signal('');
  protected readonly busy = signal(false);

  protected readonly openItems = computed(() => this.items().filter((o) => o.outcome === 'open'));
  protected readonly closedItems = computed(() => this.items().filter((o) => o.outcome !== 'open'));
  protected readonly current = computed(() => this.openItems().find((o) => o.ref === this.selectedRef()) ?? this.openItems()[0] ?? null);
  protected readonly canClose = computed(() => this.ctx.hasRole('SEL') && !!this.current());

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const res = await firstValueFrom(this.api.listOpportunities());
      this.items.set(res.items);
      const firstOpen = res.items.find((o) => o.outcome === 'open');
      if (firstOpen) this.select(firstOpen.ref);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected select(ref: string): void {
    this.selectedRef.set(ref);
    const opp = this.items().find((o) => o.ref === ref);
    if (!opp) return;
    this.actualRevenue.set(opp.estRevenue ?? 0);
    this.competitor.set(opp.competitor ?? '');
  }

  protected async submitClose(): Promise<void> {
    const opp = this.current();
    if (!opp || !this.canClose() || this.busy() || this.summary().trim().length < 6) return;
    this.busy.set(true);
    try {
      const updated = await firstValueFrom(
        this.api.closeOpportunity(opp.ref, opp.version, {
          outcome: this.outcome(),
          actualCloseDate: this.actualCloseDate(),
          actualRevenue: this.actualRevenue(),
          lostReason: this.outcome() === 'lost' ? this.lostReason() : undefined,
          competitor: this.competitor().trim() || undefined,
          summary: this.summary().trim(),
        }),
      );
      this.items.update((list) => list.map((o) => (o.ref === updated.ref ? updated : o)));
      this.summary.set('');
      const nextOpen = this.openItems()[0];
      if (nextOpen) this.select(nextOpen.ref);
      this.toast.show({
        tone: 'success',
        message: this.i18n.translate('pursuit.closeDeal.closedToast', { ref: updated.ref, outcome: updated.outcome }),
      });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('pursuit.closeDeal.failed')) });
    } finally {
      this.busy.set(false);
    }
  }
}
