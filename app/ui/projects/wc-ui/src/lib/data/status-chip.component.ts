import { WcLabelPipe } from '../core/text';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { WcIcon } from '../core/icon.component';
import { WC_TONE_ICON, wcToneForStatus } from '../core/status';
import { WcIconRef, WcTone } from '../core/types';

/**
 * B5.2 Status chip: a read-only status label, always colour + icon + text (ST-01). Tone comes from
 * the controlled vocabulary (04 section 4.2) when not given, so a label maps to one intent
 * everywhere (ST-02). `plain` drops the fill for dense tables (ST-04). Never truncated.
 */
@Component({
  selector: 'wc-status-chip',
  imports: [WcIcon, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-status-chip',
    '[class]': '"wc-status-chip--" + resolvedTone()',
    '[class.wc-status-chip--plain]': 'plain()',
  },
  template: `@if (resolvedIcon()) {<wc-icon [icon]="resolvedIcon()!" size="xs" />}<span>{{ label() | wcLabel }}</span>`,
  styles: `
    :host {
      --_bg: var(--wc-color-status-neutral-tint);
      --_fg: var(--wc-color-status-neutral);
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 24px;
      padding: 0 8px 0 6px;
      border-radius: var(--wc-radius-pill);
      background: var(--_bg);
      color: var(--_fg);
      font: var(--wc-type-body-s-bold);
      white-space: nowrap;
      vertical-align: middle;
    }
    :host(.wc-status-chip--success) { --_bg: var(--wc-color-status-success-tint); --_fg: var(--color-status-success); }
    :host(.wc-status-chip--warning),
    :host(.wc-status-chip--pending) { --_bg: var(--wc-color-status-warning-tint); --_fg: var(--color-status-warning); }
    :host(.wc-status-chip--error) { --_bg: var(--wc-color-status-error-tint); --_fg: var(--color-status-error); }
    :host(.wc-status-chip--info) { --_bg: var(--wc-color-status-info-tint); --_fg: var(--color-status-info); }
    :host(.wc-status-chip--locked) { --_bg: var(--color-slate-100); --_fg: var(--color-slate-800); }
    :host(.wc-status-chip--neutral) { box-shadow: inset 0 0 0 1px var(--color-slate-100); }
    :host(.wc-status-chip--plain) { --_bg: transparent; padding: 0; box-shadow: none; }
  `,
})
export class WcStatusChip {
  readonly label = input.required<string>();
  /** Omit to resolve from the controlled vocabulary. */
  readonly tone = input<WcTone | null>(null);
  /** 'default' = the tone's status icon; null = no icon (only where the text is unambiguous). */
  readonly icon = input<WcIconRef | null | 'default'>('default');
  readonly plain = input<boolean>(false);

  protected readonly resolvedTone = computed(() => this.tone() ?? wcToneForStatus(this.label()));
  protected readonly resolvedIcon = computed(() => {
    const i = this.icon();
    return i === 'default' ? WC_TONE_ICON[this.resolvedTone()] : i;
  });
}
