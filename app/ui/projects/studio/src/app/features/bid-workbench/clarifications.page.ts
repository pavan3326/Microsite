import { ActivatedRoute, Router } from '@angular/router';
import { BidPicker } from '../bid-setup/bid-picker.component';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BidWorkbenchExtApi, ClarificationItem, ClarificationList } from '@wc/api/lib/domains/bid/bid-workbench-ext.api';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { commercialProblemText } from '../commercial/commercial-context';

/** DS-BID-13 — Clarifications after submission: log bank follow-ups, answer from locked response, and sign off promise changes. */
@Component({
  selector: 'ds-clarifications',
  imports: [BidPicker, FormsModule, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../pursuit/pursuit.scss'],
  template: `
    <div class="ps-page">
      <wc-page-header
        title="Clarifications after submission"
        description="Track post-submission bank clarification questions, draft responses from the locked bid, and require product sign-off if a promise changes." />

      @if (pick) {
        <ds-bid-picker [route]="ownRoute" lead="Pick the bid you want to work on." />
      } @else if (state() === 'loading') {
        <wc-skeleton preset="list" [rows]="5" />
      } @else if (state() === 'error') {
        <wc-state variant="error" heading="Could not load clarifications" [body]="error()" />
      } @else if (data(); as d) {
        @if (d.access.log) {
          <section class="ps-card">
            <h2 class="ps-h2">Log a bank clarification question</h2>
            <div class="ps-form-grid">
              <label class="ps-field">
                <span class="ps-eyebrow">RFP line ref</span>
                <input class="ps-input" type="text" placeholder="e.g. A.19" [ngModel]="lineRef()" (ngModelChange)="lineRef.set($event)" />
              </label>
              <label class="ps-field ps-field--full">
                <span class="ps-eyebrow">Bank's question</span>
                <textarea class="ps-textarea" rows="2" [ngModel]="question()" (ngModelChange)="question.set($event)"></textarea>
              </label>
            </div>
            <label class="ps-check-row">
              <input type="checkbox" [checked]="changesPromise()" (change)="changesPromise.set(!changesPromise())" />
              <span class="ps-small">Answer may change a product or delivery promise (requires Product Reviewer sign-off)</span>
            </label>
            <div class="ps-actions">
              <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="log()">Log clarification</button>
            </div>
          </section>
        }

        <section class="ps-card">
          <h2 class="ps-h2">Post-submission clarifications ({{ d.items.length }})</h2>
          <div class="ps-list">
            @for (c of d.items; track c.id) {
              <div class="ps-item">
                <div class="ps-row">
                  <strong>{{ c.id }} · Line {{ c.lineRef }}</strong>
                  <span class="ps-pill" [class.ps-pill--pass]="c.status === 'signed_off' || c.status === 'answered'" [class.ps-pill--warn]="c.status === 'awaiting_signoff' || c.status === 'open'">
                    {{ c.status }}
                  </span>
                </div>
                <p class="ps-body">{{ c.question }}</p>
                @if (c.answer) {
                  <p class="ps-notice"><strong>Response ({{ c.answeredBy }}):</strong> {{ c.answer }}</p>
                }
                @if (c.signedOffBy) {
                  <p class="ps-small">Product sign-off by {{ c.signedOffBy }} on {{ c.signedOffAt }}</p>
                }
                @if (c.status === 'open' && d.access.answer) {
                  <div class="ps-list">
                    <textarea class="ps-textarea" rows="2" placeholder="Draft response from locked bid..." [ngModel]="draftFor(c.id)" (ngModelChange)="setDraft(c.id, $event)"></textarea>
                    <div class="ps-actions">
                      <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="answer(c)">Submit response</button>
                    </div>
                  </div>
                }
                @if (c.status === 'awaiting_signoff' && d.access.signoff) {
                  <div class="ps-actions">
                    <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="signoff(c)">Sign off promise change</button>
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
export class ClarificationsPage {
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
  protected readonly data = signal<ClarificationList | null>(null);
  protected readonly lineRef = signal('');
  protected readonly question = signal('');
  protected readonly changesPromise = signal(false);
  private readonly drafts = signal<Record<string, string>>({});

  constructor() { if (!this.pick) void this.load(); }

  protected async load(): Promise<void> {
    this.state.set('loading'); this.error.set('');
    try {
      this.data.set(await firstValueFrom(this.api.listClarifications(this.bidRef)));
      this.state.set('ready');
    } catch (e) {
      this.error.set(commercialProblemText(e, 'Could not load clarifications.'));
      this.state.set('error');
    }
  }

  protected draftFor(id: string): string { return this.drafts()[id] ?? ''; }
  protected setDraft(id: string, val: string): void { this.drafts.update((m) => ({ ...m, [id]: val })); }

  protected async log(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.notice.set(''); this.actionError.set('');
    try {
      await firstValueFrom(this.api.createClarification(this.bidRef, {
        lineRef: this.lineRef().trim() || 'General',
        question: this.question().trim(),
        changesPromise: this.changesPromise(),
      }));
      this.lineRef.set(''); this.question.set(''); this.changesPromise.set(false);
      this.notice.set('Clarification logged.');
      this.data.set(await firstValueFrom(this.api.listClarifications(this.bidRef)));
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Could not log clarification.'));
    } finally { this.busy.set(false); }
  }

  protected async answer(c: ClarificationItem): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.notice.set(''); this.actionError.set('');
    try {
      await firstValueFrom(this.api.answerClarification(this.bidRef, c.id, c.version, {
        answer: this.draftFor(c.id).trim(),
        changesPromise: c.changesPromise,
      }));
      this.notice.set(`Response saved for ${c.id}.`);
      this.data.set(await firstValueFrom(this.api.listClarifications(this.bidRef)));
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Could not save response.'));
    } finally { this.busy.set(false); }
  }

  protected async signoff(c: ClarificationItem): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.notice.set(''); this.actionError.set('');
    try {
      await firstValueFrom(this.api.signoffClarification(this.bidRef, c.id, c.version));
      this.notice.set(`Product sign-off recorded for ${c.id}.`);
      this.data.set(await firstValueFrom(this.api.listClarifications(this.bidRef)));
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Could not sign off clarification.'));
    } finally { this.busy.set(false); }
  }
}
