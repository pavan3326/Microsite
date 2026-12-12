import { CurrencyPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { injectApiUrl } from '@wc/api/lib/common/api-base';
import { EngagementApi } from '@wc/api/lib/domains/engagement/engagement.api';
import type { LeadershipPipeline } from '@wc/api/lib/domains/engagement/engagement.models';
import { WcSkeleton, WcState } from '@wc/ui/lib/feedback';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { pursuitContext } from '../pursuit/pursuit-context';

export interface DerivedPortfolioHealth {
  readonly kpis: { readonly activePursuits: number; readonly awaitingAction: number; readonly upcomingMilestones: number; readonly coverageGaps: number };
  readonly pursuitHealth: readonly { readonly roomId: string; readonly accountName: string; readonly productLine: string; readonly stage: string; readonly health: string; readonly recentEngagements: number; readonly nextMilestone: string }[];
  readonly attentionNeeded: readonly { readonly id: string; readonly kind: string; readonly title: string; readonly owner: string; readonly dueDate?: string | null }[];
  readonly teamAllocation: readonly { readonly team: string; readonly activePursuits: number; readonly openActions: number; readonly status: string }[];
}

@Component({
  selector: 'ds-leadership-pipeline',
  imports: [CurrencyPipe, RouterLink, TranslocoPipe, WcPageHeader, WcSkeleton, WcState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './engagement.scss',
  templateUrl: './leadership-pipeline.page.html',
})
export class LeadershipPipelinePage {
  private readonly api = inject(EngagementApi);
  private readonly http = inject(HttpClient);
  /**
   * DEF-001 (11-Dec-2026): the portfolio-health read used the hard-coded prefix /api/deal-studio/v1, which no controller
   * serves (OpportunitySignalController is under WebConfig.API = /api/ds/v1), and outside the market base path the auth
   * interceptor sent no bearer token. The `.catch(() => null)` below hid the 404, so the Slide 23 panel silently never
   * showed. The URL now comes from the shared `injectApiUrl` helper. Response keys (kpis, pursuitHealth,
   * attentionNeeded, teamAllocation) were checked against OpportunitySignalController.portfolioHealth: they match.
   */
  private readonly leadershipUrl = injectApiUrl('leadership');
  protected readonly ctx = pursuitContext();
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly data = signal<LeadershipPipeline | null>(null);
  protected readonly portfolio = signal<DerivedPortfolioHealth | null>(null);
  protected readonly error = signal('');
  protected readonly openCount = computed(() => (this.data()?.stages ?? []).reduce((sum, item) => sum + item.count, 0));
  protected readonly maxStageValue = computed(() => Math.max(1, ...(this.data()?.stages ?? []).map((item) => item.value)));
  protected readonly totalEngaged = computed(() => (this.data()?.engagement ?? []).reduce((sum, item) => sum + item.count, 0));

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    this.error.set('');
    try {
      const [pipeline, portfolio] = await Promise.all([
        firstValueFrom(this.api.getLeadershipPipeline()),
        firstValueFrom(this.http.get<DerivedPortfolioHealth>(this.leadershipUrl('portfolio-health'))).catch(() => null),
      ]);
      this.data.set(pipeline);
      this.portfolio.set(portfolio);
      this.state.set('ready');
    } catch (error) {
      this.error.set(this.problemDetail(error));
      this.state.set('error');
    }
  }

  protected problemDetail(error: unknown): string {
    if (error && typeof error === 'object') {
      const value = error as { error?: { detail?: string }; message?: string };
      return value.error?.detail ?? value.message ?? '';
    }
    return '';
  }
}
