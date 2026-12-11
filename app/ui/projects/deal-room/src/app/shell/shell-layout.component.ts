import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ActivatedRouteSnapshot, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  WC_DEMO_DATA_RESET,
  WC_ENVIRONMENT,
  WcApiEvents,
  WcAuthProvider,
  WcEntitlementService,
  WcNotificationBus,
  WcPreferencesService,
  WcSessionService,
  WcShortcutService,
  WcText,
  WcTitleService,
  formatDate,
  personasFromCapabilities,
} from '@wc/core';
import { WcBreakpoints } from '@wc/ui/lib/core/breakpoints';
import { WcBanner } from '@wc/ui/lib/feedback/banner.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { WcAppHeader, WcAppShell, WcBottomNav, WcHelpPanel, WcNavDrawer, WcPanelMode, WcRightPanel, WcSideNav } from '@wc/ui/lib/shell';
import { filter, firstValueFrom, map } from 'rxjs';
import { AppSessionApi } from '../core/session/app-session';
import { SessionBootstrap } from '../core/session/session.bootstrap';
import { DS_DOCUMENT_NAVIGATION } from '../core/auth/navigation';
import { DS_THEMES, DsThemeService } from '../core/theme/theme';
import { NAV_AREAS, buildNav, buildPhoneNav } from './nav.config';
import { DealRoomConciergePanel } from '../shared/concierge-panel.component';

/**
 * The application frame (GLB-01), composed from the @wc/ui shell: header, dark rail, drawer (below
 * 1024 px), bottom bar (phone) and the Help panel. Search, Quick create, notifications and the assistant
 * stay off until their screens are agreed (deal room scaffold, 8 Dec 2026: the house shell with Switch user, Sign
 * out, "Acting as" through the identity seam, and the colour theme in the user menu).
 */
