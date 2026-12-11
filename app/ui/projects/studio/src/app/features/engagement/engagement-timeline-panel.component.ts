import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EngagementIntelApi } from '@wc/api/lib/domains/engagement/engagement-intel.api';
import type {
  EngagementRecord,
  EngagementTimelineResponse,
  EngagementTypeOption,
  MeetingPrepBrief,
} from '@wc/api/lib/domains/engagement/engagement-intel.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { formatDateTime } from '@wc/ui/lib/format/format';
import { firstValueFrom } from 'rxjs';
import { AiActivityStore } from '../../core/ai/ai-activity.store';

type TimelineView = 'FEED' | 'SWIMLANES' | 'PVA' | 'PREP';

/**
 * Companion 04: Contextual Engagement Register, Dynamic Pursuit Timeline & Meeting Prep Panel.
 * Embedded inside existing workspaces (Prospect Intelligence / Opportunity) — zero extra top-level nav.
 */
@Component({
  selector: 'ds-engagement-timeline-panel',
  imports: [FormsModule, WcButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .eng-box {
      margin-top: 1.5rem; padding: 1.25rem; border-radius: 12px;
      background: #fff; border: 1px solid #dce3dc; display: grid; gap: 1rem;
    }
    .eng-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.75rem; }
    .eng-head h2 { margin: 0; font-size: 1.15rem; color: #163022; }
    .eng-sub { margin: 0.15rem 0 0; font-size: 0.84rem; color: #526458; }
    .eng-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(135px, 1fr)); gap: 0.6rem; }
    .eng-kpi { padding: 0.65rem 0.75rem; border-radius: 8px; background: #f6f9f6; border: 1px solid #e2e9e2; }
    .eng-kpi__num { font-size: 1.15rem; font-weight: 700; color: #163022; }
    .eng-kpi__lbl { font-size: 0.72rem; color: #526458; }
    .eng-tabs { display: flex; flex-wrap: wrap; gap: 0.4rem; align-items: center; }
    .eng-chip {
      border: 1px solid #c5d1c5; background: #fff; color: #1d3527;
      border-radius: 999px; padding: 0.25rem 0.75rem; font-size: 0.78rem; font-weight: 600; cursor: pointer;
    }
    .eng-chip--on { background: #1d4a33; color: #fff; border-color: #1d4a33; }
    .eng-form {
      padding: 1rem; border-radius: 10px; background: #f7faf7; border: 1px solid #cfe0cf;
      display: grid; gap: 0.65rem;
    }
    .eng-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 0.6rem; }
    .eng-input {
      width: 100%; padding: 0.42rem 0.6rem; border: 1px solid #c5d1c5; border-radius: 6px; font-size: 0.84rem; background: #fff;
    }
    .eng-list { display: grid; gap: 0.65rem; }
    .eng-card {
      padding: 0.85rem 1rem; border-radius: 9px; border: 1px solid #e1e8e1; background: #fff; display: grid; gap: 0.35rem;
    }
    .eng-card__top { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.5rem; flex-wrap: wrap; }
    .eng-card__title { font-weight: 700; font-size: 0.92rem; color: #163022; }
    .eng-pill {
      padding: 0.14rem 0.55rem; border-radius: 999px; font-size: 0.7rem; font-weight: 700;
      background: #e9f1ec; color: #1d4a33;
    }
    .eng-pill--warn { background: #fff4df; color: #8a5300; }
    .eng-meta { font-size: 0.78rem; color: #526458; }
    .eng-lanes { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.75rem; }
    .eng-lane { padding: 0.75rem; border-radius: 8px; background: #f8faf8; border: 1px solid #e1e8e1; display: grid; gap: 0.45rem; align-content: start; }
    .eng-lane h3 { margin: 0; font-size: 0.82rem; text-transform: uppercase; letter-spacing: 0.05em; color: #1d4a33; }
    .eng-table { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
    .eng-table th, .eng-table td { text-align: left; padding: 0.5rem 0.6rem; border-bottom: 1px solid #e5ece5; }
    .eng-table th { background: #f4f8f4; color: #163022; font-weight: 700; }
  `,
  template: `
    <section class="eng-box" data-testid="DS-ENG-TIMELINE-PANEL">
      <div class="eng-head">
        <div>
          <h2>Engagement &amp; Relationship Timeline</h2>
          <p class="eng-sub">Capture once — automatically derives Chronological Feed, Team Swimlanes, Planned vs Actual, and Meeting Preparation.</p>
        </div>
        <div style="display: flex; gap: 0.45rem; flex-wrap: wrap;">
          <button type="button" wcButton variant="primary" size="small" (click)="showForm.set(!showForm())" data-testid="DS-ENG-LOG-BTN">
            {{ showForm() ? 'Close capture' : '+ Log engagement' }}
          </button>
          <button type="button" wcButton variant="ghost" size="small" (click)="load()">Refresh</button>
        </div>
      </div>

      @if (data()?.analytics; as a) {
        <div class="eng-kpis">
          <div class="eng-kpi">
            <div class="eng-kpi__num">{{ a.completedCount }}</div>
            <div class="eng-kpi__lbl">Completed engagements</div>
          </div>
          <div class="eng-kpi">
            <div class="eng-kpi__num">{{ a.plannedCount }}</div>
            <div class="eng-kpi__lbl">Planned / Scheduled</div>
          </div>
          <div class="eng-kpi">
            <div class="eng-kpi__num">{{ a.demonstrationCount + a.workshopCount }}</div>
            <div class="eng-kpi__lbl">Demos &amp; Workshops</div>
          </div>
          <div class="eng-kpi">
            <div class="eng-kpi__num">{{ a.openOutcomesCount }}</div>
            <div class="eng-kpi__lbl">Open actions &amp; questions</div>
          </div>
          <div class="eng-kpi">
            <div class="eng-kpi__num">{{ a.daysSinceLastEngagement ?? '—' }}</div>
            <div class="eng-kpi__lbl">Days since last touch</div>
          </div>
        </div>
      }

      @if (showForm()) {
        <form class="eng-form" (ngSubmit)="submitQuick()" data-testid="DS-ENG-QUICK-FORM">
          <strong style="font-size: 0.88rem; color: #163022;">Quick engagement capture (under 1 minute)</strong>
          <div class="eng-row">
            <select class="eng-input" [ngModel]="formType()" (ngModelChange)="formType.set($event)" name="typeCode">
              @for (t of types(); track t.code) {
                <option [value]="t.code">{{ t.category }} · {{ t.displayName }}</option>
              }
            </select>
            <input class="eng-input" type="text" [ngModel]="formTitle()" (ngModelChange)="formTitle.set($event)" name="title" placeholder="Title (e.g. Core Wealth Demo with CTO)" required />
            <select class="eng-input" [ngModel]="formStatus()" (ngModelChange)="formStatus.set($event)" name="status">
              <option value="COMPLETED">Completed</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="PLANNED">Planned</option>
            </select>
          </div>

          <textarea class="eng-input" rows="2" [ngModel]="formNotes()" (ngModelChange)="formNotes.set($event)" name="notes" placeholder="Brief notes, outcomes, or paste meeting transcript (optional)"></textarea>

          <details>
            <summary style="cursor: pointer; font-size: 0.8rem; font-weight: 600; color: #1d4a33;">Detailed capture (modules, feedback, confidentiality)</summary>
            <div class="eng-row" style="margin-top: 0.55rem;">
              <input class="eng-input" type="text" [ngModel]="formModules()" (ngModelChange)="formModules.set($event)" name="modules" placeholder="Modules / journeys demonstrated" />
              <input class="eng-input" type="text" [ngModel]="formFeedback()" (ngModelChange)="formFeedback.set($event)" name="feedback" placeholder="Customer feedback or objections" />
              <select class="eng-input" [ngModel]="formConf()" (ngModelChange)="formConf.set($event)" name="conf">
                <option value="INTERNAL">Internal only</option>
                <option value="CLIENT_SHAREABLE">Client shareable (Deal Room)</option>
                <option value="RESTRICTED">Restricted</option>
              </select>
            </div>
          </details>

          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem;">
            <label style="font-size: 0.8rem; color: #36493d; display: flex; align-items: center; gap: 0.4rem;">
              <input type="checkbox" [ngModel]="runAi()" (ngModelChange)="runAi.set($event)" name="runAi" />
              Run non-blocking AI notes analysis into Knowledge Book Review Queue
            </label>
            <button type="submit" wcButton variant="primary" size="small" [disabled]="saving() || !formTitle().trim()">
              {{ saving() ? 'Saving...' : 'Save engagement' }}
            </button>
          </div>
        </form>
      }

      <div class="eng-tabs" role="tablist">
        <button type="button" class="eng-chip" [class.eng-chip--on]="view() === 'FEED'" (click)="view.set('FEED')">
          Chronological Feed ({{ data()?.items?.length ?? 0 }})
        </button>
        <button type="button" class="eng-chip" [class.eng-chip--on]="view() === 'SWIMLANES'" (click)="view.set('SWIMLANES')">
          Team Swimlanes
        </button>
        <button type="button" class="eng-chip" [class.eng-chip--on]="view() === 'PVA'" (click)="view.set('PVA')">
          Planned vs Actual
        </button>
        <button type="button" class="eng-chip" [class.eng-chip--on]="view() === 'PREP'" (click)="view.set('PREP')">
          Meeting Prep Brief
        </button>
        <input class="eng-input" style="max-width: 220px; margin-left: auto;" type="search" [ngModel]="search()" (ngModelChange)="search.set($event); load()" placeholder="Search timeline..." />
      </div>

      @if (view() === 'FEED') {
        <div class="eng-list">
          @for (item of data()?.items ?? []; track item.id) {
            <article class="eng-card">
              <div class="eng-card__top">
                <div>
                  <div class="eng-card__title">{{ item.title }}</div>
                  <div class="eng-meta">{{ item.ref }} · {{ item.typeCategory }} ({{ item.typeLabel }}) · {{ item.ownerTeam }} · {{ item.confidentiality }}</div>
                </div>
                <span class="eng-pill" [class.eng-pill--warn]="item.status !== 'COMPLETED'">{{ item.status }}</span>
              </div>
              <div class="eng-meta">
                @if (item.actualAt) { Actual: {{ when(item.actualAt) }} }
                @else if (item.currentPlannedAt) { Planned: {{ when(item.currentPlannedAt) }} }
                @if (item.demoModules) { · Modules: {{ item.demoModules }} }
              </div>
              @if (item.customerFeedback) {
                <div class="eng-meta"><strong>Feedback:</strong> {{ item.customerFeedback }}</div>
              }
              @if (item.outcomes.length > 0) {
                <ul style="margin: 0.25rem 0 0; padding-left: 1.15rem; font-size: 0.78rem; color: #2b4032;">
                  @for (o of item.outcomes; track o.id) {
                    <li><strong>[{{ o.kind }} · {{ o.status }}]</strong> {{ o.summary }}</li>
                  }
                </ul>
              }
              <div style="display: flex; gap: 0.4rem; margin-top: 0.25rem;">
                @if (item.aiAnalysisStatus === 'NOT_RUN') {
                  <button type="button" wcButton variant="ghost" size="small" (click)="analyze(item)">Analyze with AI</button>
                } @else {
                  <span class="eng-meta">AI analysis: <strong>{{ item.aiAnalysisStatus }}</strong></span>
                }
              </div>
            </article>
          } @empty {
            <p class="eng-meta">No engagements recorded yet. Click "+ Log engagement" to start the pursuit timeline.</p>
          }
        </div>
      } @else if (view() === 'SWIMLANES') {
        <div class="eng-lanes">
          @for (lane of nonEmptyLanes(); track lane.name) {
            <div class="eng-lane">
              <h3>{{ lane.name }} ({{ lane.items.length }})</h3>
              @for (item of lane.items; track item.id) {
                <div class="eng-card" style="padding: 0.6rem;">
                  <div style="font-weight: 700; font-size: 0.82rem;">{{ item.title }}</div>
                  <div class="eng-meta">{{ item.status }} · {{ when(item.actualAt || item.currentPlannedAt) }}</div>
                </div>
              }
            </div>
          }
        </div>
      } @else if (view() === 'PVA') {
        <div style="overflow-x: auto;">
          <table class="eng-table">
            <thead>
              <tr>
                <th>Engagement</th>
                <th>Status</th>
                <th>Original Planned</th>
                <th>Current / Actual</th>
                <th>Variance</th>
              </tr>
            </thead>
            <tbody>
              @for (row of data()?.plannedVsActual ?? []; track row.id) {
                <tr>
                  <td><strong>{{ row.title }}</strong><div class="eng-meta">{{ row.ref }}</div></td>
                  <td>{{ row.status }}</td>
                  <td>{{ when(row.originalPlannedAt) || '—' }}</td>
                  <td>{{ when(row.actualAt || row.currentPlannedAt) || '—' }}</td>
                  <td>{{ row.varianceDays != null ? (row.varianceDays === 0 ? 'On time' : row.varianceDays + ' day(s)') : '—' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else if (view() === 'PREP' && prep(); as p) {
        <div class="eng-card">
          <div class="eng-card__title">Contextual Meeting &amp; Demo Preparation Brief</div>
          <div class="eng-meta">{{ p.advisoryNote }}</div>
          @if (p.nextScheduled; as nxt) {
            <div class="eng-meta"><strong>Next scheduled:</strong> {{ nxt.title }} ({{ when(nxt.currentPlannedAt) }})</div>
          }
          @if (p.alreadyDemonstrated.length) {
            <div class="eng-meta"><strong>Already demonstrated:</strong> {{ p.alreadyDemonstrated.join(' · ') }}</div>
          }
          @if (p.openQuestions.length) {
            <div>
              <strong style="font-size: 0.8rem;">Open customer questions:</strong>
              <ul style="margin: 0.2rem 0 0; padding-left: 1.15rem; font-size: 0.8rem;">
                @for (q of p.openQuestions; track q) { <li>{{ q }}</li> }
              </ul>
            </div>
          }
          @if (p.recommendedNextActions.length) {
            <div>
              <strong style="font-size: 0.8rem;">Recommended next actions:</strong>
              <ul style="margin: 0.2rem 0 0; padding-left: 1.15rem; font-size: 0.8rem;">
                @for (a of p.recommendedNextActions; track a) { <li>{{ a }}</li> }
              </ul>
            </div>
          }
        </div>
      }
    </section>
  `,
})
export class EngagementTimelinePanel {
  readonly oppRef = input<string>('OPP-2027-014');

  private readonly api = inject(EngagementIntelApi);
  private readonly toast = inject(WcToastService);
  private readonly aiStore = inject(AiActivityStore);

  protected readonly view = signal<TimelineView>('FEED');
  protected readonly showForm = signal(false);
  protected readonly saving = signal(false);
  protected readonly search = signal('');
  protected readonly types = signal<readonly EngagementTypeOption[]>([]);
  protected readonly data = signal<EngagementTimelineResponse | null>(null);
  protected readonly prep = signal<MeetingPrepBrief | null>(null);

  protected readonly formType = signal('DEMO_CUSTOM');
  protected readonly formTitle = signal('');
  protected readonly formStatus = signal('COMPLETED');
  protected readonly formNotes = signal('');
  protected readonly formModules = signal('');
  protected readonly formFeedback = signal('');
  protected readonly formConf = signal('INTERNAL');
  protected readonly runAi = signal(true);

  protected readonly when = (v: string | null | undefined) => (v ? formatDateTime(v) : '');

  protected readonly nonEmptyLanes = computed(() => {
    const lanes = this.data()?.swimlanes ?? {};
    return Object.entries(lanes)
      .filter(([, items]) => items.length > 0)
      .map(([name, items]) => ({ name, items }));
  });

  constructor() {
    effect(() => {
      const ref = this.oppRef();
      if (ref) void this.load();
    });
  }

  protected async load(): Promise<void> {
    try {
      const ref = this.oppRef();
      const [types, timeline, prep] = await Promise.all([
        this.types().length ? Promise.resolve(this.types()) : firstValueFrom(this.api.types()),
        firstValueFrom(this.api.timeline({ oppRef: ref, q: this.search().trim() || undefined })),
        firstValueFrom(this.api.prep(ref)),
      ]);
      this.types.set(types);
      this.data.set(timeline);
      this.prep.set(prep);
    } catch {
      // Quietly handle if user lacks engagement screen permission
    }
  }

  protected async submitQuick(): Promise<void> {
    if (!this.formTitle().trim() || this.saving()) return;
    this.saving.set(true);
    try {
      await firstValueFrom(this.api.create({
        oppRef: this.oppRef(),
        typeCode: this.formType(),
        title: this.formTitle().trim(),
        status: this.formStatus(),
        notesOrTranscript: this.formNotes().trim() || undefined,
        demoModules: this.formModules().trim() || undefined,
        customerFeedback: this.formFeedback().trim() || undefined,
        confidentiality: this.formConf(),
        runAiAnalysis: this.runAi() && !!this.formNotes().trim(),
      }));
      this.toast.show({ tone: 'success', message: 'Engagement recorded and timeline updated.' });
      this.formTitle.set('');
      this.formNotes.set('');
      this.formModules.set('');
      this.formFeedback.set('');
      this.showForm.set(false);
      await this.load();
      void this.aiStore.refresh();
    } catch {
      this.toast.show({ tone: 'error', message: 'Could not save engagement. Check permissions and try again.' });
    } finally {
      this.saving.set(false);
    }
  }

  protected async analyze(item: EngagementRecord): Promise<void> {
    try {
      await firstValueFrom(this.api.analyze(item.id));
      this.toast.show({ tone: 'info', message: `AI analysis queued for ${item.ref}. Check AI Activity Centre anytime.` });
      await this.load();
      void this.aiStore.refresh();
    } catch {
      this.toast.show({ tone: 'error', message: 'Could not queue AI engagement analysis.' });
    }
  }
}
