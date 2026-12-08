import { WcLabelPipe, isWcTextKey } from '../core/text';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { A11yModule } from '@angular/cdk/a11y';
import { RouterLink } from '@angular/router';
import { LucideChevronDown, LucideChevronRight, LucidePanelLeftClose, LucidePanelLeftOpen } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { activeArea, activeSection, wcBadgeText } from './nav-utils';
import { WcNavItem, WcRailMode } from './shell.models';

/**
 * The Symphony dark rail (03 B1.3, 01 D2) — Forest 900, 300 px, 40 px right radii. Expanded: labels,
 * the current area's sections inline (as option D), each area's count beside its label (PMS N1).
 * Collapsed (72 px): icons with the area's count on the icon; each area opens a Forest 800 flyout with
 * its sections. Site navigation, so a list of links; flyouts are disclosures
 * (Enter/Space/→ open; Esc/← close and return focus).
 */
@Component({
  selector: 'wc-side-nav',
  imports: [RouterLink, CdkConnectedOverlay, CdkOverlayOrigin, A11yModule, WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-shell-rail wc-surface-inverse',
    '[class.wc-shell-rail--collapsed]': "mode() === 'collapsed'",
  },
  template: `
    @if (mode() === 'expanded') {
      <div class="wc-shell-rail__ctx">{{ contextLabel() }}</div>
    }
    <nav [attr.aria-label]="'wc.nav.main' | transloco">
      <ul class="wc-shell-rail__list">
        @for (item of items(); track item.id) {
          @let isActive = area()?.id === item.id; <!-- i18n-ok: template variable, not text -->
          <li>
            @if (mode() === 'expanded') {
              <a
                class="wc-shell-ritem"
                [class.wc-shell-ritem--active]="isActive"
                [routerLink]="item.route"
                [attr.aria-current]="isActive ? (section() ? 'true' : 'page') : null"
                [attr.data-testid]="'PP-GLB-01__rail-' + item.id"
              >
                @if (item.icon) {
                  <wc-icon [icon]="item.icon" size="sm" />
                }
                <span class="wc-shell-ritem__label">{{ item.label | wcLabel }}</span>
                @if (item.badge) {
                  <span class="wc-shell-ritem__n" [attr.aria-label]="'wc.nav.badge' | transloco: { count: item.badge }" [attr.data-testid]="'PP-GLB-01__badge-' + item.id">{{ badgeText(item.badge) }}</span>
                }
                @if (item.children?.length) {
                  <wc-icon class="wc-shell-ritem__chev" [icon]="isActive ? icons.down : icons.right" size="xs" />
                }
              </a>
              @if (isActive && item.children?.length) {
                <ul class="wc-shell-rsub" [attr.aria-label]="'wc.nav.sections' | transloco: { area: (item.label | wcLabel) }">
                  @for (child of item.children; track child.id) {
                    <li>
                      <a
                        class="wc-shell-rsub__link"
                        [class.wc-shell-rsub__link--on]="section()?.id === child.id"
                        [routerLink]="child.route"
                        [attr.aria-current]="section()?.id === child.id ? 'page' : null"
                        [attr.data-testid]="'PP-GLB-01__rail-' + child.id"
                      >
                        <span>{{ child.label | wcLabel }}</span>
                        @if (child.badge) {
                          <span class="wc-shell-rsub__n" [attr.aria-label]="'wc.nav.badge' | transloco: { count: child.badge }">{{ badgeText(child.badge) }}</span>
                        }
                      </a>
                    </li>
                  }
                </ul>
              }
            } @else if (!item.children?.length) {
              <!-- An area with no views (Today) is one click: a link, not a flyout. -->
              <a
                class="wc-shell-ritem wc-shell-ritem--icon"
                [class.wc-shell-ritem--active]="isActive"
                [routerLink]="item.route"
                [attr.aria-label]="railLabel(item)"
                [attr.aria-current]="isActive ? 'page' : null"
                [attr.title]="item.label | wcLabel"
                [attr.data-testid]="'PP-GLB-01__rail-' + item.id"
              >
                @if (item.icon) {
                  <wc-icon [icon]="item.icon" size="sm" />
                }
                @if (item.badge) {
                  <span class="wc-shell-ritem__badge" aria-hidden="true">{{ badgeText(item.badge) }}</span>
                }
              </a>
            } @else {
              <button
                type="button"
                class="wc-shell-ritem wc-shell-ritem--icon"
                [class.wc-shell-ritem--active]="isActive"
                cdkOverlayOrigin
                #origin="cdkOverlayOrigin"
                [attr.aria-expanded]="flyout() === item.id"
                [attr.aria-controls]="'wc-flyout-' + item.id"
                [attr.aria-label]="railLabel(item)"
                [attr.aria-current]="isActive ? 'true' : null"
                [attr.title]="item.label | wcLabel"
                (click)="toggleFlyout(item.id)"
                (keydown.arrowright)="flyout.set(item.id)"
                [attr.data-testid]="'PP-GLB-01__rail-' + item.id"
              >
                @if (item.icon) {
                  <wc-icon [icon]="item.icon" size="sm" />
                }
                @if (item.badge) {
                  <!-- Collapsed rail (N1): the area's count stays visible on its icon. -->
                  <span class="wc-shell-ritem__badge" aria-hidden="true" [attr.data-testid]="'PP-GLB-01__badge-' + item.id">{{ badgeText(item.badge) }}</span>
                } @else if (hasBadge(item)) {
                  <span class="wc-shell-ritem__dot" aria-hidden="true"></span>
                }
              </button>
              <ng-template
                cdkConnectedOverlay
                [cdkConnectedOverlayOrigin]="origin"
                [cdkConnectedOverlayOpen]="flyout() === item.id"
                [cdkConnectedOverlayPositions]="flyoutPositions"
                (overlayOutsideClick)="flyout.set(null)"
                (detach)="flyout.set(null)"
                (overlayKeydown)="onFlyoutKey($event, origin)"
              >
                <div class="wc-shell-flyout wc-surface-inverse" [id]="'wc-flyout-' + item.id" role="region" [attr.aria-label]="item.label | wcLabel" cdkTrapFocus [cdkTrapFocusAutoCapture]="true">
                  <a class="wc-shell-flyout__title" [routerLink]="item.route" (click)="flyout.set(null)">
                    <span>{{ item.label | wcLabel }}</span>
                    @if (item.badge) {
                      <span class="wc-shell-rsub__n" [attr.aria-label]="'wc.nav.badge' | transloco: { count: item.badge }">{{ badgeText(item.badge) }}</span>
                    }
                  </a>
                  <ul>
                    @for (child of item.children; track child.id) {
                      <li>
                        <a
                          class="wc-shell-rsub__link"
                          [class.wc-shell-rsub__link--on]="section()?.id === child.id"
                          [routerLink]="child.route"
                          (click)="flyout.set(null)"
                          [attr.aria-current]="section()?.id === child.id ? 'page' : null"
                          [attr.data-testid]="'PP-GLB-01__flyout-' + child.id"
                        >
                          <span>{{ child.label | wcLabel }}</span>
                          @if (child.badge) {
                            <span class="wc-shell-rsub__n" [attr.aria-label]="'wc.nav.badge' | transloco: { count: child.badge }">{{ badgeText(child.badge) }}</span>
                          }
                        </a>
                      </li>
                    }
                  </ul>
                </div>
              </ng-template>
            }
          </li>
        }
      </ul>
    </nav>
    <div class="wc-shell-rail__foot">
      <button
        type="button"
        class="wc-shell-ritem wc-shell-ritem--foot"
        [class.wc-shell-ritem--icon]="mode() === 'collapsed'"
        (click)="collapsedChange.emit(mode() === 'expanded')"
        [attr.aria-expanded]="mode() === 'expanded'"
        [attr.aria-label]="(mode() === 'expanded' ? 'wc.header.collapseMenu' : 'wc.header.expandMenu') | transloco"
        data-testid="PP-GLB-01__rail-collapse"
      >
        <wc-icon [icon]="mode() === 'expanded' ? icons.close : icons.open" size="sm" />
        @if (mode() === 'expanded') {
          <span class="wc-shell-ritem__label">{{ 'wc.header.collapseMenu' | transloco }}</span>
        }
      </button>
    </div>
  `,
})
export class WcSideNav {
  readonly items = input.required<readonly WcNavItem[]>();
  readonly mode = input<WcRailMode>('expanded');
  readonly currentUrl = input('');
  /** "Manufacturer · Mumbai" */
  readonly contextLabel = input('');
  /** Emits true to collapse, false to expand. */
  readonly collapsedChange = output<boolean>();

