import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Route, Router, Routes, UrlTree } from '@angular/router';
import { provideTranslocoScope } from '@jsverse/transloco';
import { WcEntitlementService, matchCapability, personasFromCapabilities } from '@wc/core';
import { requireSignIn } from './core/auth/auth';
import { DS_CONSOLE_AREAS, DsConsoleArea, screenRoute, taskOn, tasksIn } from './core/consoles';
import { DS_SCREENS } from './policy/policy.generated';
import { ShellLayout } from './shell/shell-layout.component';

/** The persona codes of the role acted in. */
function personas(): string[] {
  return personasFromCapabilities(inject(WcEntitlementService).granted());
}

/** Landing: Home for everyone (every role holds `area.home`); `/no-access` otherwise. */
export const landingGuard = (): UrlTree => {
  const router = inject(Router);
  return router.parseUrl(inject(WcEntitlementService).can('area.home') ? '/home' : '/no-access');
};

/**
 * A console matches when the person may open any of its screens. That includes Read screens, which are not in the
 * menu but open from the record they belong to, so a console can be reachable by link without being on the rail.
 */
const matchConsole = (area: DsConsoleArea): CanMatchFn => () => tasksIn(area.console, personas()).length > 0;

/** A screen matches when the person holds a persona listed on it (Work, Review or Read). */
const matchScreen = (screenId: string): CanMatchFn => () => {
  const screen = DS_SCREENS.find((s) => s.screenId === screenId);
  return !!screen && taskOn(screen, personas()) !== null;
};

/** A console's own address opens its first menu screen; with none (Read only), its first readable screen. */
const consoleLanding = (area: DsConsoleArea): CanActivateFn => () => {
  const mine = tasksIn(area.console, personas());
  const first = mine.find((t) => t.mode !== 'read') ?? mine[0];
  const screen = first && DS_SCREENS.find((s) => s.screenId === first.screenId);
  return inject(Router).parseUrl(screen ? screenRoute(screen) : '/no-access');
};

/**
 * Screens that are built (slice 1a, 8 Dec 2026: the four meeting screens). Every other screen stays a placeholder.
 * Their text is in the root bundle (_root/meetings.json), so side panels and dialogs have it too. Meetings are staff-only: they live in the Seller workspace console and nowhere in the deal-room app.
 */
const BUILT_SCREENS: Readonly<Record<string, Route['loadComponent']>> = {
  'DS-MTG-01': () => import('./features/meetings/meetings.page').then((m) => m.MeetingsPage),
  'DS-MTG-02': () => import('./features/meetings/minutes-check.page').then((m) => m.MinutesCheckPage),
  'DS-MTG-03': () => import('./features/meetings/actions.page').then((m) => m.ActionsPage),
  'DS-MTG-04': () => import('./features/meetings/decision-log.page').then((m) => m.DecisionLogPage),
  // Slice 1b: the requirements workbench and its grid are one page (the grid is its second view); bulk accept
  // (DS-BID-05) is an action inside it, so its own address opens the workbench on the Confident lane.
  'DS-BID-04': () => import('./features/workbench/workbench.page').then((m) => m.WorkbenchPage),
  'DS-BID-05': () => import('./features/workbench/workbench.page').then((m) => m.WorkbenchPage),
  'DS-BID-07': () => import('./features/workbench/workbench.page').then((m) => m.WorkbenchPage),
  'DS-BID-11': () => import('./features/submission/submission.page').then((m) => m.SubmissionPage),
  'DS-BID-01': () => import('./features/bid-setup/bid-setup.page').then((m) => m.BidSetupPage),
  'DS-BID-02': () => import('./features/bid-setup/rfp-import.page').then((m) => m.RfpImportPage),
  'DS-BID-03': () => import('./features/bid-setup/scale-mapping.page').then((m) => m.ScaleMappingPage),
  'DS-SEL-01': () => import('./features/room-access/room-access.page').then((m) => m.RoomAccessPage),
  'DS-KNW-06': () => import('./features/library/answers.page').then((m) => m.AnswersPage),
  'DS-KNW-13': () => import('./features/library/promote.page').then((m) => m.PromotePage),
  'DS-KNW-07': () => import('./features/library/proof.page').then((m) => m.ProofPage),
  'DS-ADM-01': () => import('./features/admin/people-access.page').then((m) => m.PeopleAccessPage),
  'DS-ADM-03': () => import('./features/admin/lists.page').then((m) => m.ListsPage),
  'DS-ADM-11': () => import('./features/admin/product-lines.page').then((m) => m.ProductLinesPage),
  'DS-ADM-02': () => import('./features/admin/owner-group.page').then((m) => m.OwnerGroupPage),
};

/** One console: its landing and one route per screen, a placeholder until the screen is built. */
function consoleRoute(area: DsConsoleArea): Route {
  const screens = DS_SCREENS.filter((s) => s.console === area.console);
  return {
    path: area.route.slice(1),
    canMatch: [matchConsole(area)],
    providers: [provideTranslocoScope('screens')],
    data: { breadcrumb: `nav.area.${area.id}` },
    children: [
      { path: '', pathMatch: 'full', canActivate: [consoleLanding(area)], children: [] },
      ...screens.map((s) => ({
        path: s.screenId.toLowerCase(),
        canMatch: [matchScreen(s.screenId)],
        loadComponent: BUILT_SCREENS[s.screenId] ?? (() => import('./shared/placeholder/screen-placeholder.page').then((m) => m.ScreenPlaceholderPage)),
        title: s.menu,
        data: { screenId: s.screenId, console: area.console, breadcrumb: s.menu },
      })),
    ],
  };
}

/**
 * Foundation-owned. Home, then the nine consoles on the rail (C02-C09, C11), each behind its persona's screens.
 * The rail shows a console only where the person works or reviews there (`area.*`); the routes also admit Read
 * screens, reached from their record.
 */
export const routes: Routes = [
  // The demo sign-in page (DS-GLB-00), outside the shell. Removed at single sign-on integration (core/auth/auth.ts).
  {
    path: 'login',
    loadComponent: () => import('./shell/login/login.page').then((m) => m.LoginPage),
    title: 'nav.shell.login.pageTitle',
    data: { screenId: 'DS-GLB-00' },
  },
  {
    path: 'signed-out',
    loadComponent: () => import('./shell/error-pages').then((m) => m.SignedOutPage),
    title: 'nav.shell.page.signedOut',
    data: { screenId: 'DS-GLB-13' },
  },
  {
    path: '',
    component: ShellLayout,
    // No session (a fresh tab), no workspace: to the sign-in page, the requested address kept as ?returnUrl=.
    canMatch: [requireSignIn],
    children: [
      { path: '', pathMatch: 'full', canActivate: [landingGuard], children: [] },
      {
        path: 'home',
        canMatch: [matchCapability('area.home')],
        loadComponent: () => import('./features/home/home.page').then((m) => m.HomePage),
        providers: [provideTranslocoScope('home')],
        title: 'nav.area.home',
        data: { screenId: 'DS-HOM-01', breadcrumb: 'nav.area.home' },
      },
      ...DS_CONSOLE_AREAS.map(consoleRoute),
      {
        path: 'no-access',
        loadComponent: () => import('./shell/error-pages').then((m) => m.NotAvailablePage),
        data: { title: 'nav.shell.page.notAvailable', screenId: 'DS-GLB-12' },
      },
      {
        path: '**',
        loadComponent: () => import('./shell/error-pages').then((m) => m.NotAvailablePage),
        data: { title: 'nav.shell.page.notAvailable', screenId: 'DS-GLB-12' },
      },
    ],
  },
];
