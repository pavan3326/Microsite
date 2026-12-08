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
        ? { path: '', pathMatch: 'full', loadComponent: () => import('./features/home/home.page').then((m) => m.HomePage), title: 'nav.area.home', data: { screenId: 'DR-HOM-01' } }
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
      ...area.screens.map((id) => ({
        path: id.toLowerCase(),
        canMatch: [matchScreen(id)],
        loadComponent: () => import('./shared/placeholder/screen-placeholder.page').then((m) => m.ScreenPlaceholderPage),
        title: screenById(id)?.title ?? id,
        data: { screenId: id, breadcrumb: screenById(id)?.title ?? id },
      })),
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