@Component({
  selector: 'dr-shell',
  imports: [TranslocoPipe, RouterOutlet, WcAppShell, WcAppHeader, WcSideNav, WcNavDrawer, WcBottomNav, WcRightPanel, WcHelpPanel, WcBanner, DealRoomConciergePanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shell-layout.component.html',
  styles: `
    .app-shell-alerts {
      position: fixed;
      z-index: 996;
      top: calc(var(--wc-shell-header-h, 56px) + var(--wc-space-3));
      left: 50%;
      transform: translateX(-50%);
      width: min(640px, calc(100vw - 2 * var(--wc-space-4)));
    }
    .app-shell-alerts__action {
      min-height: var(--wc-target-min, 24px);
      padding: 0;
      border: 0;
      background: none;
      color: var(--color-text-link);
      font: var(--wc-type-body-m-bold);
      cursor: pointer;
    }
  `,
})
export class ShellLayout {
  protected readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly session = inject(WcSessionService);
  private readonly entitlement = inject(WcEntitlementService);
  protected readonly prefs = inject(WcPreferencesService);
  private readonly shortcuts = inject(WcShortcutService);
  protected readonly titles = inject(WcTitleService);
  private readonly bus = inject(WcNotificationBus);
  private readonly sessionApi = inject(AppSessionApi);
  private readonly bootstrap = inject(SessionBootstrap);
  /** Provided only by the mock backend (`useMockApi`); null against a real gateway. */
  private readonly demoReset = inject(WC_DEMO_DATA_RESET);
  private readonly apiEvents = inject(WcApiEvents);
  private readonly toastService = inject(WcToastService);
  private readonly text = inject(WcText);
  private readonly env = inject(WC_ENVIRONMENT);
  protected readonly auth = inject(WcAuthProvider);
  private readonly openDocument = inject(DS_DOCUMENT_NAVIGATION);
  protected readonly breakpoints = inject(WcBreakpoints);

  protected readonly band = this.breakpoints.band;
  protected readonly isMac = this.shortcuts.isMac;
  /** Wave 1 (UXR-006): Guest-only Deal Room shell never exposes staff/demo reset controls or internal screen codes. */
  protected readonly showDevTools = false;
  protected readonly showSwitchUser = computed(() => {
    const hasToken = (this.auth as { hasRoomToken?: () => boolean }).hasRoomToken?.() === true;
    return this.env.useMockApi === true && !hasToken && !!this.auth.loginRoute;
  });
  protected readonly productName = computed(() => this.text.get('nav.shell.productName'));

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  protected readonly currentUrl = computed(() => this.url());
  private readonly queryParams = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  /** Help panel (`?panel=help`) and Grounded AI Solution Concierge drawer. */
  protected readonly helpOpen = computed(() => this.queryParams().get('panel') === 'help');
  protected readonly conciergeOpen = signal(false);
  protected toggleConcierge(): void {
    this.conciergeOpen.update((v) => !v);
  }

  protected readonly drawerOpen = signal(false);
  protected readonly moreOpen = signal(false);

  protected readonly railMode = computed(() => {
    const pref = this.prefs.preferences().railCollapsed;
    if (pref !== null) return pref ? 'collapsed' : 'expanded';
    return this.band() === 'md' ? 'collapsed' : 'expanded';
  });
  protected readonly panelMode = computed<WcPanelMode>(() => (this.band() === 'xs' ? 'sheet' : this.band() === 'sm' ? 'overlay' : 'docked'));
  protected readonly density = computed(() => (this.prefs.preferences().density === 'Compact' ? 'compact' : 'comfortable'));

  protected readonly user = computed(() => {
    const u = this.session.user();
    return { name: u?.name ?? '', initials: u?.initials ?? '', role: this.session.activeRole() ?? '', businessDate: '' };
  });
  protected readonly contextLabel = computed(() => this.text.get('nav.shell.context', { office: this.session.user()?.officeName ?? '' }));

  /** The colour theme (System / Light / Dark beta) in the user menu. */
  protected readonly themeSvc = inject(DsThemeService);
  protected readonly themes = DS_THEMES;

  protected readonly nav = computed(() => {
    const granted = this.entitlement.granted();
    return buildNav((c) => granted.has(c), personasFromCapabilities(granted));
  });
  /** The phone bar (first four areas) and the areas behind More. */
  protected readonly phone = computed(() => buildPhoneNav(this.nav()));

  protected readonly shortcutRows = computed(() => this.shortcuts.registry().map((s) => ({ group: s.group, display: s.display, description: s.description })));
  /** Wave 1 (UXR-006): Never expose internal DR-/DS- screen IDs to prospects in the Help panel. */
  protected readonly helpScreenId = computed(() => '');

  protected readonly announcement = this.titles.announcement;
  /** A 401 from any call: the banner stays until the user signs in again. */
  protected readonly sessionExpired = this.apiEvents.sessionExpired;

  constructor() {
    this.registerShortcuts();
    // Close the drawers on navigation; focus the new H1 (04 FC-01).
    let first = true;
    const navigations = this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)).subscribe(() => {
      this.drawerOpen.set(false);
      this.moreOpen.set(false);
      if (!first) setTimeout(() => (document.querySelector('main h1') as HTMLElement | null)?.focus({ preventScroll: true }), 50);
      first = false;
    });
    const toasts = this.bus.messages$.subscribe((t) =>
      this.toastService.show({ message: t.text, tone: t.tone === 'success' ? 'success' : 'info', action: t.action }),
    );
    inject(DestroyRef).onDestroy(() => {
      navigations.unsubscribe();
      toasts.unsubscribe();
    });
    // Leaving the band that owns a surface closes it.
    effect(() => {
      const b = this.band();
      if (b !== 'sm') this.drawerOpen.set(false);
      if (b !== 'xs') this.moreOpen.set(false);
    });
  }

  protected goHome(): void {
    void this.router.navigateByUrl('/');
  }

  protected toggleMenu(): void {
    if (this.band() === 'sm' || this.band() === 'xs') {
      this.drawerOpen.update((o) => !o);
      return;
    }
    this.setRailCollapsed(this.railMode() === 'expanded');
  }

  protected setRailCollapsed(collapsed: boolean): void {
    this.prefs.update({ railCollapsed: collapsed });
  }

  protected toggleHelp(): void {
    void this.router.navigate([], { queryParams: { panel: this.helpOpen() ? null : 'help' }, queryParamsHandling: 'merge' });
  }

  protected openHelp(): void {
    void this.router.navigate([], { queryParams: { panel: 'help' }, queryParamsHandling: 'merge' });
  }

  protected closeHelp(): void {
    void this.router.navigate([], { queryParams: { panel: null }, queryParamsHandling: 'merge' });
  }

  protected onDensity(density: 'Comfortable' | 'Compact'): void {
    this.prefs.update({ density });
  }

  protected onSingleKey(enabled: boolean): void {
    this.prefs.update({ singleKeyShortcuts: enabled });
    this.shortcuts.setSingleKeyEnabled(enabled);
  }

  protected async onResetDemo(): Promise<void> {
    if (!this.demoReset) return;
    this.demoReset();
    await this.bootstrap.load();
    await this.router.navigateByUrl('/');
    this.bus.publish({ text: this.text.get('nav.shell.toast.demoReset'), tone: 'info' });
  }

  /**
   * Sign out (PMS UI wave 8): the server session, then the identity (`WcAuthProvider`), then a fresh start at the
   * sign-in page — a full page load, so nothing of this person's stays in memory for the next. An identity provider
   * without an in-app sign-in page (ARX) lands on the "signed out" page.
   */
  protected async onSignOut(): Promise<void> {
    await firstValueFrom(this.sessionApi.signOut()).catch(() => undefined);
    await this.auth.signOut();
    this.session.clear();
    this.openDocument(this.auth.loginRoute ? `${this.auth.loginRoute}?signedOut=1` : '/signed-out');
  }

  /** Switch user: the sign-in page's people; the current person stays signed in until someone else is chosen. */
  protected onSwitchUser(): void {
    if (this.auth.loginRoute) void this.router.navigateByUrl(this.auth.loginRoute);
  }

  /** "Acting as" for a person holding more than one role: the identity carries the role; a fresh start on its home. */
  protected async onRoleChange(role: string): Promise<void> {
    if (role === this.session.activeRole()) return;
    await this.auth.selectRole(role);
    this.openDocument('/');
  }

  /** "Sign in again": the configured sign-in page; with the mock (no sign-in page) the page reloads. */
  protected signInAgain(): void {
    const url = this.env.useMockApi ? '' : (this.env.signInUrl ?? '');
    if (url) window.location.assign(url);
    else window.location.reload();
  }

  private registerShortcuts(): void {
    const s = this.shortcuts;
    const G = { global: 'Global', goTo: 'Go to' } as const; // i18n-ok: WcShortcutGroup codes
    s.register({ keys: '?', description: 'nav.shell.shortcut.help', group: G.global, handler: () => this.openHelp() });
    for (const area of NAV_AREAS) {
      s.register({
        keys: `g ${area.shortcutKey}`,
        description: this.text.get('nav.shell.shortcut.goTo', { area: this.text.get(area.label) }),
        group: G.goTo,
        handler: () => area.anyOf.some((c) => this.entitlement.can(c)) && void this.router.navigateByUrl(area.route),
      });
    }
  }
}

function deepestData(route: ActivatedRouteSnapshot, key: string): string | undefined {
  let value: string | undefined;
  let current: ActivatedRouteSnapshot | null = route;
  while (current) {
    const v = current.data[key];
    if (typeof v === 'string') value = v;
    current = current.firstChild;
  }
  return value;
}
