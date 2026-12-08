import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, input, output, inject } from '@angular/core';
import { LucideExternalLink } from '@lucide/angular';
import { WcButton } from '../actions/button.component';
import { WcIcon } from '../core/icon.component';
import { WcLabelPipe } from '../core/text';
import { WcNudgeClass, WcSeverity } from '../core/types';
import { WcDescriptionList, WcPair } from '../data/description-list.component';
import { WcSeverityMarker } from '../data/severity.component';
import { WcStatusChip } from '../data/status-chip.component';

export type WcCitationStatus = 'Confirmed' | 'Needs compliance confirmation' | 'None recorded';

/** Text key for each citation status code (wc.json). */
const CITATION_STATUS_KEYS: Record<WcCitationStatus, string> = {
  Confirmed: 'wc.grounding.citationStatus.confirmed',
  'Needs compliance confirmation': 'wc.grounding.citationStatus.needsConfirmation',
  'None recorded': 'wc.grounding.citationStatus.noneRecorded',
};

export interface WcAlertGrounding {
  name: string;
  severity: WcSeverity;
  nudgeClass: WcNudgeClass;
  obligation: string;
  trigger: string;
  threshold: string;
  raised: string;
  stage: 'First' | 'Escalated' | 'Final';
  due?: string;
  resolves: string;
  citation?: { label: string; href?: string };
  citationStatus: WcCitationStatus;
  source?: string;
  actionLabel?: string;
}

/**
 * B9.9 Grounding panel: why an alert or nudge exists and what resolves it - obligation, trigger,
 * threshold, raised, stage, due, what resolves it, citation with its status (Confirmed = success,
 * Needs compliance confirmation = warning, None recorded = neutral) and the action target.
 * Internal-only (the owner does not render it while presenting).
 */
@Component({
  selector: 'wc-grounding',
  imports: [WcDescriptionList, WcSeverityMarker, WcStatusChip, WcButton, WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-grounding', '[class]': '"wc-grounding--" + variant()' },
  template: `
    <div class="wc-gr__head">
      <p class="wc-gr__title" role="heading" [attr.aria-level]="headingLevel()">{{ alert().name }}</p>
      <wc-severity [severity]="alert().severity" [nudgeClass]="alert().nudgeClass" variant="with-class" />
    </div>
    <wc-description-list [pairs]="pairs()" variant="inline" />
    <div class="wc-gr__citation">
      <span class="wc-gr__term">{{ 'wc.grounding.citation' | transloco }}</span>
      <span class="wc-gr__cite">
        @if (alert().citation; as c) {
          @if (c.href) {
            <a [href]="c.href" target="_blank" rel="noopener noreferrer" class="wc-gr__link">{{ c.label }} <wc-icon [icon]="ext" [size]="12" /><span class="wc-visually-hidden"> {{ 'wc.link.newTab' | transloco }}</span></a>
          } @else {
            <span>{{ c.label }}</span>
          }
        } @else {
          <span class="wc-gr__none">{{ noCitationText() ? (noCitationText() | wcLabel) : ('wc.grounding.noCitation' | transloco) }}</span>
        }
        <wc-status-chip [label]="citationStatusKey() | transloco" [tone]="citationTone()" />
      </span>
    </div>
    @if (alert().actionLabel) {
      <div class="wc-gr__action">
        <button wcButton variant="ghost" size="small" (click)="act.emit()">{{ alert().actionLabel }}</button>
      </div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: var(--wc-space-3); }
    :host(.wc-grounding--inline) { padding: 16px 20px; border-radius: var(--wc-radius-control); background: var(--color-slate-25); }
    :host(.wc-grounding--popover) { width: 360px; max-width: 100%; }
    .wc-gr__head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; }
    .wc-gr__title { font: var(--wc-type-body-m-bold); color: var(--color-heading); }
    .wc-gr__citation { display: grid; grid-template-columns: 40% minmax(0, 1fr); gap: var(--wc-space-3); align-items: baseline; }
    .wc-gr__term { font: var(--wc-type-body-s-bold); color: var(--wc-color-text-secondary); }
    .wc-gr__cite { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
    .wc-gr__link { color: var(--color-text-link); font-weight: 700; }
    .wc-gr__none { color: var(--wc-color-text-secondary); }
    .wc-gr__action { display: flex; justify-content: flex-end; }
  `,
})
export class WcGrounding {
  readonly alert = input.required<WcAlertGrounding>();
  readonly variant = input<'popover' | 'inline' | 'panel'>('inline');
  readonly headingLevel = input<2 | 3 | 4>(3);
  /**
   * What to say when there is no citation (text or a text key). Defaults to the alert wording, "No regulatory
   * citation is recorded for this alert."; a nudge passes its own (CB VAL-05, CR-F2-03).
   */
  readonly noCitationText = input<string>('');
  readonly act = output<void>();

  protected readonly ext = LucideExternalLink;
  private readonly i18n = inject(TranslocoService);
  protected readonly citationStatusKey = computed(() => CITATION_STATUS_KEYS[this.alert().citationStatus]);
  protected readonly citationTone = computed(() => {
    switch (this.alert().citationStatus) {
      case 'Confirmed':
        return 'success' as const;
      case 'Needs compliance confirmation':
        return 'warning' as const;
      default:
        return 'neutral' as const;
    }
  });
  protected readonly pairs = computed<WcPair[]>(() => {
    const a = this.alert();
    const t = (key: string) => this.i18n.translate(`wc.grounding.${key}`);
    const out: WcPair[] = [
      { term: t('obligation'), value: a.obligation },
      { term: t('trigger'), value: a.trigger },
      { term: t('threshold'), value: a.threshold },
      { term: t('raised'), value: a.raised },
      { term: t('stage'), value: this.i18n.translate(`wc.alertStage.${a.stage.toLowerCase()}`) },
    ];
    if (a.due) {
      out.push({ term: t('due'), value: a.due });
    }
    out.push({ term: t('resolves'), value: a.resolves });
    if (a.source) {
      out.push({ term: t('source'), value: a.source });
    }
    return out;
  });
}
