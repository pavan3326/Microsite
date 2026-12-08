import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { LucideCircle, LucideCircleCheck, LucideCircleX, LucideInfo, LucideTriangleAlert } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { WcLabelPipe } from '../core/text';
import { WcSpinner } from '../feedback/spinner.component';

/** A line of detail under a summary item; `actionable` makes it a button (e.g. jump to a field). */
export interface WcSummaryEntry {
  id: string;
  text: string;
  meta?: string;
  actionable?: boolean;
}

export type WcSummaryTone = 'neutral' | 'success' | 'warning' | 'error' | 'info' | 'pending';

const ICONS = { neutral: LucideCircle, success: LucideCircleCheck, warning: LucideTriangleAlert, error: LucideCircleX, info: LucideInfo };
const TONE_KEY: Record<WcSummaryTone, string> = {
  neutral: '',
  success: 'wc.formSummary.tone.success',
  warning: 'wc.formSummary.tone.warning',
  error: 'wc.formSummary.tone.error',
  info: 'wc.formSummary.tone.info',
  pending: 'wc.formSummary.tone.pending',
};

/**
 * One line of a `wc-form-summary`: a status icon (never colour alone - the tone is also announced),
 * a small label, the value, and optional projected detail (a list of matches, the errors left).
 */
@Component({
  selector: 'wc-form-summary-item',
  imports: [WcIcon, WcSpinner, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-form-summary-item', '[class]': '"is-" + tone()', '[attr.role]': 'live() ? "status" : null' },
  template: `
    <span class="wc-fsi__icon">
      @if (tone() === 'pending') {
        <wc-spinner size="sm" [delay]="0" [hideLabel]="true" [label]="'wc.formSummary.tone.pending' | transloco" />
      } @else {
        <wc-icon [icon]="icon()" size="xs" />
      }
    </span>
    <div class="wc-fsi__text">
      <span class="wc-fsi__label">{{ label() | wcLabel }}</span>
      @if (value()) {
        <span class="wc-fsi__value">@if (toneKey()) {<span class="wc-visually-hidden">{{ toneKey() | transloco }}: </span>}{{ value() | wcLabel }}</span>
      }
      @if (entries().length) {
        <ul class="wc-fsi__entries">
          @for (e of entries(); track e.id) {
            <li>
              @if (e.actionable) {
                <button type="button" class="wc-fsi__entry wc-fsi__entry--link" (click)="entrySelect.emit(e)">{{ e.text | wcLabel }}</button>
              } @else {
                <span class="wc-fsi__entry">{{ e.text | wcLabel }}</span>
              }
              @if (e.meta) {
                <span class="wc-fsi__meta">{{ e.meta | wcLabel }}</span>
              }
            </li>
          }
        </ul>
      }
      <ng-content />
    </div>
  `,
  styles: `
    :host { display: flex; gap: var(--wc-space-3); padding: var(--wc-space-4) 0; border-top: 1px solid var(--color-divider); }
    :host(:first-child) { border-top: 0; }
    .wc-fsi__icon { display: inline-grid; place-items: center; flex: none; width: 20px; height: 20px; color: var(--color-slate-400); }
    :host(.is-success) .wc-fsi__icon { color: var(--color-success-600); }
    :host(.is-warning) .wc-fsi__icon { color: var(--color-warning-600); }
    :host(.is-error) .wc-fsi__icon { color: var(--color-status-error); }
    :host(.is-info) .wc-fsi__icon { color: var(--color-info-600); }
    .wc-fsi__text { display: flex; flex: 1 1 auto; flex-direction: column; gap: 2px; min-width: 0; }
    .wc-fsi__label { font: var(--wc-type-body-xs); color: var(--wc-color-text-secondary); text-transform: uppercase; letter-spacing: 0.06em; }
    .wc-fsi__value { font: var(--wc-type-body-m-bold); color: var(--color-slate-950); overflow-wrap: anywhere; }
    :host(.is-error) .wc-fsi__value { color: var(--color-status-error); }
    .wc-fsi__entries { display: flex; flex-direction: column; gap: var(--wc-space-2); margin: var(--wc-space-2) 0 0; padding: 0; list-style: none; }
    .wc-fsi__entries li { display: flex; flex-direction: column; gap: 1px; }
    .wc-fsi__entry { font: var(--wc-type-body-s); color: var(--color-slate-900); }
    .wc-fsi__entry--link {
      align-self: flex-start; padding: 0; border: 0; background: none; color: var(--color-text-link); text-align: start;
      text-decoration: underline; text-underline-offset: 3px; cursor: pointer;
    }
    .wc-fsi__entry--link:hover { color: var(--color-aurum-900); }
    .wc-fsi__entry--link:focus-visible { outline: var(--wc-focus-ring-width) solid var(--wc-color-focus-ring); outline-offset: 2px; border-radius: 2px; }
    .wc-fsi__meta { font: var(--wc-type-body-xs); color: var(--wc-color-text-secondary); }
  `,
})
export class WcFormSummaryItem {
  readonly label = input.required<string>();
  readonly value = input<string>('');
  readonly tone = input<WcSummaryTone>('neutral');
  readonly entries = input<WcSummaryEntry[]>([]);
  /** Announce changes politely (role status) - for checks that finish in the background. */
  readonly live = input<boolean>(false);
  readonly entrySelect = output<WcSummaryEntry>();

  protected readonly icon = computed(() => ICONS[this.tone() === 'pending' ? 'neutral' : (this.tone() as keyof typeof ICONS)]);
  protected readonly toneKey = computed(() => TONE_KEY[this.tone()]);
}
