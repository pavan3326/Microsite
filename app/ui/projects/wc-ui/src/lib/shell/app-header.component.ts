import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, input, output, viewChild, inject } from '@angular/core';
import { LucideBell, LucideCircleQuestionMark, LucideMenu, LucideSearch, LucideSparkles } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { WcBand } from '../core/breakpoints';
import { WcQuickCreate } from './quick-create.component';
import { WcUserMenu } from './user-menu.component';
import { WcQuickCreateItem, WcQuickCreateKind, WcShellUser } from './shell.models';

/**
 * The Symphony header (03 B1.2) exactly as option D renders it: Forest gradient, "eMACH.ai" in
 * Aurum + "WealthConnect", search with the ⌘K hint, ＋ Create, bell with count, ✦ assistant, ? help,
 * user block. Responsive (01 D11): XS compact (logo · search icon · bell · avatar); SM search becomes
 * an icon; MD/LG full.
 */
@Component({
  selector: 'wc-app-header',
  imports: [WcIcon, WcQuickCreate, WcUserMenu, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-shell-header wc-surface-inverse', role: 'banner', '[attr.data-band]': 'band()' },
  template: `
    @if (showMenu() && band() !== 'xs') {
      <button
        type="button"
        class="wc-shell-header__ham"
        (click)="menuToggle.emit()"
        [attr.aria-label]="menuLabel()"
        [attr.aria-expanded]="menuExpanded()"
        data-testid="PP-GLB-01__hamburger"
      >
        <wc-icon [icon]="icons.menu" [size]="22" [strokeWidth]="2.25" />
      </button>
    }
    @if (showMenu()) {
      <a class="wc-shell-brand" [attr.href]="homeHref()" (click)="$event.preventDefault(); home.emit()" data-testid="PP-GLB-01__home">
        <span class="wc-shell-brand__emach">Intellect Engage360</span><span class="wc-shell-brand__prod">· {{ productName() }}</span>
      </a>
    } @else {
      <span class="wc-shell-brand" data-testid="PP-GLB-01__brand">
        <span class="wc-shell-brand__emach">Intellect Engage360</span><span class="wc-shell-brand__prod">· {{ productName() }}</span>
      </span>
    }

    @if (showSearch() && (band() === 'md' || band() === 'lg')) {
      <button
        type="button"
        class="wc-shell-search"
        (click)="searchOpen.emit()"
        [attr.aria-label]="'wc.header.search' | transloco"
        aria-keyshortcuts="Control+K Meta+K"
        data-testid="PP-GLB-02__trigger"
      >
        <wc-icon [icon]="icons.search" size="sm" />
        <span class="wc-shell-search__ph">{{ 'wc.header.searchPlaceholder' | transloco }}</span>
        <kbd>{{ searchHint() }}</kbd>
      </button>
    }
    <!-- An application's always-visible status next to the brand (e.g. the data source in use). -->
    <ng-content select="[wcHeaderStatus]" />
    <span class="wc-shell-header__spacer"></span>

    @if (showSearch() && (band() === 'xs' || band() === 'sm')) {
      <button type="button" class="wc-shell-hbtn" (click)="searchOpen.emit()" [attr.aria-label]="'wc.header.search' | transloco" data-testid="PP-GLB-02__trigger">
        <wc-icon [icon]="icons.search" size="sm" />
      </button>
    }
    @if (band() !== 'xs' && quickCreateItems().length) {
      <wc-quick-create [items]="quickCreateItems()" (create)="quickCreate.emit($event)" />
    }
    @if (showNotifications()) {
      <button
        type="button"
        class="wc-shell-hbtn"
        [class.wc-shell-hbtn--on]="notificationsOpen()"
        (click)="notificationsToggle.emit()"
        [attr.aria-label]="bellLabel()"
        [attr.aria-pressed]="notificationsOpen()"
        aria-keyshortcuts="Alt+N"
        data-testid="PP-GLB-04__trigger"
      >
        <wc-icon [icon]="icons.bell" size="sm" />
        @if (unreadCount() > 0) {
          <span class="wc-shell-badge" aria-hidden="true">{{ unreadCount() > 99 ? '99+' : unreadCount() }}</span>
        }
      </button>
    }
    @if (band() !== 'xs' && showAssistant()) {
      <button
        type="button"
        class="wc-shell-hbtn"
        [class.wc-shell-hbtn--on]="assistantOpen()"
        (click)="assistantToggle.emit()"
        [attr.aria-label]="'wc.header.assistant' | transloco"
        [attr.aria-pressed]="assistantOpen()"
        aria-keyshortcuts="Alt+A"
        data-testid="PP-GLB-05__trigger"
      >
        <wc-icon [icon]="icons.sparkles" size="sm" />
      </button>
    }
    @if (band() === 'md' || band() === 'lg') {
      <button
        type="button"
        class="wc-shell-hbtn"
        [class.wc-shell-hbtn--on]="helpOpen()"
        (click)="helpToggle.emit()"
        [attr.aria-label]="'wc.header.help' | transloco"
        [attr.aria-pressed]="helpOpen()"
        data-testid="PP-GLB-06__trigger"
      >
        <wc-icon [icon]="icons.help" size="sm" />
      </button>
    }
    <wc-user-menu
      class="wc-shell-header__user"
      [user]="user()"
      [roles]="roles()"
      [activeRole]="activeRole()"
      [density]="density()"
      [singleKeyShortcuts]="singleKeyShortcuts()"
      [showDevTools]="showDevTools()"
      [compact]="band() === 'xs' || band() === 'sm'"
      [quickCreate]="band() === 'xs' ? quickCreateItems() : []"
      [showAssistant]="band() === 'xs' && showAssistant()"
      [showHelp]="band() === 'xs' || band() === 'sm'"
      [showMyPractice]="showMyPractice()"
      [showSwitchUser]="showSwitchUser()"
      [showSwitchSource]="showSwitchSource()"
      [languages]="languages()"
      [lang]="lang()"
      [hijri]="hijri()"
      [numerals]="numerals()"
      (langChange)="langChange.emit($event)"
      (hijriChange)="hijriChange.emit($event)"
      (numeralsChange)="numeralsChange.emit($event)"
      [themes]="themes()"
      [theme]="theme()"
      (themeChange)="themeChange.emit($event)"
      (switchUser)="switchUser.emit()"
      (switchSource)="switchSource.emit()"
      (help)="helpToggle.emit()"
      (roleChange)="roleChange.emit($event)"
      (densityChange)="densityChange.emit($event)"
      (singleKeyShortcutsChange)="singleKeyShortcutsChange.emit($event)"
      (shortcuts)="shortcuts.emit()"
      (myPractice)="myPractice.emit()"
      (resetDemo)="resetDemo.emit()"
      (signOut)="signOut.emit()"
      (create)="quickCreate.emit($event)"
      (assistant)="assistantToggle.emit()"
    />
  `,
})
export class WcAppHeader {
  readonly productName = input('WealthConnect');
  readonly user = input.required<WcShellUser>();
  readonly band = input<WcBand>('lg');
  readonly homeHref = input('/today');
  readonly unreadCount = input(0);
  readonly showNotifications = input(true);
  readonly showAssistant = input(true);
  /** False removes the search trigger from the DOM (e.g. while a restricted mode limits navigation). */
  readonly showSearch = input(true);
  /**
   * False removes the menu button and turns the home link into plain text (for a mode in which navigation is
   * limited to one record, so nothing here may lead elsewhere).
   */
  readonly showMenu = input(true);
  readonly notificationsOpen = input(false);
  readonly assistantOpen = input(false);
  readonly helpOpen = input(false);
  /** The rail is expanded (MD/LG) or the drawer is open (SM). */
  readonly menuExpanded = input(false);
  readonly isMac = input(false);
  readonly quickCreateItems = input<readonly WcQuickCreateItem[]>([]);
  readonly roles = input<readonly string[]>([]);
  readonly activeRole = input('');
  readonly density = input<'Comfortable' | 'Compact'>('Comfortable');
  readonly singleKeyShortcuts = input(true);
  readonly showDevTools = input(false);
  /** Passed to the user menu: the WealthConnect "My practice" item (eMACH PMS, 6 Oct 2026). */
  readonly showMyPractice = input(true);
  /** Passed to the user menu: "Switch user" (eMACH PMS wave 8, the demo sign-in page). */
  readonly showSwitchUser = input(false);
  /** Passed to the user menu: "Switch data source". */
  readonly showSwitchSource = input(false);
  /** Passed to the user menu: the UI languages, the active one, Hijri dates and digits (eMACH Insights, 26 Nov 2026). */
  readonly languages = input<readonly string[]>([]);
  readonly lang = input('en-GB');
  readonly hijri = input(false);
  readonly numerals = input<'latn' | 'arab'>('latn');
  readonly langChange = output<string>();
  readonly hijriChange = output<boolean>();
  readonly numeralsChange = output<'latn' | 'arab'>();
  /** Passed to the user menu: colour themes and the active one (30-Nov-2026, UX fix 19). */
  readonly themes = input<readonly string[]>([]);
  readonly theme = input('light');
  readonly themeChange = output<string>();

  readonly menuToggle = output<void>();
  readonly home = output<void>();
  readonly searchOpen = output<void>();
  readonly quickCreate = output<WcQuickCreateKind>();
  readonly notificationsToggle = output<void>();
  readonly assistantToggle = output<void>();
  readonly helpToggle = output<void>();
  readonly roleChange = output<string>();
  readonly densityChange = output<'Comfortable' | 'Compact'>();
  readonly singleKeyShortcutsChange = output<boolean>();
  readonly shortcuts = output<void>();
  readonly myPractice = output<void>();
  readonly resetDemo = output<void>();
  readonly signOut = output<void>();
  readonly switchUser = output<void>();
  readonly switchSource = output<void>();

  private readonly quick = viewChild(WcQuickCreate);

  protected readonly icons = {
    menu: LucideMenu,
    search: LucideSearch,
    bell: LucideBell,
    sparkles: LucideSparkles,
    help: LucideCircleQuestionMark,
  };

  private readonly i18n = inject(TranslocoService);
  protected readonly searchHint = computed(() => this.i18n.translate(this.isMac() ? 'wc.header.searchHintMac' : 'wc.header.searchHint'));
  protected readonly bellLabel = computed(() =>
    this.unreadCount() > 0
      ? this.i18n.translate('wc.header.notificationsUnread', { count: this.unreadCount() })
      : this.i18n.translate('wc.header.notifications'),
  );
  protected readonly menuLabel = computed(() => {
    if (this.band() === 'sm') return this.i18n.translate(this.menuExpanded() ? 'wc.header.closeMenu' : 'wc.header.openMenu');
    return this.i18n.translate(this.menuExpanded() ? 'wc.header.collapseMenu' : 'wc.header.expandMenu');
  });

  /** Opens Quick create (the "C" shortcut). */
  openQuickCreate(): void {
    this.quick()?.open();
  }
}
