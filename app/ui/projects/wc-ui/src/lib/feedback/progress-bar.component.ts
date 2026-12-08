import { WcLabelPipe } from '../core/text';
import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatProgressBar } from '@angular/material/progress-bar';
import { LucideCircleCheck, LucideCircleX } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';

/**
 * B5.8 Progress bar: determinate ("3 of 50 documents uploaded") or indeterminate (value null).
 * 6 px Slate 200 track, Aurum 700 fill; Success 600 when complete, Error 600 when failed.
 * Progress is truthful (LD-08): never a fake percentage.
 */
@Component({
  selector: 'wc-progress-bar',
  imports: [MatProgressBar, WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-progress', '[class]': '"wc-progress--" + state()' },
  template: `
    @if (label() || valueText()) {
      <div class="wc-progress__label">
        <span>
          @if (state() === 'complete') {<wc-icon [icon]="okIcon" size="xs" />}
          @if (state() === 'failed') {<wc-icon [icon]="errIcon" size="xs" />}
          {{ label() | wcLabel }}
        </span>
        @if (valueText()) {<span class="wc-progress__value">{{ valueText() }}</span>}
      </div>
    }
    <mat-progress-bar
      [mode]="value() === null ? 'indeterminate' : 'determinate'"
      [value]="value() ?? 0"
      [attr.aria-label]="label() || ('wc.progressBar.label' | transloco)"
      [attr.aria-valuetext]="ariaText() || null"
    />
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 6px; width: 100%; }
    :host(.wc-progress--complete) { --mat-progress-bar-active-indicator-color: var(--color-status-success); }
    :host(.wc-progress--failed) { --mat-progress-bar-active-indicator-color: var(--color-status-error); }
    .wc-progress__label { display: flex; justify-content: space-between; gap: var(--wc-space-3); font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    .wc-progress__label span { display: inline-flex; align-items: center; gap: 4px; }
    :host(.wc-progress--complete) .wc-progress__label { color: var(--color-status-success); font-weight: 600; }
    :host(.wc-progress--failed) .wc-progress__label { color: var(--color-status-error); font-weight: 600; }
    .wc-progress__value { font-variant-numeric: var(--wc-numeric); }
  `,
})
export class WcProgressBar {
  /** 0-100; null = indeterminate. */
  readonly value = input<number | null>(null);
  readonly label = input<string>('');
  /** "3 of 50" - shown right-aligned and used as aria-valuetext. */
  readonly valueText = input<string>('');
  readonly state = input<'running' | 'complete' | 'failed'>('running');

  protected readonly okIcon = LucideCircleCheck;
  protected readonly errIcon = LucideCircleX;
  protected readonly ariaText = computed(() => [this.valueText(), this.label()].filter(Boolean).join(' '));
}
