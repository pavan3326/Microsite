import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { AiJobApi } from '@wc/api/lib/domains/ai/ai-job.api';
import type { AiJobRecord, AiJobType } from '@wc/api/lib/domains/ai/ai-job.models';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { firstValueFrom } from 'rxjs';

/**
 * Global non-blocking AI Activity Centre store (Companion 03 UX-01..UX-06).
 *
 * Tracks persisted server-side AI jobs across route navigations, refreshes, and sessions.
 * Never blocks navigation or form editing; polls gently while jobs are active or drawer is open.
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

  readonly badgeCount = computed(() => this.activeCount() + this.reviewCount());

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
      const res = await firstValueFrom(this.api.list());
      this.items.set(res.items);
      this.activeCount.set(res.activeCount);
      this.reviewCount.set(res.reviewCount);
      if (res.activeCount > 0 || this.open()) {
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
      // Unauthenticated or role without AI access: fail quietly without disrupting workspace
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
