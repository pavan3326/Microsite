import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { AiJobApi } from '@wc/api/lib/domains/ai/ai-job.api';
import type {
  AiConnectorReadinessResponse,
  AiDerivedArtifact,
  AiFitmentRecord,
  AiJobRecord,
  AiJobType,
  AiOpsOverviewResponse,
  AiReviewTask,
} from '@wc/api/lib/domains/ai/ai-job.models';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { firstValueFrom } from 'rxjs';

/**
 * Global non-blocking AI Activity Centre store (Companion 03 Waves 1–5).
 *
 * Tracks server-side AI jobs, evidence-backed Knowledge Book review tasks,
 * multi-product fitment, versioned derived artifacts with publication gates,
 * and Admin AI operations / freshness policies across all Deal Studio routes.
 */
@Injectable({ providedIn: 'root' })
export class AiActivityStore {
  private readonly api = inject(AiJobApi);
  private readonly toast = inject(WcToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = signal(false);
  readonly loading = signal(false);
  readonly items = signal<readonly AiJobRecord[]>([]);
  readonly activeCount = signal(0);
  readonly reviewCount = signal(0);
  readonly selectedDetail = signal<AiJobRecord | null>(null);
  readonly reviewQueue = signal<readonly AiReviewTask[]>([]);
  readonly pendingReviewCount = signal(0);
  readonly fitments = signal<readonly AiFitmentRecord[]>([]);
  readonly artifacts = signal<readonly AiDerivedArtifact[]>([]);
  readonly ops = signal<AiOpsOverviewResponse | null>(null);
  readonly readiness = computed<AiConnectorReadinessResponse | null>(() => this.ops()?.readiness ?? null);

  readonly badgeCount = computed(() => this.activeCount() + this.pendingReviewCount());

  private pollHandle: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => this.stopPolling());
  }

  toggle(): void {
    const next = !this.open();
    this.open.set(next);
    if (next) {
      void this.refresh();
      this.ensurePolling();
    }
  }

  close(): void {
    this.open.set(false);
  }

  async refresh(): Promise<void> {
    this.loading.set(true);
    try {
      const [jobsRes, queueRes, fitRes, artRes, opsRes] = await Promise.all([
        firstValueFrom(this.api.list()),
        firstValueFrom(this.api.reviewQueue()),
        firstValueFrom(this.api.fitment()),
        firstValueFrom(this.api.artifacts()),
        firstValueFrom(this.api.opsOverview()),
      ]);
      this.items.set(jobsRes.items);
      this.activeCount.set(jobsRes.activeCount);
      this.reviewCount.set(jobsRes.reviewCount);
      this.reviewQueue.set(queueRes.items);
      this.pendingReviewCount.set(queueRes.pendingCount);
      this.fitments.set(fitRes.items);
      this.artifacts.set(artRes.items);
      this.ops.set(opsRes);

      if (jobsRes.activeCount > 0 || this.open()) {
        this.ensurePolling();
      } else {
        this.stopPolling();
      }
      const sel = this.selectedDetail();
      if (sel) {
        try {
          this.selectedDetail.set(await firstValueFrom(this.api.detail(sel.id)));
        } catch {
          // ignore transient detail refresh failure
        }
      }
    } catch {
      this.stopPolling();
    } finally {
      this.loading.set(false);
    }
  }

  async startJob(req: {
    jobType: AiJobType;
    scopeType: 'ORGANISATION' | 'OPPORTUNITY' | 'BID' | 'ROOM';
    scopeRef: string;
    oppRef?: string;
    productCode?: string;
    title?: string;
  }): Promise<AiJobRecord | null> {
    try {
      const key = `${req.jobType}-${req.scopeRef}-${Date.now()}`;
      const job = await firstValueFrom(this.api.submit(req, key));
      this.toast.show({
        tone: 'info',
        message: `Background AI task started (${job.ref}). Keep working — check AI Activity Centre anytime.`,
      });
      await this.refresh();
      this.ensurePolling();
      return job;
    } catch {
      this.toast.show({ tone: 'error', message: 'Could not start AI task. Check permissions and try again.' });
      return null;
    }
  }

  async decideReview(task: AiReviewTask, decision: 'APPROVE' | 'REJECT'): Promise<void> {
    try {
      await firstValueFrom(this.api.decideReview(task.id, decision, task.version));
      this.toast.show({
        tone: 'success',
        message:
          decision === 'APPROVE'
            ? `${task.factRef} approved and verified in Knowledge Book.`
            : `${task.factRef} marked disputed in Knowledge Book.`,
      });
      await this.refresh();
    } catch {
      this.toast.show({
        tone: 'error',
        message: 'Could not apply review decision (someone else may have updated it). Refreshing queue.',
      });
      await this.refresh();
    }
  }

  async approveArtifact(art: AiDerivedArtifact): Promise<void> {
    try {
      await firstValueFrom(this.api.approveArtifact(art.id));
      this.toast.show({ tone: 'success', message: `${art.ref} v${art.versionNo} approved for internal use.` });
      await this.refresh();
    } catch {
      this.toast.show({ tone: 'error', message: 'Cannot approve this draft (check if marked STALE).' });
    }
  }

  async publishArtifact(art: AiDerivedArtifact): Promise<void> {
    try {
      await firstValueFrom(this.api.publishArtifact(art.id));
      this.toast.show({ tone: 'success', message: `${art.ref} v${art.versionNo} published to Deal Room boundary.` });
      await this.refresh();
    } catch {
      this.toast.show({
        tone: 'error',
        message: 'Blocked by publication gate (PUB-01): approve first, ensure non-stale, and never publish internal battlecards.',
      });
    }
  }

  async togglePolicy(code: string, enabled: boolean): Promise<void> {
    try {
      await firstValueFrom(this.api.togglePolicy(code, enabled));
      this.toast.show({ tone: 'info', message: `Refresh policy ${code} ${enabled ? 'enabled' : 'paused'}.` });
      await this.refresh();
    } catch {
      this.toast.show({ tone: 'error', message: 'Could not update refresh policy.' });
    }
  }

  async inspect(jobId: number): Promise<void> {
    try {
      this.selectedDetail.set(await firstValueFrom(this.api.detail(jobId)));
    } catch {
      this.toast.show({ tone: 'error', message: 'Could not load AI task details.' });
    }
  }

  async cancel(jobId: number): Promise<void> {
    try {
      await firstValueFrom(this.api.cancel(jobId));
      this.toast.show({ tone: 'info', message: 'Cancellation requested. Saved checkpoints are preserved.' });
      await this.refresh();
    } catch {
      this.toast.show({ tone: 'error', message: 'Could not cancel this AI task.' });
    }
  }

  async retry(jobId: number): Promise<void> {
    try {
      const next = await firstValueFrom(this.api.retry(jobId));
      this.toast.show({ tone: 'info', message: `Retry queued from last checkpoint (${next.ref}).` });
      await this.refresh();
      this.ensurePolling();
    } catch {
      this.toast.show({ tone: 'error', message: 'Could not retry this AI task.' });
    }
  }

  private ensurePolling(): void {
    if (this.pollHandle !== null) return;
    this.pollHandle = setInterval(() => {
      if (this.activeCount() > 0 || this.open()) {
        void this.refresh();
      } else {
        this.stopPolling();
      }
    }, 4000);
  }

  private stopPolling(): void {
    if (this.pollHandle !== null) {
      clearInterval(this.pollHandle);
      this.pollHandle = null;
    }
  }
}
