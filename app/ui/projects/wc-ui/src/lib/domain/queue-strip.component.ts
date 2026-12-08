import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Params, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { WcLabelPipe } from '../core/text';
import { WcSkeleton } from '../feedback/skeleton.component';

/** One queue in `wc-queue-strip`: name, one short qualifier, count; the tone colours the left edge and the qualifier. */
export interface WcQueueStripItem {
  readonly id: string;
  /** Display text or a text key. */
  readonly label: string;
  /** "1 due in 5 days", "2 overdue" — display text or a text key. */
  readonly qualifier?: string | null;
  readonly count: number;
  /** `error`: escalated or overdue; `warning`: due soon; `neutral` (default): plain edge. */
  readonly tone?: 'error' | 'warning' | 'neutral';
  readonly link: string | readonly unknown[];
  readonly query?: Params | null;
}

/**
 * Compact queue strip (CR-TODAY-04, today.md 4.1 item 2): every queue as one 56 px row — name and qualifier on the
 * left, the count on the right, a coloured left edge for escalated / overdue (error) or due soon (warning). The strip
 * lays its items out itself: auto-fit from 150 px, 3 across under 760 px, 2 across under 480 px. Loading shows six
 * placeholders; an error shows "Unavailable" with **Try again** (`retry`). `wc-queue-tile` with `compact` still stacks
 * head, name, count and lines — use it where a tile, not a row, is wanted.
 */
@Component({
  selector: 'wc-queue-strip',
  imports: [RouterLink, TranslocoPipe, WcLabelPipe, WcSkeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-queue-strip' },
  template: `
    <ul class="wc-qs" [attr.aria-label]="label() | wcLabel" data-testid="wc-queue-strip">
      @if (state() === 'loading') {
        @for (n of placeholders; track n) {
          <li class="wc-qs__item"><span class="wc-qs__cell"><wc-skeleton shape="text" width="70%" /><wc-skeleton shape="text" width="40%" /></span></li>
        }
      } @else if (state() === 'error') {
        <li class="wc-qs__item">
          <span class="wc-qs__cell" data-testid="wc-queue-strip__error">
            <span class="wc-qs__name">{{ 'common.unavailable' | transloco }}</span>
            <button type="button" class="wc-qs__retry" (click)="retry.emit()" data-testid="wc-queue-strip__retry">{{ 'common.tryAgain' | transloco }}</button>
          </span>
        </li>
      } @else {
        @for (q of items(); track q.id) {
          <li class="wc-qs__item" [attr.data-tone]="q.tone ?? 'neutral'">
            <a class="wc-qs__cell" [routerLink]="q.link" [queryParams]="q.query ?? null" [attr.data-testid]="'wc-queue-strip__' + q.id">
              <span class="wc-qs__text">
                <span class="wc-qs__name">{{ q.label | wcLabel }}</span>
                @if (q.qualifier) {
                  <span class="wc-qs__qualifier">{{ q.qualifier | wcLabel }}</span>
                }
              </span>
              <strong class="wc-qs__count" [attr.data-testid]="'wc-queue-strip__count-' + q.id">{{ q.count }}</strong>
            </a>
          </li>
        }
      }
    </ul>
  `,
  styles: `
    :host { display: block; }
    .wc-qs { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--wc-space-3); grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); }
    .wc-qs__item { min-width: 0; background: var(--color-container); border: 1px solid var(--color-divider); border-inline-start-width: 3px; border-radius: var(--wc-radius-card); }
    .wc-qs__item[data-tone='error'] { border-inline-start-color: var(--color-status-error); }
    .wc-qs__item[data-tone='warning'] { border-inline-start-color: var(--color-status-warning); }
    .wc-qs__cell { display: flex; align-items: center; justify-content: space-between; gap: var(--wc-space-2); min-height: 56px; padding: var(--wc-space-2) var(--wc-space-3); color: inherit; text-decoration: none; }
    a.wc-qs__cell:hover .wc-qs__name { text-decoration: underline; }
    a.wc-qs__cell:focus-visible { outline: 2px solid var(--wc-color-focus-ring); outline-offset: 2px; border-radius: var(--wc-radius-card); }
    .wc-qs__text { display: flex; flex-direction: column; min-width: 0; }
    .wc-qs__name { font: var(--wc-type-body-m-bold); color: var(--color-body-m); overflow-wrap: anywhere; }
    .wc-qs__qualifier { font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    [data-tone='error'] .wc-qs__qualifier { color: var(--color-status-error); }
    [data-tone='warning'] .wc-qs__qualifier { color: var(--color-status-warning); }
    .wc-qs__count { font: var(--wc-type-sh2); font-variant-numeric: var(--wc-numeric); color: var(--color-body-m); }
    .wc-qs__retry { background: none; border: 0; padding: 0; color: var(--color-text-link); text-decoration: underline; cursor: pointer; font: inherit; }
    @media (max-width: 759.98px) { .wc-qs { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
    @media (max-width: 479.98px) { .wc-qs { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  `,
})
export class WcQueueStrip {
  readonly items = input.required<readonly WcQueueStripItem[]>();
  readonly state = input<'loading' | 'ready' | 'error'>('ready');
  /** The list's accessible name (text or key). */
  readonly label = input<string>('wc.queueStrip.label');
  readonly retry = output<void>();
  protected readonly placeholders = [1, 2, 3, 4, 5, 6];
}
