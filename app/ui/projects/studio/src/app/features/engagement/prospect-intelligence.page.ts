import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { EngagementApi } from '@wc/api/lib/domains/engagement/engagement.api';
import type { ProspectIntelligence } from '@wc/api/lib/domains/engagement/engagement.models';
import { WcSkeleton, WcState } from '@wc/ui/lib/feedback';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { OpportunityContextBar } from '../pursuit/opportunity-context-bar.component';
import { pursuitContext } from '../pursuit/pursuit-context';
import { EngagementTimelinePanel } from './engagement-timeline-panel.component';
import { OpportunitySignalRadarComponent } from './opportunity-signal-radar.component';

@Component({
  selector: 'ds-prospect-intelligence',
  imports: [CurrencyPipe, DatePipe, RouterLink, TranslocoPipe, WcPageHeader, WcSkeleton, WcState, OpportunityContextBar, EngagementTimelinePanel, OpportunitySignalRadarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './engagement.scss',
  templateUrl: './prospect-intelligence.page.html',
})
export class ProspectIntelligencePage {
  private readonly api = inject(EngagementApi);
  private readonly route = inject(ActivatedRoute);
  protected readonly ctx = pursuitContext();
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly profile = signal<ProspectIntelligence | null>(null);
  protected readonly error = signal('');
  protected readonly eventFilter = signal<'all' | 'section_visit' | 'click' | 'download'>('all');
  protected readonly ref = this.route.snapshot.queryParamMap.get('opportunityRef') ?? 'OPP-2027-014';
  protected readonly events = () => {
    const filter = this.eventFilter();
    const rows = this.profile()?.events ?? [];
    return filter === 'all' ? rows : rows.filter((event) => event.kind === filter);
  };

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    this.error.set('');
    try {
      this.profile.set(await firstValueFrom(this.api.getProspectIntelligence(this.ref)));
      this.state.set('ready');
    } catch (error) {
      this.error.set(this.problemDetail(error));
      this.state.set('error');
    }
  }

  protected tone(score: number): string {
    return score >= 70 ? 'strong' : score >= 35 ? 'steady' : 'quiet';
  }

  protected eventTitle(kind: string): string {
    return `engagement.intelligence.eventKind.${kind}`;
  }

  protected problemDetail(error: unknown): string {
    if (error && typeof error === 'object') {
      const value = error as { error?: { detail?: string }; message?: string };
      return value.error?.detail ?? value.message ?? '';
    }
    return '';
  }
}
