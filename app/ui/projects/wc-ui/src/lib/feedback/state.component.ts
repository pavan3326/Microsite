import { WcLabelPipe } from '../core/text';
import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { LucideCircleSlash, LucideCircleX, LucideInbox, LucideLock, LucideSearchX, LucideUsers } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { WcIconRef } from '../core/types';

export type WcStateVariant = 'first-use' | 'empty' | 'no-results' | 'filtered-empty' | 'error' | 'permission' | 'locked' | 'not-applicable';

const ICONS: Record<WcStateVariant, WcIconRef> = {
  'first-use': LucideUsers,
  empty: LucideInbox,
  'no-results': LucideSearchX,
  'filtered-empty': LucideSearchX,
  error: LucideCircleX,
  permission: LucideLock,
  locked: LucideLock,
  'not-applicable': LucideCircleSlash,
};

/**
 * B7.4 States: "there is nothing to show here, and here is why" - first use, nothing to do,
 * no results, filtered empty, error (with reference), permission, locked, not applicable. Distinct
 * variants so an error never looks like an empty list (LT-21). Never blank, never "No data".
 * Actions are projected: the primary first, then a tertiary link.
 */
@Component({
  selector: 'wc-state',
  imports: [WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-state',
    '[class]': '"wc-state--" + variant() + " wc-state--" + size()',
    '[attr.role]': 'variant() === "error" ? "alert" : "status"',
  },
  template: `
    <wc-icon class="wc-state__icon" [icon]="icon() ?? defaultIcon()" [size]="size() === 'page' ? 'lg' : 'md'" />
    <p class="wc-state__heading" role="heading" [attr.aria-level]="headingLevel()">{{ heading() | wcLabel }}</p>
    @if (body()) {
      <p class="wc-state__body">{{ body() | wcLabel }}</p>
    }
    <div class="wc-state__actions"><ng-content /></div>
    @if (reference()) {
      <p class="wc-state__ref">{{ 'wc.state.reference' | transloco: { reference: reference() } }}</p>
    }
  `,
  styles: `
    :host {
      display: flex; flex-direction: column; align-items: center; gap: var(--wc-space-2);
      padding: var(--wc-space-6) var(--wc-space-4); text-align: center;
    }
    :host(.wc-state--page) { padding-block: var(--wc-space-10); }
    .wc-state__icon { color: var(--color-slate-600); margin-bottom: var(--wc-space-1); }
    :host(.wc-state--error) .wc-state__icon { color: var(--color-status-error); }
    .wc-state__heading { max-width: 480px; font: var(--wc-type-sh2); color: var(--color-heading); }
    :host(.wc-state--page) .wc-state__heading { font: var(--wc-type-h3); }
    .wc-state__body { max-width: 480px; color: var(--wc-color-text-secondary); }
    .wc-state__actions { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: var(--wc-space-3); margin-top: var(--wc-space-2); }
    .wc-state__actions:empty { display: none; }
    .wc-state__ref { font: var(--wc-type-body-xs); color: var(--color-body-l); font-variant-numeric: var(--wc-numeric); }
  `,
})
export class WcState {
  readonly variant = input.required<WcStateVariant>();
  readonly heading = input.required<string>();
  readonly body = input<string>('');
  readonly icon = input<WcIconRef | null>(null);
  readonly size = input<'page' | 'card'>('card');
  readonly reference = input<string>('');
  readonly headingLevel = input<2 | 3 | 4>(3);

  protected readonly defaultIcon = computed(() => ICONS[this.variant()]);
}
