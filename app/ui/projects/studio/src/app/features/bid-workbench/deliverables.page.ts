import { ActivatedRoute, Router } from '@angular/router';
import { BidPicker } from '../bid-setup/bid-picker.component';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BidDeliverablesView, BidWorkbenchExtApi } from '@wc/api/lib/domains/bid/bid-workbench-ext.api';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { commercialProblemText } from '../commercial/commercial-context';

/** DS-BID-09 — Technical proposal, volume sizing workbook, and legal deviations register. */
@Component({
  selector: 'ds-bid-deliverables',
  imports: [BidPicker, FormsModule, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../pursuit/pursuit.scss'],
  template: `
    <div class="ps-page">
      <wc-page-header
        title="Technical proposal, sizing &amp; deviations"
        description="Complete the technical outline (TEC), calculate infrastructure sizing from bank volumes (SIZ), and record legal deviations (LEG)." />

      @if (pick) {
        <ds-bid-picker [route]="ownRoute" lead="Pick the bid you want to work on." />
      } @else if (state() === 'loading') {
        <wc-skeleton preset="list" [rows]="5" />
      } @else if (state() === 'error') {
        <wc-state variant="error" heading="Could not load bid deliverables" [body]="error()" />
      } @else if (data(); as d) {
        <div class="ps-grid-2">
          <section class="ps-card">
            <div class="ps-row">
              <h2 class="ps-h2">1. Technical proposal</h2>
              <span class="ps-pill" [class.ps-pill--pass]="d.technical.status === 'ready'">{{ d.technical.status }}</span>
            </div>
            <label class="ps-field">
              <span class="ps-eyebrow">Architecture summary</span>
              <textarea class="ps-textarea" rows="3" [disabled]="!d.access.editTechnical" [ngModel]="archSummary()" (ngModelChange)="archSummary.set($event)"></textarea>
            </label>
            <label class="ps-field">
              <span class="ps-eyebrow">Security &amp; residency posture</span>
              <textarea class="ps-textarea" rows="3" [disabled]="!d.access.editTechnical" [ngModel]="secPosture()" (ngModelChange)="secPosture.set($event)"></textarea>
            </label>
            @if (d.access.editTechnical) {
              <div class="ps-actions">
                <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="saveTechnical()">Save technical outline</button>
              </div>
            }
          </section>

          <section class="ps-card">
            <div class="ps-row">
              <h2 class="ps-h2">2. Volume sizing workbook</h2>
              <span class="ps-pill ps-pill--pass">{{ d.sizing.recommendedTier }}</span>
            </div>
            <div class="ps-metrics">
              <div class="ps-metric">
                <span class="ps-metric__label">Recommended tier</span>
                <strong class="ps-metric__value">{{ d.sizing.recommendedTier }}</strong>
              </div>
              <div class="ps-metric">
                <span class="ps-metric__label">Estimated monthly infra</span>
                <strong class="ps-metric__value">{{ d.sizing.estimatedMonthlyInfraGbp == null ? 'Not sized yet' : '£' + d.sizing.estimatedMonthlyInfraGbp }}</strong>
              </div>
            </div>
            <div class="ps-form-grid">
              <label class="ps-field">
                <span class="ps-eyebrow">Concurrent users</span>
                <input class="ps-input" type="number" [disabled]="!d.access.editSizing" [ngModel]="users()" (ngModelChange)="users.set(+$event)" />
              </label>
              <label class="ps-field">
                <span class="ps-eyebrow">Peak TPS</span>
                <input class="ps-input" type="number" [disabled]="!d.access.editSizing" [ngModel]="tps()" (ngModelChange)="tps.set(+$event)" />
              </label>
              <label class="ps-field">
                <span class="ps-eyebrow">Storage (TB)</span>
                <input class="ps-input" type="number" [disabled]="!d.access.editSizing" [ngModel]="storageTb()" (ngModelChange)="storageTb.set(+$event)" />
              </label>
            </div>
            @if (d.access.editSizing) {
              <div class="ps-actions">
                <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="saveSizing()">Recalculate &amp; save sizing</button>
              </div>
            }
          </section>
        </div>

        <section class="ps-card">
          <h2 class="ps-h2">3. Legal deviations register ({{ d.deviations.length }})</h2>
          @if (d.access.editDeviations) {
            <div class="ps-form-grid">
              <label class="ps-field">
                <span class="ps-eyebrow">RFP / MSA clause</span>
                <input class="ps-input" type="text" placeholder="e.g. Clause 18.4 — Indemnity" [ngModel]="clause()" (ngModelChange)="clause.set($event)" />
              </label>
              <label class="ps-field">
                <span class="ps-eyebrow">Risk level</span>
                <select class="ps-select" [ngModel]="risk()" (ngModelChange)="risk.set($event)">
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </label>
              <label class="ps-field ps-field--full">
                <span class="ps-eyebrow">Intellect position / redline</span>
                <textarea class="ps-textarea" rows="2" [ngModel]="position()" (ngModelChange)="position.set($event)"></textarea>
              </label>
            </div>
            <div class="ps-actions">
              <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="addDeviation()">Add legal deviation</button>
            </div>
          }
          <div class="ps-list">
            @for (dev of d.deviations; track dev.id) {
              <div class="ps-item">
                <div class="ps-row">
                  <strong>{{ dev.clause }}</strong>
                  <span class="ps-pill" [class.ps-pill--danger]="dev.risk === 'high'" [class.ps-pill--warn]="dev.risk === 'medium'">{{ dev.risk }} risk</span>
                </div>
                <p class="ps-body">{{ dev.position }}</p>
                <p class="ps-small">Logged by {{ dev.author }} · {{ dev.loggedAt }}</p>
              </div>
            }
          </div>
          @if (notice()) { <p class="ps-notice">{{ notice() }}</p> }
          @if (actionError()) { <p class="ps-error">{{ actionError() }}</p> }
        </section>
      }
    </div>
  `,
})
export class BidDeliverablesPage {
  private readonly api = inject(BidWorkbenchExtApi);
  // 10-Dec-2026 write sweep: this screen always worked on the sample bid. It now follows ?bid=, and opened
  // from the menu with no bid it shows the person's bids to pick from, like the set-up screens (we never guess).
  private readonly route = inject(ActivatedRoute);
  protected readonly pick = !this.route.snapshot.queryParamMap.get('bid');
  protected readonly ownRoute = inject(Router).url.split('?')[0];
  private get bidRef(): string {
    return this.route.snapshot.queryParamMap.get('bid') ?? '';
  }

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly actionError = signal('');
  protected readonly notice = signal('');
  protected readonly busy = signal(false);
  protected readonly data = signal<BidDeliverablesView | null>(null);
  protected readonly archSummary = signal('');
  protected readonly secPosture = signal('');
  protected readonly users = signal(250);
  protected readonly tps = signal(120);
  protected readonly storageTb = signal(8);
  protected readonly clause = signal('');
  protected readonly position = signal('');
  protected readonly risk = signal('medium');

  constructor() { if (!this.pick) void this.load(); }

  protected async load(): Promise<void> {
    this.state.set('loading');
    this.error.set('');
    try {
      const res = await firstValueFrom(this.api.getDeliverables(this.bidRef));
      this.apply(res);
      this.state.set('ready');
    } catch (e) {
      this.error.set(commercialProblemText(e, 'Could not load deliverables.'));
      this.state.set('error');
    }
  }

  private apply(res: BidDeliverablesView): void {
    this.data.set(res);
    this.archSummary.set(res.technical.architectureSummary);
    this.secPosture.set(res.technical.securityPosture);
    this.users.set(res.sizing.concurrentUsers);
    this.tps.set(res.sizing.peakTps);
    this.storageTb.set(res.sizing.storageTb);
  }

  protected async saveTechnical(): Promise<void> {
    const d = this.data();
    if (!d || this.busy()) return;
    this.busy.set(true); this.notice.set(''); this.actionError.set('');
    try {
      this.apply(await firstValueFrom(this.api.updateTechnical(this.bidRef, d.technical.version, {
        architectureSummary: this.archSummary().trim(),
        securityPosture: this.secPosture().trim(),
        status: 'ready',
      })));
      this.notice.set('Technical proposal outline saved.');
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Could not save technical outline.'));
    } finally { this.busy.set(false); }
  }

  protected async saveSizing(): Promise<void> {
    const d = this.data();
    if (!d || this.busy()) return;
    this.busy.set(true); this.notice.set(''); this.actionError.set('');
    try {
      this.apply(await firstValueFrom(this.api.updateSizing(this.bidRef, d.sizing.version, {
        concurrentUsers: Number(this.users()),
        peakTps: Number(this.tps()),
        storageTb: Number(this.storageTb()),
        status: 'ready',
      })));
      this.notice.set('Sizing workbook recalculated and saved.');
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Could not save sizing.'));
    } finally { this.busy.set(false); }
  }

  protected async addDeviation(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.notice.set(''); this.actionError.set('');
    try {
      this.apply(await firstValueFrom(this.api.addDeviation(this.bidRef, {
        clause: this.clause().trim(),
        position: this.position().trim(),
        risk: this.risk(),
      })));
      this.clause.set(''); this.position.set('');
      this.notice.set('Legal deviation logged.');
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Could not add deviation.'));
    } finally { this.busy.set(false); }
  }
}
