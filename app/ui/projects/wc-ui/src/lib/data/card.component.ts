import { WcLabelPipe } from '../core/text';
import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { LucideChevronDown } from '@lucide/angular';
import { wcUniqueId } from '../core/id';
import { WcIcon } from '../core/icon.component';
import { WcIconRef } from '../core/types';
import { WcSkeleton } from '../feedback/skeleton.component';

/**
 * B5.1 Card: a grouped region with a heading. White on the Slate 50 page, radius 12, flat
 * (elevation 0), padding 20 (12 compact, 16 on phones). Header slots: `[wcCardActions]` for header
 * actions and `[wcCardMeta]` for an as-at stamp; `[wcCardFooter]` for a footer link or action bar.
 */
@Component({
  selector: 'wc-card',
  imports: [WcIcon, WcSkeleton, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-card',
    '[class]': '"wc-card--" + variant()',
    '[class.wc-card--collapsed]': 'collapsible() && collapsed()',
    '[attr.aria-busy]': 'loading() ? "true" : null',
  },
  template: `
    @if (title()) {
      <header class="wc-card__header">
        @if (collapsible()) {
          <button type="button" class="wc-card__toggle" [attr.aria-expanded]="!collapsed()" [attr.aria-controls]="bodyId" (click)="collapsed.set(!collapsed())">
            <span class="wc-card__heading" role="heading" [attr.aria-level]="headingLevel()">
              @if (icon()) {<wc-icon [icon]="icon()!" size="sm" class="wc-card__icon" />}
              {{ title() | wcLabel }}
            </span>
            <wc-icon [icon]="chevron" size="xs" class="wc-card__chevron" />
          </button>
        } @else {
          <span class="wc-card__heading" role="heading" [attr.aria-level]="headingLevel()">
            @if (icon()) {<wc-icon [icon]="icon()!" size="sm" class="wc-card__icon" />}
            {{ title() | wcLabel }}
          </span>
        }
        @if (subtitle()) {
          <span class="wc-card__subtitle">{{ subtitle() | wcLabel }}</span>
        }
        <span class="wc-card__meta"><ng-content select="[wcCardMeta]" /></span>
        <span class="wc-card__actions"><ng-content select="[wcCardActions]" /></span>
      </header>
    }
    <div class="wc-card__body" [id]="bodyId" [hidden]="collapsible() && collapsed()">
      @if (loading()) {
        <wc-skeleton preset="card" />
      } @else {
        <ng-content />
      }
    </div>
    <ng-content select="[wcCardFooter]" />
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-width: 0;
      padding: var(--wc-card-padding);
      border-radius: var(--wc-radius-card);
      background: var(--color-container);
      box-shadow: var(--wc-elevation-0);
    }
    :host(.wc-card--flush) { padding: 0; }
    :host(.wc-card--flush) .wc-card__header { padding: var(--wc-card-padding) var(--wc-card-padding) 0; }
    :host(.wc-card--subtle) { background: var(--color-slate-25); }
    .wc-card__header {
      display: flex; align-items: center; flex-wrap: wrap; gap: 4px var(--wc-space-3);
      min-height: 38px; margin-bottom: var(--wc-space-4);
    }
    :host(.wc-card--collapsed) .wc-card__header { margin-bottom: 0; }
    .wc-card__heading { display: inline-flex; align-items: center; gap: var(--wc-space-2); font: var(--wc-type-sh2); color: var(--color-subheading); }
    .wc-card__icon { color: var(--color-icon-default); }
    .wc-card__subtitle { font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    .wc-card__meta:empty, .wc-card__actions:empty { display: none; }
    .wc-card__actions { display: inline-flex; align-items: center; gap: var(--wc-space-2); margin-inline-start: auto; }
    .wc-card__toggle {
      display: inline-flex; align-items: center; gap: var(--wc-space-2); padding: 0; border: 0; background: none;
      color: inherit; cursor: pointer; text-align: start; border-radius: var(--wc-radius-inner);
    }
    .wc-card__chevron { color: var(--color-icon-default); transition: transform var(--wc-motion-control) ease; }
    :host(.wc-card--collapsed) .wc-card__chevron { transform: rotate(-90deg); }
    .wc-card__body { min-width: 0; }
  `,
})
export class WcCard {
  readonly title = input<string>('');
  readonly subtitle = input<string>('');
  readonly icon = input<WcIconRef | null>(null);
  readonly headingLevel = input<2 | 3 | 4>(2);
  readonly variant = input<'default' | 'flush' | 'subtle'>('default');
  readonly collapsible = input<boolean>(false);
  readonly collapsed = model<boolean>(false);
  readonly loading = input<boolean>(false);

  protected readonly bodyId = wcUniqueId('wc-card-body');
  protected readonly chevron = LucideChevronDown;
}
