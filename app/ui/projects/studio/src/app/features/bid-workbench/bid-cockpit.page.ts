import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { BidLifecycleBar } from '../bid-setup/bid-lifecycle-bar.component';
import { BidPicker } from '../bid-setup/bid-picker.component';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BidCockpitView, BidWorkbenchExtApi } from '@wc/api/lib/domains/bid/bid-workbench-ext.api';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { commercialProblemText } from '../commercial/commercial-context';

/** DS-BID-08 — Bid cockpit: section readiness, open blockers, and chase reminders. */
@Component({
  selector: 'ds-bid-cockpit',
  imports: [BidLifecycleBar, BidPicker, FormsModule, RouterLink, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../pursuit/pursuit.scss'],
  template: `
    <div class="ps-page">
      <wc-page-header
        title="Bid cockpit"
        description="Monitor RFP readiness by section, track open expert and pre-bid blockers, and chase section owners." />

      @if (!pick) {
        <ds-bid-lifecycle-bar active="cockpit" [bidRef]="bidRef" [statusText]="cockpit() ? (cockpit()!.readinessPct + '% ready · ' + cockpit()!.approvedLines + '/' + cockpit()!.totalLines + ' approved') : ''" />
      }

      @if (pick) {
        <ds-bid-picker [route]="ownRoute" lead="Pick the bid you want to work on." />
      } @else if (state() === 'loading') {
        <wc-skeleton preset="list" [rows]="5" />
      } @else if (state() === 'error') {
        <wc-state variant="error" heading="Could not load bid cockpit" [body]="error()" />
      } @else if (cockpit(); as c) {
        <section class="ps-card">
          <div class="ps-row">
            <div>
              <h2 class="ps-h2">{{ c.title }} ({{ c.bidRef }})</h2>
              <p class="ps-small">Submission deadline: {{ c.dueAt }}</p>
            </div>
            <div class="ps-actions">
              <span class="ps-pill" [class.ps-pill--pass]="c.readinessPct >= 80" [class.ps-pill--warn]="c.readinessPct < 80">
                {{ c.readinessPct }}% ready
              </span>
              <a wcButton variant="ghost" size="small" routerLink="../ds-bid-04" [queryParams]="{ bid: c.bidRef }" data-testid="DS-BID-08__open-workbench">Open workbench</a>
              <a wcButton variant="primary" size="small" routerLink="../ds-bid-11" [queryParams]="{ bid: c.bidRef }" data-testid="DS-BID-08__open-submission">Submission check</a>
            </div>
          </div>
          <div class="ps-metrics">
            <div class="ps-metric">
              <span class="ps-metric__label">Approved lines</span>
              <strong class="ps-metric__value">{{ c.approvedLines }} / {{ c.totalLines }}</strong>
            </div>
            <div class="ps-metric">
              <span class="ps-metric__label">Open expert queries</span>
              <strong class="ps-metric__value">{{ c.openExpertQueries }}</strong>
            </div>
            <div class="ps-metric">
              <span class="ps-metric__label">Open pre-bid questions</span>
              <strong class="ps-metric__value">{{ c.openPrebidQuestions }}</strong>
            </div>
            <div class="ps-metric">
              <span class="ps-metric__label">Submission kit parts</span>
              <strong class="ps-metric__value">{{ c.kitPartsReady }} / {{ c.kitPartsTotal }} ready</strong>
            </div>
          </div>
        </section>

        <div class="ps-grid-2">
          <section class="ps-card">
            <h2 class="ps-h2">Readiness by section</h2>
            <div class="ps-list">
              @for (s of c.sections; track s.code) {
                <div class="ps-item">
                  <div class="ps-row">
                    <strong>Section {{ s.code }} · {{ s.name }}</strong>
                    <span class="ps-pill" [class.ps-pill--pass]="s.flaggedLines === 0" [class.ps-pill--warn]="s.flaggedLines > 0">
                      {{ s.approvedLines }}/{{ s.totalLines }} approved
                    </span>
                  </div>
                  <div class="ps-row">
                    <span class="ps-small">Owner: {{ s.owner }} · {{ s.flaggedLines }} flagged line(s)</span>
                    <a class="ps-small" routerLink="../ds-bid-04" [queryParams]="{ bid: c.bidRef, lane: s.flaggedLines > 0 ? 'needs' : 'all' }">Review lines →</a>
                  </div>
                </div>
              }
            </div>
          </section>

          <section class="ps-card">
            <h2 class="ps-h2">Chase log</h2>
            @if (c.access.chase) {
              <div class="ps-list">
                <label class="ps-field">
                  <span class="ps-eyebrow">Section</span>
                  <select class="ps-select" [ngModel]="sectionCode()" (ngModelChange)="sectionCode.set($event)">
                    @for (s of c.sections; track s.code) {
                      <option [value]="s.code">Section {{ s.code }} — {{ s.name }} ({{ s.owner }})</option>
                    }
                  </select>
                </label>
                <label class="ps-field">
                  <span class="ps-eyebrow">Reminder note</span>
                  <input class="ps-input" type="text" placeholder="e.g. Confirm remaining flagged lines before 4pm" [ngModel]="note()" (ngModelChange)="note.set($event)" />
                </label>
                <div class="ps-actions">
                  <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="chase()">Send chase reminder</button>
                </div>
              </div>
            }
            <div class="ps-list">
              @for (ch of c.chases; track ch.id) {
                <div class="ps-item">
                  <div class="ps-row">
                    <strong>Section {{ ch.sectionCode }}</strong>
                    <span class="ps-small">{{ ch.sentBy }}</span>
                  </div>
                  <p class="ps-body">{{ ch.note }}</p>
                </div>
              }
            </div>
            @if (notice()) { <p class="ps-notice">{{ notice() }}</p> }
            @if (actionError()) { <p class="ps-error">{{ actionError() }}</p> }
          </section>
        </div>
      }
    </div>
  `,
})
export class BidCockpitPage {
  private readonly api = inject(BidWorkbenchExtApi);
  // 10-Dec-2026 write sweep: this screen always worked on the sample bid. It now follows ?bid=, and opened
  // from the menu with no bid it shows the person's bids to pick from, like the set-up screens (we never guess).
  private readonly route = inject(ActivatedRoute);
  protected readonly pick = !this.route.snapshot.queryParamMap.get('bid');
  protected readonly ownRoute = inject(Router).url.split('?')[0];
  protected get bidRef(): string {
    return this.route.snapshot.queryParamMap.get('bid') ?? '';
  }

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly actionError = signal('');
  protected readonly notice = signal('');
  protected readonly busy = signal(false);
  protected readonly cockpit = signal<BidCockpitView | null>(null);
  protected readonly sectionCode = signal('B');
  protected readonly note = signal('');

  constructor() { if (!this.pick) void this.load(); }

  protected async load(): Promise<void> {
    this.state.set('loading');
    this.error.set('');
    try {
      this.cockpit.set(await firstValueFrom(this.api.getCockpit(this.bidRef)));
      this.state.set('ready');
    } catch (e) {
      this.error.set(commercialProblemText(e, 'Could not load bid cockpit.'));
      this.state.set('error');
    }
  }

  protected async chase(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.notice.set('');
    this.actionError.set('');
    try {
      const updated = await firstValueFrom(this.api.chaseSection(this.bidRef, {
        sectionCode: this.sectionCode(),
        note: this.note().trim(),
      }));
      this.cockpit.set(updated);
      this.note.set('');
      this.notice.set(`Chase reminder logged for Section ${this.sectionCode()}.`);
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Could not send chase reminder.'));
    } finally {
      this.busy.set(false);
    }
  }
}
