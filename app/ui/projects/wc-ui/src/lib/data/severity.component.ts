import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';
import { LucideBriefcase, LucideCircleAlert, LucideCircleDot, LucideOctagonAlert, LucideShieldCheck, LucideTriangleAlert } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { WcIconRef, WcNudgeClass, WcSeverity } from '../core/types';

const ICONS: Record<WcSeverity, WcIconRef> = {
  critical: LucideOctagonAlert,
  high: LucideTriangleAlert,
  medium: LucideCircleAlert,
  low: LucideCircleDot,
};



/**
 * B9.10 Severity marker: Critical (Error 600, octagon-alert) - High (Warning 700, triangle-alert) -
 * Medium (Info 700, circle-alert) - Low (Slate 600, circle-dot). Class tag (Compliance / Commercial)
 * is neutral: class is a category and never takes a status colour.
 */
@Component({
  selector: 'wc-severity',
  imports: [WcIcon, MatTooltip, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-severity', '[class]': '"wc-severity--" + severity()' },
  template: `
    @switch (variant()) {
      @case ('dot') {
        <span class="wc-severity__dot" role="img" [attr.aria-label]="'wc.severity.aria' | transloco: { severity: (name() | transloco) }" [matTooltip]="name() | transloco"></span>
      }
      @case ('icon') {
        <wc-icon [icon]="icon()" size="xs" [label]="'wc.severity.aria' | transloco: { severity: (name() | transloco) }" [matTooltip]="name() | transloco" />
      }
      @default {
        <span class="wc-severity__label"><wc-icon [icon]="icon()" size="xs" />{{ name() | transloco }}</span>
        @if (variant() === 'with-class' && nudgeClass()) {
          <span class="wc-severity__class">
            <wc-icon [icon]="nudgeClass() === 'compliance' ? complianceIcon : commercialIcon" [size]="14" />
            {{ 'wc.severity.class.' + nudgeClass() | transloco }}
          </span>
        }
      }
    }
  `,
  styles: `
    :host { --_c: var(--wc-color-severity-low); display: inline-flex; align-items: center; gap: var(--wc-space-2); color: var(--_c); }
    :host(.wc-severity--critical) { --_c: var(--wc-color-severity-critical); }
    :host(.wc-severity--high) { --_c: var(--wc-color-severity-high); }
    :host(.wc-severity--medium) { --_c: var(--wc-color-severity-medium); }
    .wc-severity__dot { display: inline-block; width: 8px; height: 8px; border-radius: var(--wc-radius-pill); background: var(--_c); }
    .wc-severity__label { display: inline-flex; align-items: center; gap: 4px; font: var(--wc-type-body-s-bold); white-space: nowrap; }
    .wc-severity__class {
      display: inline-flex; align-items: center; gap: 4px; height: 22px; padding: 0 8px; border-radius: var(--wc-radius-pill);
      background: var(--color-slate-100); color: var(--color-slate-800); font: var(--wc-type-body-s-bold); white-space: nowrap;
    }
  `,
})
export class WcSeverityMarker {
  readonly severity = input.required<WcSeverity>();
  readonly nudgeClass = input<WcNudgeClass | null>(null);
  readonly variant = input<'dot' | 'icon' | 'label' | 'with-class'>('label');

  protected readonly icon = computed(() => ICONS[this.severity()]);
  /** The severity's text key. */
  protected readonly name = computed(() => `wc.severity.${this.severity()}`);
  protected readonly complianceIcon = LucideShieldCheck;
  protected readonly commercialIcon = LucideBriefcase;
}
