import { WcLabelPipe } from '../core/text';
import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideEllipsis } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { activeArea, wcBadgeText } from './nav-utils';
import { WcNavItem } from './shell.models';

/**
 * Phone bottom navigation (01 D11 XS): the four most-used areas plus More, which opens the white
 * drawer with the rest. Each item carries its area's count (PMS N10); More carries none. Fixed to the bottom and clear of the home indicator (safe-area inset).
 */
@Component({
  selector: 'wc-bottom-nav',
  imports: [RouterLink, WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-shell-bottom' },
  template: `
    <nav [attr.aria-label]="'wc.nav.main' | transloco">
      <ul class="wc-shell-bottom__list">
        @for (item of primary(); track item.id) {
          <li>
            <a
              class="wc-shell-bottom__item"
              [class.wc-shell-bottom__item--on]="active()?.id === item.id"
              [routerLink]="item.route"
              [attr.aria-current]="active()?.id === item.id ? 'page' : null"
              [attr.data-testid]="'PP-GLB-01__bottom-' + item.id"
            >
              <span class="wc-shell-bottom__icon">
                @if (item.icon) {
                  <wc-icon [icon]="item.icon" size="sm" />
                }
                @if (item.badge) {
                  <span class="wc-shell-bottom__badge" aria-hidden="true" [attr.data-testid]="'PP-GLB-01__bottom-badge-' + item.id">{{ badgeText(item.badge) }}</span>
                }
              </span>
              <span>{{ item.label | wcLabel }}</span>
              @if (item.badge) {
                <span class="wc-visually-hidden">{{ 'wc.nav.badge' | transloco: { count: item.badge } }}</span>
              }
            </a>
          </li>
        }
        <!-- i18n-ok: comment. More only when there is something to show in it (eMACH PMS, 6 Oct 2026). -->
        @if (overflow().length) {
          <li>
            <button
              type="button"
              class="wc-shell-bottom__item"
              [class.wc-shell-bottom__item--on]="moreActive() || moreOpen()"
              [attr.aria-expanded]="moreOpen()"
              (click)="more.emit()"
              data-testid="PP-GLB-01__bottom-more"
            >
              <wc-icon [icon]="ellipsis" size="sm" />
              <span>{{ 'common.more' | transloco }}</span>
            </button>
          </li>
        }
      </ul>
    </nav>
  `,
})
export class WcBottomNav {
  /** The four areas on the bar, in order. */
  readonly primary = input.required<readonly WcNavItem[]>();
  /** The areas behind More (for the active state). */
  readonly overflow = input<readonly WcNavItem[]>([]);
  readonly currentUrl = input('');
  readonly moreOpen = input(false);
  readonly more = output<void>();

  protected readonly ellipsis = LucideEllipsis;
  protected readonly badgeText = wcBadgeText;
  protected readonly active = computed(() => activeArea(this.primary(), this.currentUrl()));
  protected readonly moreActive = computed(() => !this.active() && !!activeArea(this.overflow(), this.currentUrl()));
}
