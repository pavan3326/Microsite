import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { LucideCircle, LucideCircleAlert, LucideCircleCheck, LucideCircleDashed } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { WcLabelPipe } from '../core/text';
import { WcFormNavItem, WcFormSectionState } from './form-layout.models';

const STATE_ICON = { 'not-started': LucideCircle, 'in-progress': LucideCircleDashed, complete: LucideCircleCheck, error: LucideCircleAlert };
const STATE_KEY: Record<WcFormSectionState, string> = {
  'not-started': 'wc.formLayout.state.notStarted',
  'in-progress': 'wc.formLayout.state.inProgress',
  complete: 'wc.formLayout.state.complete',
  error: 'wc.formLayout.state.error',
};

/**
 * The section navigator inside `wc-form-layout` (08 §2): progress, each section with its completion
 * state (icon plus announced text - never colour alone) and the current-section marker. `list` in the
 * wide band; `row` (scrolling chips) otherwise. The layout owns scroll-spy and the jump.
 */
@Component({
  selector: 'wc-form-nav',
  imports: [WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-form-nav', '[class.wc-form-nav--row]': 'mode() === "row"' },
  template: `
    <nav class="wc-fl__nav" [attr.aria-label]="label() || ('wc.formLayout.sections' | transloco)">
      <div class="wc-fl__progress" aria-hidden="true">
        <span class="wc-fl__progress-text">{{ 'wc.formLayout.progress' | transloco: { done: done(), total: items().length } }}</span>
        <span class="wc-fl__progress-track"><span class="wc-fl__progress-bar" [class]="'wc-fl__progress-bar--' + progressStep()"></span></span>
      </div>
      <ol class="wc-fl__list">
        @for (s of items(); track s.id) {
          <li>
            <button
              type="button"
              class="wc-fl__item"
              [class]="'is-' + s.state"
              [class.is-current]="s.id === current()"
              [attr.aria-current]="s.id === current() ? 'location' : null"
              [attr.data-testid]="testIdPrefix() ? testIdPrefix() + '__nav-' + s.id : null"
              (click)="choose.emit(s.id)"
            >
              <wc-icon class="wc-fl__state" [icon]="icon(s.state)" size="xs" />
              <span class="wc-fl__text">
                <span class="wc-fl__label">{{ s.label | wcLabel }}</span>
                @if (s.optional && s.state !== 'complete' && mode() === 'list') {
                  <span class="wc-fl__opt">{{ 'wc.formLayout.optional' | transloco }}</span>
                }
              </span>
              <span class="wc-visually-hidden">, {{ stateKey(s.state) | transloco }}</span>
            </button>
          </li>
        }
      </ol>
    </nav>
  `,
  styleUrl: './form-nav.component.scss',
})
export class WcFormNav {
  readonly items = input.required<WcFormNavItem[]>();
  readonly current = input<string>('');
  readonly mode = input<'list' | 'row'>('list');
  readonly label = input<string>('');
  readonly testIdPrefix = input<string>('');
  readonly choose = output<string>();

  protected readonly done = computed(() => this.items().filter((s) => s.state === 'complete').length);
  /** Progress in tenths, so the bar width is a class rather than an inline style. */
  protected readonly progressStep = computed(() => (this.items().length ? Math.round((this.done() / this.items().length) * 10) : 0));

  protected icon(state: WcFormSectionState) {
    return STATE_ICON[state];
  }

  protected stateKey(state: WcFormSectionState): string {
    return STATE_KEY[state];
  }
}
