import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import type { AiJobRecord, AiJobType } from '@wc/api/lib/domains/ai/ai-job.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { formatDateTime } from '@wc/ui/lib/format/format';
import { AiActivityStore } from '../core/ai/ai-activity.store';

type PanelTab = 'ALL' | 'REVIEW' | 'DRAFTS' | 'OPS';

/**
 * Global AI Activity Centre drawer body (Companion 03 Waves 1–5).
 * Non-blocking, dismissible, keyboard-accessible, covering all 13 agents,
 * evidence-backed Review Queue, Fitment & Versioned Drafts (PUB-01), and AI Ops/Connectors.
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
      border-radius: 999px; padding: 0.2rem 0.6rem; font-size: 0.74rem; font-weight: 600; cursor: pointer;
    }
    .ai-chip--on { background: #1d4a33; color: #fff; border-color: #1d4a33; }
    .ai-quick {
      display: grid; gap: 0.45rem; padding: 0.75rem; border-radius: 8px;
      background: #f5f8f5; border: 1px solid #dce3dc;
    }
    .ai-input {
      padding: 0.38rem 0.55rem; border: 1px solid #c5d1c5; border-radius: 6px; font-size: 0.8rem; background: #fff;
    }
    .ai-list { display: grid; gap: 0.6rem; }
    .ai-card {
      display: grid; gap: 0.35rem; padding: 0.75rem; border-radius: 8px;
      background: #fff; border: 1px solid #dce3dc;
    }
    .ai-card__top { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.5rem; }
    .ai-card__title { font-weight: 700; font-size: 0.84rem; color: #163022; }
    .ai-pill {
      padding: 0.12rem 0.48rem; border-radius: 999px; font-size: 0.68rem; font-weight: 700;
      background: #e9f1ec; color: #1d4a33; white-space: nowrap;
    }
    .ai-pill--warn { background: #fff4df; color: #8a5300; }
    .ai-pill--err { background: #fdeaea; color: #8c1d18; }
    .ai-meta { font-size: 0.75rem; color: #526458; }
    .ai-phase { font-size: 0.8rem; color: #1f3326; font-weight: 500; }
    .ai-actions { display: flex; flex-wrap: wrap; gap: 0.35rem; margin-top: 0.25rem; }
    .ai-steps {
      margin: 0.35rem 0 0; padding: 0.45rem 0 0 1rem; border-top: 1px solid #e6ece6;
      font-size: 0.75rem; color: #36493d; display: grid; gap: 0.2rem;
    }
    .ai-ev {
      margin-top: 0.25rem; padding: 0.5rem; border-radius: 6px;
      background: #f7faf8; border-left: 3px solid #2b6a48; font-size: 0.75rem; display: grid; gap: 0.2rem;
    }
    .ai-ev--quar { border-left-color: #8c1d18; background: #fdf4f4; }
    .ai-kpi { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.45rem; }
    .ai-kpi__box { padding: 0.55rem; border-radius: 6px; background: #f5f8f5; border: 1px solid #dce3dc; }
    .ai-kpi__num { font-size: 1.05rem; font-weight: 700; color: #163022; }
    .ai-kpi__lbl { font-size: 0.7rem; color: #526458; }
  `,
  template: `
    <div class="ai-ctr" data-testid="DS-AI-ACTIVITY-CENTRE">
      <p class="ai-ctr__note">
        AI tasks run on the server. Close this panel, switch opportunities, or refresh anytime — your work is never blocked.
      </p>

      <div class="ai-quick">
        <strong style="font-size: 0.82rem;">Start background intelligence agent (A01–A13)</strong>
        <select class="ai-input" [ngModel]="selectedAgent()" (ngModelChange)="selectedAgent.set($event)" aria-label="Choose AI agent">
          <option value="PROSPECT_RESEARCH">A01 · Prospect &amp; product intelligence</option>
          <option value="STRATEGIC_PRIORITIES">A02 · Strategic priorities &amp; initiatives</option>
          <option value="TECH_LANDSCAPE">A03 · Technical &amp; architecture landscape</option>
          <option value="STAKEHOLDER_MAP">A04 · Stakeholder &amp; buying committee</option>
          <option value="REGULATORY_BRIEF">A05 · Regulatory &amp; compliance brief</option>
          <option value="COMPETITIVE_INTEL">A06 · Competitive battlecard (Internal only)</option>
          <option value="RFP_EXTRACTION">A07 · RFP requirement extraction</option>
          <option value="PRODUCT_FITMENT">A08 · Multi-product capability fitment</option>
          <option value="RESPONSE_SYNTHESIS">A09 · Cited RFP response synthesis</option>
          <option value="STRATEGY_BRIEF">A10 · Win strategy &amp; executive brief</option>
          <option value="COLLATERAL_DRAFT">A11 · Client collateral draft (PUB-01 gated)</option>
          <option value="ENGAGEMENT_SUMMARY">A12 · Permitted engagement digest</option>
          <option value="OUTCOME_LEARNING">A13 · Outcome learning &amp; lessons</option>
        </select>
        <div style="display: flex; gap: 0.4rem;">
          <input class="ai-input" style="flex: 1;" type="text" [ngModel]="quickOppRef()" (ngModelChange)="quickOppRef.set($event)" placeholder="Opportunity ref (e.g. OPP-2027-014)" />
          <button type="button" wcButton variant="primary" size="small" [disabled]="!quickOppRef().trim()" (click)="runQuickResearch()">
            Run
          </button>
        </div>
      </div>

      <div class="ai-ctr__bar" role="tablist" aria-label="AI Activity Centre views">
        <button type="button" class="ai-chip" [class.ai-chip--on]="tab() === 'ALL'" (click)="tab.set('ALL')">
          Jobs ({{ store.items().length }})
        </button>
        <button type="button" class="ai-chip" [class.ai-chip--on]="tab() === 'REVIEW'" (click)="tab.set('REVIEW')">
          Review ({{ store.pendingReviewCount() }})
        </button>
        <button type="button" class="ai-chip" [class.ai-chip--on]="tab() === 'DRAFTS'" (click)="tab.set('DRAFTS')">
          Fitment &amp; Drafts ({{ store.fitments().length + store.artifacts().length }})
        </button>
        <button type="button" class="ai-chip" [class.ai-chip--on]="tab() === 'OPS'" (click)="tab.set('OPS')">
          Ops &amp; Connectors
        </button>
        <button type="button" class="ai-chip" (click)="store.refresh()">Refresh</button>
      </div>

      @if (tab() === 'REVIEW') {
        @if (store.reviewQueue().length === 0) {
          <p class="ai-meta">No candidate Knowledge Book findings waiting for review yet. Run A01, A02, or A04 above.</p>
        } @else {
          <div class="ai-list">
            @for (task of store.reviewQueue(); track task.id) {
              <article class="ai-card" [attr.data-testid]="'DS-AI-REVIEW-' + task.ref">
                <div class="ai-card__top">
                  <div>
                    <div class="ai-card__title">{{ task.agentCode }} · {{ task.category }} ({{ task.factRef }})</div>
                    <div class="ai-meta">{{ task.oppRef || 'Organisation' }} · Job {{ task.jobRef }}</div>
                  </div>
                  <span class="ai-pill" [class.ai-pill--warn]="task.status === 'PENDING'" [class.ai-pill--err]="task.status === 'REJECTED'">
                    {{ task.status }}
                  </span>
                </div>

                <div class="ai-phase">{{ task.statement }}</div>

                @for (ev of task.evidence; track ev.linkId) {
                  <div class="ai-ev" [class.ai-ev--quar]="ev.sanitisedStatus !== 'CLEAN'">
                    <div>
                      <strong>Evidence ({{ ev.evidenceGrade }}):</strong> {{ ev.sourceTitle }}
                      · {{ ev.connectorCode }} · {{ ev.sanitisedStatus }}
                    </div>
                    <div class="ai-meta">"{{ ev.quotedExcerpt }}"</div>
                    <div class="ai-meta">Locator: {{ ev.locator }}</div>
                  </div>
                }

                @if (task.status === 'PENDING') {
                  <div class="ai-actions">
                    <button type="button" wcButton variant="primary" size="small" (click)="store.decideReview(task, 'APPROVE')">
                      Approve to Knowledge Book
                    </button>
                    <button type="button" wcButton variant="ghost" size="small" (click)="store.decideReview(task, 'REJECT')">
                      Reject
                    </button>
                  </div>
                } @else {
                  <div class="ai-meta">Reviewed by {{ task.reviewedBy }} · Fact status: {{ task.factStatus }}</div>
                }
              </article>
            }
          </div>
        }
      } @else if (tab() === 'DRAFTS') {
        <div class="ai-list">
          @if (store.fitments().length === 0 && store.artifacts().length === 0) {
            <p class="ai-meta">No fitment rows or derived drafts yet. Run A07, A08, A09, A10, or A11 above.</p>
          }
          @for (fit of store.fitments(); track fit.id) {
            <article class="ai-card">
              <div class="ai-card__top">
                <div>
                  <div class="ai-card__title">{{ fit.requirementCode }} · {{ fit.productCode }}</div>
                  <div class="ai-meta">{{ fit.oppRef }} · Rev {{ fit.sourceRevision }}</div>
                </div>
                <span class="ai-pill" [class.ai-pill--warn]="fit.fitStatus === 'UNKNOWN' || fit.stale" [class.ai-pill--err]="fit.fitStatus === 'GAP'">
                  {{ fit.stale ? 'STALE · ' + fit.fitStatus : fit.fitStatus }}
                </span>
              </div>
              <div class="ai-phase">{{ fit.requirementText }}</div>
              <div class="ai-meta">{{ fit.rationale }}</div>
              @if (fit.staleReason) {
                <div class="ai-meta" style="color: #8a5300;">Stale: {{ fit.staleReason }}</div>
              }
            </article>
          }

          @for (art of store.artifacts(); track art.id) {
            <article class="ai-card">
              <div class="ai-card__top">
                <div>
                  <div class="ai-card__title">{{ art.title }} (v{{ art.versionNo }})</div>
                  <div class="ai-meta">{{ art.agentCode }} · {{ art.artifactKind }} · {{ art.visibility }}</div>
                </div>
                <span class="ai-pill" [class.ai-pill--warn]="art.approvalStatus === 'DRAFT' || art.stale">
                  {{ art.stale ? 'STALE' : art.approvalStatus }}
                </span>
              </div>
              <div class="ai-meta" style="white-space: pre-line;">{{ art.contentMd }}</div>
              <div class="ai-actions">
                @if (art.approvalStatus === 'DRAFT' && !art.stale) {
                  <button type="button" wcButton variant="primary" size="small" (click)="store.approveArtifact(art)">
                    Approve internal
                  </button>
                }
                @if (art.approvalStatus === 'APPROVED_INTERNAL' && art.artifactKind !== 'COMPETITIVE_BATTLECARD' && !art.stale) {
                  <button type="button" wcButton variant="primary" size="small" (click)="store.publishArtifact(art)">
                    Publish to Deal Room
                  </button>
                }
              </div>
            </article>
          }
        </div>
      } @else if (tab() === 'OPS') {
        @if (store.ops(); as o) {
          <div class="ai-kpi">
            <div class="ai-kpi__box">
              <div class="ai-kpi__num">{{ o.metrics.totalJobs }}</div>
              <div class="ai-kpi__lbl">Total AI jobs ({{ o.metrics.activeJobs }} active)</div>
            </div>
            <div class="ai-kpi__box">
              <div class="ai-kpi__num">{{ o.metrics.totalUnitsUsed }}</div>
              <div class="ai-kpi__lbl">Units used (\${{ o.metrics.estimatedCostUsd.toFixed(4) }})</div>
            </div>
            <div class="ai-kpi__box">
              <div class="ai-kpi__num">{{ o.metrics.pendingReviews }}</div>
              <div class="ai-kpi__lbl">Pending human reviews</div>
            </div>
            <div class="ai-kpi__box">
              <div class="ai-kpi__num">{{ o.metrics.staleFitments + o.metrics.staleArtifacts }}</div>
              <div class="ai-kpi__lbl">Stale items needing refresh</div>
            </div>
          </div>

          <div class="ai-list">
            <article class="ai-card">
              <div class="ai-card__top">
                <div class="ai-card__title">Model Provider · {{ o.readiness.modelProvider.code }}</div>
                <span class="ai-pill" [class.ai-pill--warn]="!o.readiness.modelProvider.liveModelConfigured">
                  {{ o.readiness.modelProvider.status }}
                </span>
              </div>
              <div class="ai-meta">{{ o.readiness.modelProvider.detail }}</div>
            </article>

            @for (p of o.policies; track p.code) {
              <article class="ai-card">
                <div class="ai-card__top">
                  <div>
                    <div class="ai-card__title">{{ p.displayName }}</div>
                    <div class="ai-meta">{{ p.agentCode }} · every {{ p.cadenceDays }} day(s)</div>
                  </div>
                  <button type="button" class="ai-chip" [class.ai-chip--on]="p.enabled" (click)="store.togglePolicy(p.code, !p.enabled)">
                    {{ p.enabled ? 'Enabled' : 'Paused' }}
                  </button>
                </div>
              </article>
            }

            @for (c of o.readiness.connectors; track c.code) {
              <article class="ai-card">
                <div class="ai-card__top">
                  <div>
                    <div class="ai-card__title">{{ c.displayName }}</div>
                    <div class="ai-meta">{{ c.code }} · {{ c.trustTier }}</div>
                  </div>
                  <span class="ai-pill" [class.ai-pill--warn]="c.status === 'NOT_CONFIGURED'" [class.ai-pill--err]="c.status === 'DEGRADED' || c.status === 'DISABLED'">
                    {{ c.status }}
                  </span>
                </div>
                <div class="ai-meta">{{ c.statusDetail }}</div>
              </article>
            }
          </div>
        }
      } @else {
        @if (store.items().length === 0) {
          <p class="ai-meta">No AI tasks yet. Launch any agent above to run in the background.</p>
        } @else {
          <div class="ai-list">
            @for (job of store.items(); track job.id) {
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
      }
    </div>
  `,
})
export class AiActivityPanel {
  protected readonly store = inject(AiActivityStore);
  private readonly router = inject(Router);

  protected readonly tab = signal<PanelTab>('ALL');
  protected readonly expandedId = signal<number | null>(null);
  protected readonly selectedAgent = signal<AiJobType>('PROSPECT_RESEARCH');
  protected readonly quickOppRef = signal('OPP-2027-014');
  protected readonly when = (v: string | null | undefined) => (v ? formatDateTime(v) : '');

  protected async runQuickResearch(): Promise<void> {
    const ref = this.quickOppRef().trim();
    if (!ref) return;
    await this.store.startJob({
      jobType: this.selectedAgent(),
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
