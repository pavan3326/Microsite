import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import type { AiJobRecord } from '@wc/api/lib/domains/ai/ai-job.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { formatDateTime } from '@wc/ui/lib/format/format';
import { AiActivityStore } from '../core/ai/ai-activity.store';

type FilterTab = 'ALL' | 'ACTIVE' | 'REVIEW' | 'ISSUES';

/**
 * Global AI Activity Centre drawer body (Companion 03 Section 12 & 13).
 * Non-blocking, dismissible, keyboard-accessible, truthful phase labels (no fake percentages).
 */
@Component({
  selector: 'ds-ai-activity-panel',
  imports: [FormsModule, WcButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .ai-ctr { display: grid; gap: 0.85rem; padding: 0.25rem 0; }
    .ai-ctr__note { font-size: 0.8rem; color: #4c5e52; margin: 0; }
    .ai-ctr__bar { display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; }
    .ai-chip {
      border: 1px solid #c5d1c5; background: #fff; color: #1d3527;
      border-radius: 999px; padding: 0.2rem 0.6rem; font-size: 0.76rem; font-weight: 600; cursor: pointer;
    }
    .ai-chip--on { background: #1d4a33; color: #fff; border-color: #1d4a33; }
    .ai-quick {
      display: grid; gap: 0.45rem; padding: 0.75rem; border-radius: 8px;
      background: #f5f8f5; border: 1px solid #dce3dc;
    }
    .ai-input {
      padding: 0.38rem 0.55rem; border: 1px solid #c5d1c5; border-radius: 6px; font-size: 0.82rem; background: #fff;
    }
    .ai-list { display: grid; gap: 0.6rem; }
    .ai-card {
      display: grid; gap: 0.35rem; padding: 0.75rem; border-radius: 8px;
      background: #fff; border: 1px solid #dce3dc;
    }
    .ai-card__top { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.5rem; }
    .ai-card__title { font-weight: 700; font-size: 0.86rem; color: #163022; }
    .ai-pill {
      padding: 0.12rem 0.48rem; border-radius: 999px; font-size: 0.7rem; font-weight: 700;
      background: #e9f1ec; color: #1d4a33; white-space: nowrap;
    }
    .ai-pill--warn { background: #fff4df; color: #8a5300; }
    .ai-pill--err { background: #fdeaea; color: #8c1d18; }
    .ai-meta { font-size: 0.76rem; color: #526458; }
    .ai-phase { font-size: 0.8rem; color: #1f3326; font-weight: 500; }
    .ai-actions { display: flex; flex-wrap: wrap; gap: 0.35rem; margin-top: 0.25rem; }
    .ai-steps {
      margin: 0.35rem 0 0; padding: 0.45rem 0 0 1rem; border-top: 1px solid #e6ece6;
      font-size: 0.76rem; color: #36493d; display: grid; gap: 0.2rem;
    }
  `,
  template: `
    <div class="ai-ctr" data-testid="DS-AI-ACTIVITY-CENTRE">
      <p class="ai-ctr__note">
        AI tasks run on the server. Close this panel, switch opportunities, or refresh anytime — your work is never blocked.
      </p>

      <div class="ai-quick">
        <strong style="font-size: 0.82rem;">Start background prospect intelligence</strong>
        <div style="display: flex; gap: 0.4rem;">
          <input class="ai-input" style="flex: 1;" type="text" [ngModel]="quickOppRef()" (ngModelChange)="quickOppRef.set($event)" placeholder="Opportunity ref (e.g. OPP-2027-014)" />
          <button type="button" wcButton variant="primary" size="small" [disabled]="!quickOppRef().trim()" (click)="runQuickResearch()">
            Run
          </button>
        </div>
      </div>

      <div class="ai-ctr__bar" role="tablist" aria-label="Filter AI tasks">
        <button type="button" class="ai-chip" [class.ai-chip--on]="filter() === 'ALL'" (click)="filter.set('ALL')">
          All ({{ store.items().length }})
        </button>
        <button type="button" class="ai-chip" [class.ai-chip--on]="filter() === 'ACTIVE'" (click)="filter.set('ACTIVE')">
          Active ({{ store.activeCount() }})
        </button>
        <button type="button" class="ai-chip" [class.ai-chip--on]="filter() === 'REVIEW'" (click)="filter.set('REVIEW')">
          Needs review ({{ store.reviewCount() }})
        </button>
        <button type="button" class="ai-chip" [class.ai-chip--on]="filter() === 'ISSUES'" (click)="filter.set('ISSUES')">
          Partial / Issues
        </button>
        <button type="button" class="ai-chip" (click)="store.refresh()">Refresh</button>
      </div>

      @if (filtered().length === 0) {
        <p class="ai-meta">No AI tasks match this filter yet.</p>
      } @else {
        <div class="ai-list">
          @for (job of filtered(); track job.id) {
            <article class="ai-card" [attr.data-testid]="'DS-AI-JOB-' + job.ref">
              <div class="ai-card__top">
                <div>
                  <div class="ai-card__title">{{ job.title }}</div>
                  <div class="ai-meta">{{ job.ref }} · {{ job.scopeType }} {{ job.scopeRef }}</div>
                </div>
                <span class="ai-pill" [class.ai-pill--warn]="job.status === 'PARTIAL' || job.status === 'WAITING_INPUT'" [class.ai-pill--err]="job.status === 'FAILED' || job.status === 'CANCELLED'">
                  {{ job.status }}
                </span>
              </div>

              <div class="ai-phase">
                {{ job.currentPhase }}
                @if (job.totalUnits) {
                  <span> ({{ job.completedUnits }}/{{ job.totalUnits }} steps)</span>
                }
              </div>

              @if (job.resultSummary) {
                <div class="ai-meta">{{ job.resultSummary }}</div>
              }
              @if (job.errorMessage) {
                <div class="ai-meta" style="color: #8c1d18;">{{ job.errorMessage }}</div>
              }
              @if (job.nextAction) {
                <div class="ai-meta"><strong>Next:</strong> {{ job.nextAction }}</div>
              }
              <div class="ai-meta">Updated {{ when(job.updatedAt) }} · Started by {{ job.createdByName }}</div>

              <div class="ai-actions">
                @if (job.resultRoute) {
                  <button type="button" wcButton variant="ghost" size="small" (click)="openWorkspace(job)">Open workspace</button>
                }
                <button type="button" wcButton variant="ghost" size="small" (click)="toggleSteps(job.id)">
                  {{ expandedId() === job.id ? 'Hide steps' : 'Steps' }}
                </button>
                @if (job.canCancel) {
                  <button type="button" wcButton variant="ghost" size="small" (click)="store.cancel(job.id)">Cancel</button>
                }
                @if (job.canRetry) {
                  <button type="button" wcButton variant="ghost" size="small" (click)="store.retry(job.id)">Retry</button>
                }
              </div>

              @if (expandedId() === job.id && store.selectedDetail(); as det) {
                @if (det.id === job.id && det.steps?.length) {
                  <ol class="ai-steps">
                    @for (st of det.steps; track st.id) {
                      <li><strong>[{{ st.status }}]</strong> {{ st.stepLabel }}</li>
                    }
                  </ol>
                }
              }
            </article>
          }
        </div>
      }
    </div>
  `,
})
export class AiActivityPanel {
  protected readonly store = inject(AiActivityStore);
  private readonly router = inject(Router);

  protected readonly filter = signal<FilterTab>('ALL');
  protected readonly expandedId = signal<number | null>(null);
  protected readonly quickOppRef = signal('OPP-2027-014');
  protected readonly when = (v: string | null | undefined) => (v ? formatDateTime(v) : '');

  protected readonly filtered = computed(() => {
    const f = this.filter();
    const list = this.store.items();
    if (f === 'ACTIVE') return list.filter((j) => j.status === 'QUEUED' || j.status === 'RUNNING' || j.status === 'WAITING_INPUT');
    if (f === 'REVIEW') return list.filter((j) => j.reviewCount > 0);
    if (f === 'ISSUES') return list.filter((j) => j.status === 'PARTIAL' || j.status === 'FAILED' || j.status === 'CANCELLED');
    return list;
  });

  protected async runQuickResearch(): Promise<void> {
    const ref = this.quickOppRef().trim();
    if (!ref) return;
    await this.store.startJob({
      jobType: 'PROSPECT_RESEARCH',
      scopeType: 'OPPORTUNITY',
      scopeRef: ref,
      oppRef: ref,
    });
  }

  protected async toggleSteps(jobId: number): Promise<void> {
    if (this.expandedId() === jobId) {
      this.expandedId.set(null);
      return;
    }
    this.expandedId.set(jobId);
    await this.store.inspect(jobId);
  }

  protected openWorkspace(job: AiJobRecord): void {
    if (job.resultRoute) {
      void this.router.navigateByUrl(job.resultRoute);
      this.store.close();
    }
  }
}
