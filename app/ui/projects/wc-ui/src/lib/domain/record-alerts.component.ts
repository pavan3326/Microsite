import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, input, model, output, inject } from '@angular/core';
import { LucideChevronDown } from '@lucide/angular';
import { WC_SEVERITY_ORDER } from '../core/status';
import { WcNudgeClass, WcSeverity } from '../core/types';
import { WcIcon } from '../core/icon.component';
import { WcSeverityMarker } from '../data/severity.component';
import { WC_MARKET } from '../format/market';

export interface WcAlert {
  id: string;
  severity: WcSeverity;
  nudgeClass?: WcNudgeClass;
  title: string;
  /** "Overdue by 8 days". */
  due?: string;
  /** Verb of the action target: "Book review meeting". */
  actionLabel?: string;
}

/**
 * B9.12 Record alerts banner: the record's alerts, most severe first (Critical -> Low, then Compliance
 * before Commercial). Collapsed to the top alert with "Show all (n)". Tone follows the highest severity.
 * Internal-only: the owner wraps it in *wcInternalOnly (or the record header does).
 */
@Component({
  selector: 'wc-record-alerts',
  imports: [WcSeverityMarker, WcIcon, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-record-alerts', '[class]': '"wc-record-alerts--" + tone()', role: 'region', '[attr.aria-label]': 'label()', '[class.is-compact]': 'compact() && !expanded()' },
  template: `
    <p class="wc-ra__head">
      <strong>{{ (sorted().length === 1 ? 'wc.recordAlerts.count.one' : 'wc.recordAlerts.count.other') | transloco: { count: sorted().length } }}</strong> <span class="wc-ra__for">{{ 'wc.recordAlerts.for' | transloco: { subject: subjectText() } }}</span>
      @if (sorted().length > 1) {
        <button type="button" class="wc-ra__toggle wc-hit" [attr.aria-expanded]="expanded()" (click)="expanded.set(!expanded())">
          {{ expanded() ? ('wc.recordAlerts.showFewer' | transloco) : ('wc.recordAlerts.showAll' | transloco: { count: sorted().length }) }}
          <wc-icon [icon]="chevron" size="xs" [class.is-open]="expanded()" />
        </button>
      }
    </p>
    <ul class="wc-ra__list">
      @for (a of shown(); track a.id) {
        <li class="wc-ra__row">
          <wc-severity [severity]="a.severity" [nudgeClass]="a.nudgeClass ?? null" [variant]="a.nudgeClass ? 'with-class' : 'label'" />
          <span class="wc-ra__title">{{ a.title }}</span>
          @if (a.due) {
            <span class="wc-ra__due">{{ a.due }}</span>
          }
          <span class="wc-ra__actions">
            <button type="button" class="wc-ra__link wc-hit" (click)="why.emit(a)">{{ 'wc.recordAlerts.why' | transloco }}</button>
            @if (a.actionLabel) {
              <button type="button" class="wc-ra__link wc-hit" (click)="act.emit(a)">{{ a.actionLabel }}</button>
            }
          </span>
        </li>
      }
    </ul>
  `,
  styles: `
    :host {
      --_tint: var(--wc-color-status-info-tint); --_c: var(--color-status-info);
      display: block; padding: 10px 16px; border-inline-start: 4px solid var(--_c); border-radius: var(--wc-radius-control); background: var(--_tint);
    }
    :host(.wc-record-alerts--error) { --_tint: var(--wc-color-status-error-tint); --_c: var(--color-status-error); }
    :host(.wc-record-alerts--warning) { --_tint: var(--wc-color-status-warning-tint); --_c: var(--color-status-warning); }
    .wc-ra__head { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px; font: var(--wc-type-body-s); color: var(--color-slate-950); }
    .wc-ra__toggle { display: inline-flex; align-items: center; gap: 2px; margin-inline-start: auto; padding: 0; border: 0; background: none; color: var(--color-text-link); font: var(--wc-type-body-s-bold); cursor: pointer; }
    .wc-ra__toggle .is-open { transform: rotate(180deg); }
    .wc-ra__list { margin: 4px 0 0; padding: 0; list-style: none; }
    .wc-ra__row { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px; min-height: 36px; }
    .wc-ra__row + .wc-ra__row { border-top: 1px solid color-mix(in srgb, var(--_c) 18%, transparent); }
    .wc-ra__title { font: var(--wc-type-body-m-bold); color: var(--color-slate-950); }
    .wc-ra__due { font: var(--wc-type-body-s); color: var(--color-slate-800); }
    .wc-ra__actions { display: inline-flex; gap: 16px; margin-inline-start: auto; }
    .wc-ra__link { padding: 0; border: 0; background: none; color: var(--color-aurum-800); font: var(--wc-type-body-s-bold); cursor: pointer; white-space: nowrap; }
    /* Compact (short viewports): the count, the top alert and the toggle share one line. */
    :host(.is-compact) { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px; padding: 4px 16px; }
    :host(.is-compact) .wc-ra__head { display: contents; }
    :host(.is-compact) .wc-ra__for { display: none; }
    :host(.is-compact) .wc-ra__toggle { order: 3; margin-inline-start: 0; }
    :host(.is-compact) .wc-ra__list { flex: 1 1 360px; margin: 0; }
    .wc-ra__link:hover { text-decoration: underline; text-underline-offset: 2px; }
  `,
})
export class WcRecordAlerts {
  readonly alerts = input.required<WcAlert[]>();
  /** Whose alerts these are; defaults to "this <record noun>" in the market's noun (D-003: household, client, account). */
  readonly subject = input<string>('');
  readonly expanded = model<boolean>(false);
  /** One line when collapsed: the record header sets this on short or narrow viewports. */
  readonly compact = input<boolean>(false);
  readonly act = output<WcAlert>();
  readonly why = output<WcAlert>();

  protected readonly chevron = LucideChevronDown;
  protected readonly sorted = computed(() =>
    [...this.alerts()].sort(
      (a, b) =>
        WC_SEVERITY_ORDER[a.severity] - WC_SEVERITY_ORDER[b.severity] ||
        (a.nudgeClass === 'compliance' ? 0 : 1) - (b.nudgeClass === 'compliance' ? 0 : 1),
    ),
  );
  protected readonly shown = computed(() => (this.expanded() ? this.sorted() : this.sorted().slice(0, 1)));
  protected readonly tone = computed(() => {
    const top = this.sorted()[0]?.severity;
    return top === 'critical' ? 'error' : top === 'high' ? 'warning' : 'info';
  });
  private readonly i18n = inject(TranslocoService);
  private readonly recordNoun = inject(WC_MARKET).recordNoun;
  protected readonly subjectText = computed(
    () => this.subject() || this.i18n.translate('wc.recordAlerts.defaultSubject', { noun: this.i18n.translate(`wc.recordNoun.${this.recordNoun}.one`) }),
  );
  protected readonly label = computed(() => this.i18n.translate('wc.recordAlerts.label', { subject: this.subjectText() }));
}
