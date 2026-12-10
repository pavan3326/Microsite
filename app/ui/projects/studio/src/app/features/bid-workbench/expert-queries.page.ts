import { ActivatedRoute, Router } from '@angular/router';
import { BidPicker } from '../bid-setup/bid-picker.component';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BidWorkbenchExtApi, ExpertQueryItem, ExpertQueryList } from '@wc/api/lib/domains/bid/bid-workbench-ext.api';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { commercialProblemText } from '../commercial/commercial-context';

/** DS-BID-06 — Ask an expert: route unsourced RFP lines to specialists and capture canonical answers. */
@Component({
  selector: 'ds-expert-queries',
  imports: [BidPicker, FormsModule, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../pursuit/pursuit.scss'],
  template: `
    <div class="ps-page">
      <wc-page-header
        title="Ask an expert"
        description="Route unsourced RFP lines to product or security specialists and flag verified answers for library promotion." />

      @if (pick) {
        <ds-bid-picker [route]="ownRoute" lead="Pick the bid you want to work on." />
      } @else if (state() === 'loading') {
        <wc-skeleton preset="list" [rows]="5" />
      } @else if (state() === 'error') {
        <wc-state variant="error" heading="Could not load expert queries" [body]="error()" />
      } @else if (data(); as d) {
        @if (d.access.ask) {
          <section class="ps-card">
            <h2 class="ps-h2">Route a line to a specialist</h2>
            <div class="ps-form-grid">
              <label class="ps-field">
                <span class="ps-eyebrow">Requirement line ref</span>
                <input class="ps-input" type="text" placeholder="e.g. B.14" [ngModel]="lineRef()" (ngModelChange)="lineRef.set($event)" />
              </label>
              <label class="ps-field">
                <span class="ps-eyebrow">Specialist</span>
                <input class="ps-input" type="text" placeholder="e.g. Elena Novak (Product Library)" [ngModel]="expertName()" (ngModelChange)="expertName.set($event)" />
              </label>
              <label class="ps-field ps-field--full">
                <span class="ps-eyebrow">Question for specialist</span>
                <textarea class="ps-textarea" rows="2" placeholder="What needs confirming from product or security?" [ngModel]="question()" (ngModelChange)="question.set($event)"></textarea>
              </label>
            </div>
            <div class="ps-actions">
              <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="ask()">Send to specialist</button>
            </div>
          </section>
        }

        <section class="ps-card">
          <h2 class="ps-h2">Expert queries for {{ d.bidRef }} ({{ d.items.length }})</h2>
          <div class="ps-list">
            @for (q of d.items; track q.id) {
              <div class="ps-item">
                <div class="ps-row">
                  <strong>{{ q.lineRef }} · {{ q.expertName }}</strong>
                  <span class="ps-pill" [class.ps-pill--pass]="q.status === 'answered'" [class.ps-pill--warn]="q.status === 'open'">{{ q.status }}</span>
                </div>
                <p class="ps-body">{{ q.question }}</p>
                <p class="ps-small">Asked by {{ q.askedBy }} · {{ q.askedAt }}</p>
                @if (q.status === 'answered') {
                  <p class="ps-notice"><strong>Answer ({{ q.answeredBy }}):</strong> {{ q.answer }} @if (q.promoteToLibrary) { · Marked for library promotion }</p>
                } @else if (d.access.answer) {
                  <div class="ps-list">
                    <textarea class="ps-textarea" rows="2" placeholder="Enter specialist answer..." [ngModel]="draftFor(q.id)" (ngModelChange)="setDraft(q.id, $event)"></textarea>
                    <label class="ps-check-row">
                      <input type="checkbox" [checked]="promoteFor(q.id)" (change)="togglePromote(q.id)" />
                      <span class="ps-small">Promote this answer to the canonical product library</span>
                    </label>
                    <div class="ps-actions">
                      <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="answer(q)">Submit specialist answer</button>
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
export class ExpertQueriesPage {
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
  protected readonly data = signal<ExpertQueryList | null>(null);
  protected readonly lineRef = signal('');
  protected readonly expertName = signal('Elena Novak (Product Library)');
  protected readonly question = signal('');
  private readonly drafts = signal<Record<string, string>>({});
  private readonly promotes = signal<Record<string, boolean>>({});

  constructor() { if (!this.pick) void this.load(); }

  protected async load(): Promise<void> {
    this.state.set('loading');
    this.error.set('');
    try {
      this.data.set(await firstValueFrom(this.api.listExpertQueries(this.bidRef)));
      this.state.set('ready');
    } catch (e) {
      this.error.set(commercialProblemText(e, 'Could not load expert queries.'));
      this.state.set('error');
    }
  }

  protected draftFor(id: string): string { return this.drafts()[id] ?? ''; }
  protected setDraft(id: string, val: string): void { this.drafts.update((m) => ({ ...m, [id]: val })); }
  protected promoteFor(id: string): boolean { return this.promotes()[id] ?? true; }
  protected togglePromote(id: string): void { this.promotes.update((m) => ({ ...m, [id]: !(m[id] ?? true) })); }

  protected async ask(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.notice.set('');
    this.actionError.set('');
    try {
      await firstValueFrom(this.api.createExpertQuery(this.bidRef, {
        lineRef: this.lineRef().trim(),
        expertName: this.expertName().trim(),
        question: this.question().trim(),
      }));
      this.lineRef.set('');
      this.question.set('');
      this.notice.set('Question routed to specialist.');
      this.data.set(await firstValueFrom(this.api.listExpertQueries(this.bidRef)));
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Could not route question.'));
    } finally {
      this.busy.set(false);
    }
  }

  protected async answer(q: ExpertQueryItem): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.notice.set('');
    this.actionError.set('');
    try {
      await firstValueFrom(this.api.answerExpertQuery(this.bidRef, q.id, q.version, {
        answer: this.draftFor(q.id).trim(),
        promoteToLibrary: this.promoteFor(q.id),
      }));
      this.notice.set(`Answered ${q.lineRef}.`);
      this.data.set(await firstValueFrom(this.api.listExpertQueries(this.bidRef)));
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Could not submit answer.'));
    } finally {
      this.busy.set(false);
    }
  }
}
