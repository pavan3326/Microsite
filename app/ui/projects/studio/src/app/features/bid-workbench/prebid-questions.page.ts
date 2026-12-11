import { ActivatedRoute, Router } from '@angular/router';
import { BidPicker } from '../bid-setup/bid-picker.component';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BidWorkbenchExtApi, PrebidQuestionItem, PrebidQuestionList } from '@wc/api/lib/domains/bid/bid-workbench-ext.api';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { commercialProblemText } from '../commercial/commercial-context';

/** DS-BID-10 — Pre-bid questions raised to the bank and official bank answers. */
@Component({
  selector: 'ds-prebid-questions',
  imports: [BidPicker, FormsModule, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../pursuit/pursuit.scss'],
  template: `
    <div class="ps-page">
      <wc-page-header
        title="Pre-bid questions"
        description="Capture clarification questions to submit to the bank before the Q&amp;A cutoff and log official bank responses." />

      @if (pick) {
        <ds-bid-picker [route]="ownRoute" lead="Pick the bid you want to work on." />
      } @else if (state() === 'loading') {
        <wc-skeleton preset="list" [rows]="5" />
      } @else if (state() === 'error') {
        <wc-state variant="error" heading="Could not load pre-bid questions" [body]="error()" />
      } @else if (data(); as d) {
        @if (d.access.suggest) {
          <section class="ps-card">
            <h2 class="ps-h2">Raise a pre-bid question</h2>
            <div class="ps-form-grid">
              <label class="ps-field">
                <span class="ps-eyebrow">RFP section</span>
                <input class="ps-input" type="text" placeholder="e.g. Section 5 — Commercial" [ngModel]="section()" (ngModelChange)="section.set($event)" />
              </label>
              <label class="ps-field ps-field--full">
                <span class="ps-eyebrow">Question for the bank</span>
                <textarea class="ps-textarea" rows="2" [ngModel]="question()" (ngModelChange)="question.set($event)"></textarea>
              </label>
            </div>
            <div class="ps-actions">
              <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="submit()">Add question</button>
            </div>
          </section>
        }

        <section class="ps-card">
          <h2 class="ps-h2">Pre-bid Q&amp;A register ({{ d.items.length }})</h2>
          <div class="ps-list">
            @for (q of d.items; track q.id) {
              <div class="ps-item">
                <div class="ps-row">
                  <strong>{{ q.id }} · {{ q.section }}</strong>
                  <span class="ps-pill" [class.ps-pill--pass]="q.status === 'answered'" [class.ps-pill--warn]="q.status !== 'answered'">{{ q.status }}</span>
                </div>
                <p class="ps-body">{{ q.question }}</p>
                <p class="ps-small">Raised by {{ q.raisedBy }}</p>
                @if (q.status === 'answered') {
                  <p class="ps-notice"><strong>Bank response:</strong> {{ q.bankAnswer }}</p>
                } @else if (d.access.logAnswer) {
                  <div class="ps-list">
                    <textarea class="ps-textarea" rows="2" placeholder="Paste the bank's official response..." [ngModel]="draftFor(q.id)" (ngModelChange)="setDraft(q.id, $event)"></textarea>
                    <div class="ps-actions">
                      <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="logAnswer(q)">Log bank answer</button>
                    </div>
                  </div>
                }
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
export class PrebidQuestionsPage {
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
  protected readonly data = signal<PrebidQuestionList | null>(null);
  protected readonly section = signal('');
  protected readonly question = signal('');
  private readonly drafts = signal<Record<string, string>>({});

  constructor() { if (!this.pick) void this.load(); }

  protected async load(): Promise<void> {
    this.state.set('loading'); this.error.set('');
    try {
      this.data.set(await firstValueFrom(this.api.listPrebidQuestions(this.bidRef)));
      this.state.set('ready');
    } catch (e) {
      this.error.set(commercialProblemText(e, 'Could not load pre-bid questions.'));
      this.state.set('error');
    }
  }

  protected draftFor(id: string): string { return this.drafts()[id] ?? ''; }
  protected setDraft(id: string, v: string): void { this.drafts.update((m) => ({ ...m, [id]: v })); }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.notice.set(''); this.actionError.set('');
    try {
      await firstValueFrom(this.api.createPrebidQuestion(this.bidRef, { section: this.section().trim(), question: this.question().trim() }));
      this.section.set(''); this.question.set('');
      this.notice.set('Pre-bid question logged.');
      this.data.set(await firstValueFrom(this.api.listPrebidQuestions(this.bidRef)));
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Could not add pre-bid question.'));
    } finally { this.busy.set(false); }
  }

  protected async logAnswer(q: PrebidQuestionItem): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.notice.set(''); this.actionError.set('');
    try {
      await firstValueFrom(this.api.logPrebidAnswer(this.bidRef, q.id, q.version, this.draftFor(q.id).trim()));
      this.notice.set(`Logged bank response for ${q.id}.`);
      this.data.set(await firstValueFrom(this.api.listPrebidQuestions(this.bidRef)));
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Could not log bank response.'));
    } finally { this.busy.set(false); }
  }
}
