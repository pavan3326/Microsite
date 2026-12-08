import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, input, viewChild } from '@angular/core';
import { LucideCircleCheck } from '@lucide/angular';
import { TranslocoPipe } from '@jsverse/transloco';
import { WcIcon } from '../core/icon.component';
import { WcLabelPipe } from '../core/text';

/**
 * B8.x Completion moment (CR-L04, WS-12; Peak-end): the end of a journey — what was achieved, what happens
 * next and the one next action (projected as `[wcCompletionAction]`). Restrained for a regulated context:
 * a static success mark, no confetti or celebration; a short fade in only when the user has not asked for
 * reduced motion. The heading takes focus once, so the outcome is announced where the user's attention is.
 */
@Component({
  selector: 'wc-completion',
  imports: [WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-completion', role: 'region', '[attr.aria-labelledby]': 'headingId' },
  template: `
    <div class="wc-cmp__mark" aria-hidden="true"><wc-icon [icon]="check" size="lg" /></div>
    <div class="wc-cmp__body">
      <h2 #outcome class="wc-cmp__heading" tabindex="-1" [id]="headingId">{{ heading() | wcLabel }}</h2>
      @if (summary()) {
        <p class="wc-cmp__summary">{{ summary() | wcLabel }}</p>
      }
      <div class="wc-cmp__cols">
        @if (achieved().length) {
          <section class="wc-cmp__col">
            <h3 class="wc-cmp__label">{{ 'wc.completion.achieved' | transloco }}</h3>
            <ul class="wc-cmp__list">
              @for (a of achieved(); track a) {
                <li>{{ a | wcLabel }}</li>
              }
            </ul>
          </section>
        }
        @if (next().length) {
          <section class="wc-cmp__col">
            <h3 class="wc-cmp__label">{{ 'wc.completion.next' | transloco }}</h3>
            <ul class="wc-cmp__list">
              @for (n of next(); track n) {
                <li>{{ n | wcLabel }}</li>
              }
            </ul>
          </section>
        }
      </div>
      <div class="wc-cmp__action"><ng-content select="[wcCompletionAction]" /></div>
    </div>
  `,
  styleUrl: './completion.component.scss',
})
export class WcCompletion {
  /** What happened, as a sentence (text or key). */
  readonly heading = input.required<string>();
  readonly summary = input<string>('');
  /** What was achieved (text or keys). */
  readonly achieved = input<string[]>([]);
  /** What happens next (text or keys). */
  readonly next = input<string[]>([]);
  /** Move focus to the heading when shown (default on; off when the view is not the result of the user's action). */
  readonly focusOnShow = input<boolean>(true);

  private static seq = 0;
  protected readonly headingId = `wc-cmp-${++WcCompletion.seq}`;
  protected readonly check = LucideCircleCheck;
  private readonly headingEl = viewChild<ElementRef<HTMLElement>>('outcome');

  constructor() {
    afterNextRender(() => {
      if (this.focusOnShow()) this.headingEl()?.nativeElement.focus({ preventScroll: false });
    });
  }
}
