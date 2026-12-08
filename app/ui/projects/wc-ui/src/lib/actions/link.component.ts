import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LucideArrowRight, LucideExternalLink } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';

export type WcLinkVariant = 'inline' | 'standalone' | 'on-canvas';

/**
 * B2.4 Link - `<a wcLink routerLink="...">View all 24 overdue reviews</a>`.
 * Aurum 700 on white; `on-canvas` uses Aurum 800 on the Slate 50 page (DV-05). Standalone links are
 * not underlined until hover and may carry a trailing arrow; external links get a trailing icon and
 * "(opens in new tab)" in the accessible name.
 */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- attribute component on a native element (03 B3.1 API: button[wcButton])
  selector: 'a[wcLink], button[wcLink]',
  imports: [WcIcon, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-link wc-hit',
    '[class]': '"wc-link--" + variant()',
    '[attr.target]': 'external() ? "_blank" : null',
    '[attr.rel]': 'external() ? "noopener noreferrer" : null',
  },
  template: `<ng-content />
    @if (external()) {
      <wc-icon [icon]="externalIcon" size="xs" /><span class="wc-visually-hidden"> {{ 'wc.link.newTab' | transloco }}</span>
    } @else if (arrow()) {
      <wc-icon [icon]="arrowIcon" size="xs" />
    }`,
  styles: `
    :host {
      display: inline;
      padding: 0;
      border: 0;
      background: none;
      color: var(--color-text-link);
      font: inherit;
      font-weight: 700;
      text-decoration: underline;
      text-underline-offset: 2px;
      cursor: pointer;
    }
    :host(.wc-link--standalone),
    :host(.wc-link--on-canvas) {
      display: inline-flex;
      align-items: center;
      gap: var(--wc-space-1);
      text-decoration: none;
    }
    :host(.wc-link--on-canvas) { color: var(--wc-color-link-on-canvas); }
    :host(:hover) {
      color: var(--color-aurum-800);
      text-decoration: underline;
    }
    wc-icon { vertical-align: -3px; margin-inline-start: 2px; }
    @media (pointer: coarse) {
      :host(.wc-link--standalone),
      :host(.wc-link--on-canvas) { min-height: var(--wc-target-min); }
    }
  `,
})
export class WcLink {
  readonly variant = input<WcLinkVariant>('inline');
  readonly external = input<boolean>(false);
  readonly arrow = input<boolean>(false);

  protected readonly externalIcon = LucideExternalLink;
  protected readonly arrowIcon = LucideArrowRight;
}
