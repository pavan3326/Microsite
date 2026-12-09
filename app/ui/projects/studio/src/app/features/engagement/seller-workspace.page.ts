import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { EngagementApi } from '@wc/api/lib/domains/engagement/engagement.api';
import type { SalesStage } from '@wc/api/lib/domains/pursuit/pursuit.models';
import type { SellerWorkspace, WorkspacePursuit } from '@wc/api/lib/domains/engagement/engagement.models';
import { WcBanner, WcSkeleton, WcState } from '@wc/ui/lib/feedback';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { pursuitContext } from '../pursuit/pursuit-context';

const STAGES: readonly SalesStage[] = ['P0', 'P1', 'P2', 'P3', 'P4', 'P5'];

@Component({
  selector: 'ds-seller-workspace',
  imports: [CurrencyPipe, DatePipe, RouterLink, TranslocoPipe, WcPageHeader, WcBanner, WcSkeleton, WcState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './engagement.scss',
  templateUrl: './seller-workspace.page.html',
})
export class SellerWorkspacePage {
  private readonly api = inject(EngagementApi);
  private readonly route = inject(ActivatedRoute);
  protected readonly ctx = pursuitContext();
  protected readonly stages = STAGES;
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly data = signal<SellerWorkspace | null>(null);
  protected readonly error = signal('');
  protected readonly stageFilter = signal<'ALL' | SalesStage>('ALL');
  protected readonly query = signal('');
  protected readonly rows = computed(() => {
    const data = this.data();
    const stage = this.stageFilter();
    const query = this.query().trim().toLowerCase();
    return (data?.items ?? []).filter((item) =>
      (stage === 'ALL' || item.stage === stage)
      && (!query || `${item.accountName} ${item.topic} ${item.ownerName}`.toLowerCase().includes(query)),
    );
  });
  protected readonly value = computed(() => (this.data()?.items ?? []).reduce((sum, item) => sum + (item.estRevenue ?? 0), 0));

  constructor() {
    const stage = this.route.snapshot.queryParamMap.get('stage');
    if (stage && STAGES.includes(stage as SalesStage)) this.stageFilter.set(stage as SalesStage);
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    this.error.set('');
    try {
      this.data.set(await firstValueFrom(this.api.getSellerWorkspace()));
      this.state.set('ready');
    } catch (error) {
      this.error.set(this.problemDetail(error));
      this.state.set('error');
    }
  }

  protected briefQuery(item: WorkspacePursuit): Record<string, string> {
    return { opportunityRef: item.opportunityRef };
  }

  protected stageCount(stage: SalesStage): number {
    return (this.data()?.items ?? []).filter((item) => item.stage === stage).length;
  }

  protected engagementTone(score: number): string {
    return score >= 70 ? 'strong' : score >= 35 ? 'steady' : 'quiet';
  }

  protected problemDetail(error: unknown): string {
    if (error && typeof error === 'object') {
      const value = error as { error?: { detail?: string }; message?: string };
      return value.error?.detail ?? value.message ?? '';
    }
    return '';
  }
}