  protected readonly flyout = signal<string | null>(null);
  /** Count badge text: above 99 reads "99+" (PMS-DSK-00); the aria-label keeps the real count. */
  protected readonly badgeText = wcBadgeText;
  protected readonly area = computed(() => activeArea(this.items(), this.currentUrl()));
  protected readonly section = computed(() => activeSection(this.area(), this.currentUrl()));

  protected readonly flyoutPositions: ConnectedPosition[] = [
    { originX: 'end', originY: 'top', overlayX: 'start', overlayY: 'top', offsetX: 12 },
    { originX: 'end', originY: 'bottom', overlayX: 'start', overlayY: 'bottom', offsetX: 12 },
  ];

  protected readonly icons = {
    down: LucideChevronDown,
    right: LucideChevronRight,
    close: LucidePanelLeftClose,
    open: LucidePanelLeftOpen,
  };

  private readonly i18n = inject(TranslocoService);

  /** The collapsed item's accessible name: "Rebalance & cash, 15 open" when it has a count. */
  protected railLabel(item: WcNavItem): string {
    const label = isWcTextKey(item.label) ? this.i18n.translate(item.label) : item.label;
    return item.badge ? this.i18n.translate('wc.nav.itemWithBadge', { label, count: item.badge }) : label;
  }

  protected hasBadge(item: WcNavItem): boolean {
    return (item.children ?? []).some((c) => !!c.badge);
  }

  protected toggleFlyout(id: string): void {
    this.flyout.update((current) => (current === id ? null : id));
  }

  protected onFlyoutKey(event: KeyboardEvent, origin: CdkOverlayOrigin): void {
    if (event.key === 'Escape' || event.key === 'ArrowLeft') {
      event.preventDefault();
      this.flyout.set(null);
      (origin.elementRef.nativeElement as HTMLElement).focus();
    }
  }
}
