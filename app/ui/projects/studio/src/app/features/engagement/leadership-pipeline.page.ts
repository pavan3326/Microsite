import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { EngagementApi } from '@wc/api/lib/domains/engagement/engagement.api';
import type { LeadershipPipeline } from '@wc/api/lib/domains/engagement/engagement.models';
import { WcSkeleton, WcState } from '@wc/ui/lib/feedback';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { pursuitContext } from '../pursuit/pursuit-context';

@Component({
  selector: 'ds-leadership-pipeline',
  imports: [CurrencyPipe, RouterLink, TranslocoPipe, WcPageHeader, WcSkeleton, WcState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './engagement.scss',
  templateUrl: './leadership-pipeline.page.html',
})
export class LeadershipPipelinePage {
  private readonly api = inject(EngagementApi);
  protected readonly ctx = pursuitContext();
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly data = signal<LeadershipPipeline | null>(null);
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
      this.data.set(await firstValueFrom(this.api.getLeadershipPipeline()));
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
