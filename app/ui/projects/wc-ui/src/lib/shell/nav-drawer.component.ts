import { WcLabelPipe } from '../core/text';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal, inject } from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';
import { RouterLink } from '@angular/router';
import { LucideChevronDown, LucideChevronRight, LucideX } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { activeArea, activeSection, wcBadgeText } from './nav-utils';
import { WcNavItem } from './shell.models';

/**
 * The Symphony white slide-in drawer (03 B1.3 `drawer`, 01 D2/D11): the navigation below 1024 px
 * behind the hamburger (SM), and the "More" sheet from the phone bottom bar (XS). Modal: backdrop,
 * focus trapped, Esc closes and returns focus. Areas are an accordion of their sections.
 */
@Component({
  selector: 'wc-nav-drawer',
  imports: [RouterLink, A11yModule, WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.wc-shell-drawer-host--open]': 'open()' },
  template: `
    @if (open()) {
      <div class="wc-shell-backdrop" (click)="closed.emit()" aria-hidden="true"></div>
      <aside
        class="wc-shell-drawer"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="titleText()"
        cdkTrapFocus
        [cdkTrapFocusAutoCapture]="true"
        (keydown.escape)="closed.emit()"
        data-testid="PP-GLB-01__drawer"
      >
        <div class="wc-shell-drawer__head">
          <span class="wc-shell-drawer__title">{{ titleText() }}</span>
          <button type="button" class="wc-shell-iconbtn" (click)="closed.emit()" [attr.aria-label]="'wc.header.closeMenu' | transloco" data-testid="PP-GLB-01__drawer-close">
            <wc-icon [icon]="icons.close" size="sm" />
          </button>
        </div>
        @if (contextLabel()) {
          <div class="wc-shell-drawer__ctx">{{ contextLabel() | wcLabel }}</div>
        }
        <nav [attr.aria-label]="titleText()">
          <ul class="wc-shell-drawer__list">
            @for (item of items(); track item.id) {
              @let isActive = area()?.id === item.id; <!-- i18n-ok: template variable, not text -->
              @let isOpen = expanded() === item.id; <!-- i18n-ok: template variable, not text -->
              <li>
                @if (item.children?.length) {
                  <button
                    type="button"
                    class="wc-shell-dritem"
                    [class.wc-shell-dritem--active]="isActive"
                    [attr.aria-expanded]="isOpen"
                    (click)="toggle(item.id)"
                    [attr.data-testid]="'PP-GLB-01__drawer-' + item.id"
                  >
                    @if (item.icon) {
                      <wc-icon [icon]="item.icon" size="sm" />
                    }
                    <span class="wc-shell-dritem__label">{{ item.label | wcLabel }}</span>
                    @if (item.badge) {
                      <span class="wc-shell-drsub__n" [attr.aria-label]="'wc.nav.badge' | transloco: { count: item.badge }">{{ badgeText(item.badge) }}</span>
                    }
                    <wc-icon [icon]="isOpen ? icons.down : icons.right" size="xs" />
                  </button>
                  @if (isOpen) {
                    <ul class="wc-shell-drawer__sub">
                      @for (child of item.children; track child.id) {
                        <li>
                          <a
                            class="wc-shell-drsub"
                            [class.wc-shell-drsub--on]="section()?.id === child.id"
                            [routerLink]="child.route"
                            (click)="closed.emit()"
                            [attr.aria-current]="section()?.id === child.id ? 'page' : null"
                            [attr.data-testid]="'PP-GLB-01__drawer-' + child.id"
                          >
                            <span>{{ child.label | wcLabel }}</span>
                            @if (child.badge) {
                              <span class="wc-shell-drsub__n" [attr.aria-label]="'wc.nav.badge' | transloco: { count: child.badge }">{{ badgeText(child.badge) }}</span>
                            }
                          </a>
                        </li>
                      }
                    </ul>
                  }
                } @else {
                  <a class="wc-shell-dritem" [class.wc-shell-dritem--active]="isActive" [routerLink]="item.route" (click)="closed.emit()">
                    @if (item.icon) {
                      <wc-icon [icon]="item.icon" size="sm" />
                    }
                    <span class="wc-shell-dritem__label">{{ item.label | wcLabel }}</span>
                    @if (item.badge) {
                      <span class="wc-shell-drsub__n" [attr.aria-label]="'wc.nav.badge' | transloco: { count: item.badge }">{{ badgeText(item.badge) }}</span>
                    }
                  </a>
                }
              </li>
            }
          </ul>
        </nav>
      </aside>
    }
  `,
})
export class WcNavDrawer {
  readonly items = input.required<readonly WcNavItem[]>();
  readonly open = input(false);
  readonly currentUrl = input('');
  /** Drawer title; defaults to the library's "Menu". */
  readonly title = input('');
  private readonly i18n = inject(TranslocoService);
  protected readonly titleText = computed(() => this.title() || this.i18n.translate('wc.navDrawer.title'));
  readonly contextLabel = input('');
  readonly closed = output<void>();
  /** Count badge text: above 99 reads "99+" (PMS-DSK-00); the aria-label keeps the real count. */
  protected readonly badgeText = wcBadgeText;

  protected readonly area = computed(() => activeArea(this.items(), this.currentUrl()));
  protected readonly section = computed(() => activeSection(this.area(), this.currentUrl()));
  protected readonly expanded = signal<string | null>(null);
  protected readonly icons = { down: LucideChevronDown, right: LucideChevronRight, close: LucideX };

  constructor() {
    // Opening the drawer expands the current area (or the first one, for "More").
    effect(() => {
      if (this.open()) this.expanded.set(this.area()?.id ?? this.items()[0]?.id ?? null);
    });
  }

  protected toggle(id: string): void {
    this.expanded.update((current) => (current === id ? null : id));
  }
}
