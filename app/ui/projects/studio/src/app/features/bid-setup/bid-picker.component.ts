import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { LucideChevronRight } from '@lucide/angular';
import { BidApi } from '@wc/api/lib/domains/bid/bid.api';
import type { BidSummary } from '@wc/api/lib/domains/bid/bid.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcIcon } from '@wc/ui/lib/core/icon.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { formatDate } from '@wc/ui/lib/format/format';
import { firstValueFrom } from 'rxjs';
import { problemText } from './bid-setup-context';

/**
 * The person's bids to pick from, when a set-up screen is opened from the menu with no bid on the address (slice 1
 * review, 9 Dec 2026: set-up, RFP import and scale mapping were dead ends that said "Pick a bid first" with nothing to
 * pick). Lists the bids the service lets this person open (GET /bids), bank first, and links each to the same screen
 * with `?bid=`. One bid or many, the person chooses; we never guess.
 */
@Component({
  selector: 'ds-bid-picker',
  imports: [RouterLink, TranslocoPipe, WcButton, WcIcon, WcSkeleton, WcState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="ds-bp" [attr.aria-labelledby]="'ds-bp-h'" data-testid="DS-BID__picker">
      <h2 class="ds-bp__h" id="ds-bp-h">{{ 'bidSetup.picker.heading' | transloco }}</h2>
      <p class="ds-bp__lead">{{ lead() }}</p>
      @switch (state()) {
        @case ('loading') { <wc-skeleton preset="list" [rows]="3" /> }
        @case ('error') {
          <wc-state variant="error" [heading]="'bidSetup.loadError' | transloco" [body]="error()">
            <button wcButton variant="tertiary" type="button" (click)="load()">{{ 'bidSetup.retry' | transloco }}</button>
          </wc-state>
        }
        @case ('ready') {
          @if (bids().length) {
            <ul class="ds-bp__list">
              @for (b of bids(); track b.ref) {
                <li>
                  <a class="ds-bp__item" [routerLink]="route()" [queryParams]="{ bid: b.ref }" [attr.data-testid]="'DS-BID__pick-' + b.ref">
                    <span class="ds-bp__t">
                      <span class="ds-bp__bank">{{ b.account ?? b.title }}</span>
                      <span class="ds-bp__deal">{{ b.account ? b.title : '' }}</span>
                    </span>
                    <span class="ds-bp__meta">
                      @if (b.dueAt) { <span>{{ 'bidSetup.picker.due' | transloco: { date: date(b.dueAt) } }}</span> }
                      <span>{{ (b.totalLines === 1 ? 'bidSetup.picker.lineOne' : 'bidSetup.picker.lines') | transloco: { n: b.totalLines } }}</span>
                    </span>
                    <wc-icon class="ds-bp__go" [icon]="chevron" size="sm" />
                  </a>
                </li>
              }
            </ul>
          } @else {
            <wc-state variant="first-use" [heading]="'bidSetup.picker.noneHeading' | transloco" [body]="'bidSetup.picker.noneBody' | transloco" />
          }
        }
      }
    </section>
  `,
  styles: `
    .ds-bp { display: grid; gap: var(--wc-space-3); padding: var(--wc-space-5); border-radius: var(--wc-radius-card); background: var(--color-container); box-shadow: inset 0 0 0 1px var(--color-divider); min-width: 0; }
    .ds-bp__h { margin: 0; font: var(--wc-type-sh2); color: var(--color-heading); }
    .ds-bp__lead { margin: 0; font: var(--wc-type-body-m); color: var(--color-body-m); }
    .ds-bp__list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--wc-space-2); }
    .ds-bp__item { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: var(--wc-space-3); padding: var(--wc-space-3) var(--wc-space-4);
      border-radius: var(--wc-radius-control); box-shadow: inset 0 0 0 1px var(--color-divider); color: inherit; text-decoration: none; min-height: 38px; }
    .ds-bp__item:hover { background: var(--color-table-row-hover); }
    .ds-bp__item:focus-visible { outline: var(--wc-focus-ring-width) solid var(--wc-color-focus-ring); outline-offset: var(--wc-focus-ring-offset); }
    .ds-bp__t { display: grid; gap: 2px; min-width: 0; }
    .ds-bp__bank { font: var(--wc-type-body-m-bold); color: var(--color-heading); overflow-wrap: anywhere; }
    .ds-bp__deal { font: var(--wc-type-body-m); color: var(--color-body-m); overflow-wrap: anywhere; }
    .ds-bp__meta { display: grid; justify-items: end; gap: 2px; font: var(--wc-type-body-s); color: var(--color-body-m); white-space: nowrap; }
    .ds-bp__go { color: var(--color-body-m); }
    @media (max-width: 599px) {
      .ds-bp { padding: var(--wc-space-4); }
      .ds-bp__item { grid-template-columns: minmax(0, 1fr) auto; }
      .ds-bp__meta { grid-column: 1; justify-items: start; display: flex; gap: var(--wc-space-3); }
      .ds-bp__go { grid-row: 1 / span 2; grid-column: 2; }
    }
  `,
})
export class BidPicker implements OnInit {
  private readonly api = inject(BidApi);
  /** The screen's own address; each bid links to it with `?bid=`. */
  readonly route = input.required<string>();
  /** What the person comes here to do, in one line (the screen's purpose for them). */
  readonly lead = input<string>('');

  protected readonly chevron = LucideChevronRight;
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly bids = signal<readonly BidSummary[]>([]);

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const list = (await firstValueFrom(this.api.listBids())).items;
      this.bids.set([...list].sort((a, b) => (a.dueAt ?? '').localeCompare(b.dueAt ?? '') || a.ref.localeCompare(b.ref)));
      this.state.set('ready');
    } catch (e) {
      this.error.set(problemText(e, ''));
      this.state.set('error');
    }
  }

  protected date(iso: string): string {
    return formatDate(iso);
  }
}
