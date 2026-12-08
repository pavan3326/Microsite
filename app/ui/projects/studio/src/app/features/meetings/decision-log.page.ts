import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { LucideArrowLeft } from '@lucide/angular';
import { MeetingApi } from '@wc/api/lib/domains/meeting/meeting.api';
import type { MeetingDecision } from '@wc/api/lib/domains/meeting/meeting.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton, WcState } from '@wc/ui/lib/feedback';
import { WcDatePipe } from '@wc/ui/lib/format/pipes';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { screenById } from '../../core/consoles';
import { MTG, dealOf, meetingPageContext, problemText } from './meeting-context';

/** Decisions grouped under the day of the meeting they came from, newest first (the service's order). */
export function byMeetingDay(rows: readonly MeetingDecision[]): { day: string; items: MeetingDecision[] }[] {
  const out: { day: string; items: MeetingDecision[] }[] = [];
  for (const d of rows) {
    const day = (d.sourceMeeting.meetingAt ?? '').slice(0, 10);
    const last = out[out.length - 1];
    if (last && last.day === day) last.items.push(d);
    else out.push({ day, items: [d] });
  }
  return out;
}

/**
 * DS-MTG-04 Decision log on the deal (slice 1a). A Read screen, opened from the meeting page: every decision from the
 * meetings the person may see, by date, with who decided, why, and a link back to the meeting it came from. Decisions
 * from meetings the person may not see are not in the list (the service leaves them out).
 */
@Component({
  selector: 'ds-decision-log',
  imports: [WcPageHeader, WcButton, WcSkeleton, WcState, RouterLink, TranslocoPipe, WcDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-page-header [title]="screen?.title ?? ''" [description]="deal() ? ('meetings.dealLine' | transloco: { title: deal()!.title, account: deal()!.account }) : ''">
      <div wcPageActions>
        @if (canSeeMeetings()) {
          <a wcButton variant="tertiary" [icon]="back" [routerLink]="ctx.routeOf(MTG.list)" [queryParams]="{ deal: ctx.deal() }">{{ 'meetings.decisions.back' | transloco }}</a>
        }
      </div>
    </wc-page-header>
    @switch (state()) {
      @case ('loading') {
        <div class="ds-dec__panel"><wc-skeleton preset="list" [rows]="5" /></div>
      }
      @case ('error') {
        <wc-state variant="error" size="page" [heading]="'meetings.loadError' | transloco" [body]="error()">
          <button wcButton variant="primary" type="button" (click)="load(ctx.deal())">{{ 'meetings.retry' | transloco }}</button>
        </wc-state>
      }
      @default {
        @if (!groups().length) {
          <wc-state variant="empty" size="page" [heading]="'meetings.decisions.emptyHeading' | transloco" [body]="'meetings.decisions.emptyBody' | transloco" data-testid="DS-MTG-04__empty" />
        } @else {
          <p class="ds-dec__count">{{ 'meetings.decisions.count' | transloco: { count: total() } }}</p>
          <div class="ds-dec__days" data-testid="DS-MTG-04__log">
            @for (g of groups(); track g.day) {
              <section class="ds-dec__panel" [attr.aria-labelledby]="'ds-dec-' + g.day">
                <h2 class="ds-dec__day" [id]="'ds-dec-' + g.day">{{ g.day | wcDate: 'long' }}</h2>
                <ol class="ds-dec__list" role="list">
                  @for (d of g.items; track d.id) {
                    <li class="ds-dec__item" [attr.data-testid]="'DS-MTG-04__decision-' + d.id">
                      <p class="ds-dec__text">{{ d.text }}</p>
                      <dl class="ds-dec__meta">
                        @if (d.decidedBy) { <div><dt>{{ 'meetings.decisions.who' | transloco }}</dt><dd>{{ d.decidedBy.name }}</dd></div> }
                        @if (d.reason) { <div><dt>{{ 'meetings.decisions.why' | transloco }}</dt><dd>{{ d.reason }}</dd></div> }
                        <div>
                          <dt>{{ 'meetings.decisions.where' | transloco }}</dt>
                          <dd>
                            @if (canSeeMeetings()) {
                              <a [routerLink]="ctx.routeOf(MTG.list)" [queryParams]="{ deal: ctx.deal(), meeting: d.sourceMeeting.id }">{{ d.sourceMeeting.title }}</a>
                            } @else {
                              {{ d.sourceMeeting.title }}
                            }
                            @if (d.sourceLine) { <span class="ds-dec__line">{{ 'meetings.minutes.line' | transloco: { line: d.sourceLine } }}</span> }
                          </dd>
                        </div>
                      </dl>
                    </li>
                  }
                </ol>
              </section>
            }
          </div>
        }
      }
    }
  `,
  styles: `
    .ds-dec__count { margin: 0 0 var(--wc-space-3); font: var(--wc-type-body-m); color: var(--color-body-m); }
    .ds-dec__days { display: grid; gap: var(--wc-space-4); max-width: 960px; }
    .ds-dec__panel { min-width: 0; padding: var(--wc-space-5); border-radius: var(--wc-radius-card); background: var(--color-container); box-shadow: inset 0 0 0 1px var(--color-divider); }
    .ds-dec__day { margin: 0 0 var(--wc-space-2); font: var(--wc-type-sh2); color: var(--color-heading); }
    .ds-dec__list { list-style: none; margin: 0; padding: 0; display: grid; }
    .ds-dec__item { display: grid; gap: var(--wc-space-2); padding: var(--wc-space-3) 0; border-bottom: 1px solid var(--color-divider); min-width: 0; }
    .ds-dec__item:last-child { border-bottom: 0; padding-bottom: 0; }
    .ds-dec__text { margin: 0; font: var(--wc-type-body-m-bold); color: var(--color-heading); overflow-wrap: anywhere; }
    .ds-dec__meta { display: grid; gap: var(--wc-space-1) var(--wc-space-4); margin: 0; grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); }
    .ds-dec__meta > div { min-width: 0; }
    .ds-dec__meta dt { font: var(--wc-type-label); color: var(--color-subheading); }
    .ds-dec__meta dd { margin: 0; font: var(--wc-type-body-m); color: var(--color-body-l); overflow-wrap: anywhere; }
    .ds-dec__meta a { color: var(--color-text-link); }
    .ds-dec__line { margin-inline-start: var(--wc-space-2); font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
  `,
})
export class DecisionLogPage {
  private readonly api = inject(MeetingApi);
  protected readonly ctx = meetingPageContext();
  protected readonly screen = screenById(MTG.decisions);
  protected readonly deal = computed(() => dealOf(this.ctx.deal()));
  protected readonly back = LucideArrowLeft;
  protected readonly MTG = MTG;
  protected readonly canSeeMeetings = computed(() => this.ctx.modeOn(MTG.list) !== null);

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly rows = signal<readonly MeetingDecision[]>([]);
  protected readonly groups = computed(() => byMeetingDay(this.rows()));
  protected readonly total = computed(() => this.rows().length);

  constructor() {
    effect(() => {
      const deal = this.ctx.deal();
      untracked(() => void this.load(deal));
    });
  }

  protected async load(deal: string): Promise<void> {
    this.state.set('loading');
    try {
      this.rows.set((await firstValueFrom(this.api.decisions(deal))).items);
      this.state.set('ready');
    } catch (e) {
      this.error.set(problemText(e, ''));
      this.state.set('error');
    }
  }
}
