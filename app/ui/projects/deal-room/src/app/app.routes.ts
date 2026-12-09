import { inject } from '@angular/core';
import { CanMatchFn, Route, Router, Routes, UrlTree } from '@angular/router';
import { provideTranslocoScope } from '@jsverse/transloco';
import { WcEntitlementService, personasFromCapabilities } from '@wc/core';
import { requireSignIn } from './core/auth/auth';
import { DR_AREAS, DrArea, screenById, screenRoute, taskOn, tasksIn } from './core/consoles';
import { ShellLayout } from './shell/shell-layout.component';

function personas(): string[] {
  return personasFromCapabilities(inject(WcEntitlementService).granted());
}

export const landingGuard = (): UrlTree => inject(Router).parseUrl('/home');

/**
 * Room pages built so far (one line per screen; a screen not listed is still a placeholder). The room home
 * (DR-ROOM-01) is Home itself, so its own address forwards there.
 */
const BUILT_SCREENS: Readonly<Record<string, Route['loadComponent']>> = {
  'DR-ROOM-02': () => import('./features/room/journeys.page').then((m) => m.JourneysPage),
  'DR-ROOM-03': () => import('./features/room/capabilities.page').then((m) => m.CapabilitiesPage),
  'DR-ROOM-04': () => import('./features/room/fit.page').then((m) => m.FitPage),
  'DR-ROOM-05': () => import('./features/room/features.page').then((m) => m.FeaturesPage),
  'DR-ROOM-06': () => import('./features/room/brand.page').then((m) => m.BrandPage),
  'DR-ROOM-07': () => import('./features/room/infrastructure.page').then((m) => m.InfrastructurePage),
  'DR-ROOM-08': () => import('./features/room/documents.page').then((m) => m.DocumentsPage),
  'DR-ROOM-09': () => import('./features/room/questions.page').then((m) => m.QuestionsPage),
  'DR-ROOM-10': () => import('./features/room/plan.page').then((m) => m.PlanPage),
  'DR-ROOM-11': () => import('./features/room/proposal.page').then((m) => m.ProposalPage),
  'DR-ROOM-12': () => import('./features/room/sandbox-setup.page').then((m) => m.SandboxSetupPage),
  'DR-ROOM-13': () => import('./features/room/sandbox-try.page').then((m) => m.SandboxTryPage),
};

/** A section matches when the guest may open any of its pages (Read pages included: they open from Home). */
const matchArea = (area: DrArea): CanMatchFn => () => tasksIn(area, personas()).length > 0;
const matchScreen = (screenId: string): CanMatchFn => () => {
  const s = screenById(screenId);
  return !!s && taskOn(s, personas()) !== null;
};

function areaRoute(area: DrArea): Route {
  return {
    path: area.route.slice(1),
    canMatch: area.id === 'home' ? [] : [matchArea(area)],
    providers: [provideTranslocoScope('screens'), provideTranslocoScope('home')],
    data: { breadcrumb: `nav.area.${area.id}` },
    children: [
      area.id === 'home'
        ? { path: '', pathMatch: 'full', loadComponent: () => import('./features/home/home.page').then((m) => m.HomePage), title: 'nav.area.home', data: { screenId: 'DR-ROOM-01' } }
        : {
            path: '',
            pathMatch: 'full',
            canActivate: [() => {
              const mine = tasksIn(area, personas());
              const first = mine.find((t) => t.mode !== 'read') ?? mine[0];
              return inject(Router).parseUrl(first ? screenRoute(first.screenId) : '/no-access');
            }],
            children: [],
          },
      ...area.screens.map((id): Route =>
        id === 'DR-ROOM-01'
          ? { path: id.toLowerCase(), pathMatch: 'full', redirectTo: '/home' }
          : {
              path: id.toLowerCase(),
              canMatch: [matchScreen(id)],
              loadComponent: BUILT_SCREENS[id] ?? (() => import('./shared/placeholder/screen-placeholder.page').then((m) => m.ScreenPlaceholderPage)),
              title: screenById(id)?.title ?? id,
              data: { screenId: id, breadcrumb: screenById(id)?.title ?? id },
            },
      ),
    ],
  };
}

/** Foundation-owned. Home (the room's own page) and the room's sections, each behind the guest's pages. */
export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./shell/login/login.page').then((m) => m.LoginPage),
    title: 'nav.shell.login.pageTitle',
    data: { screenId: 'DR-GLB-00' },
  },
  {
    path: 'signed-out',
    loadComponent: () => import('./shell/error-pages').then((m) => m.SignedOutPage),
    title: 'nav.shell.page.signedOut',
    data: { screenId: 'DR-GLB-13' },
  },
  {
    path: '',
    component: ShellLayout,
    canMatch: [requireSignIn],
    children: [
      { path: '', pathMatch: 'full', canActivate: [landingGuard], children: [] },
      ...DR_AREAS.map(areaRoute),
      {
        path: 'no-access',
        loadComponent: () => import('./shell/error-pages').then((m) => m.NotAvailablePage),
        data: { title: 'nav.shell.page.notAvailable', screenId: 'DR-GLB-12' },
      },
      {
        path: '**',
        loadComponent: () => import('./shell/error-pages').then((m) => m.NotAvailablePage),
        data: { title: 'nav.shell.page.notAvailable', screenId: 'DR-GLB-12' },
      },
    ],
  },
];
