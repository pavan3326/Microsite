import type { Route } from '@angular/router';

/**
 * Room pages built so far (one line per screen). A guest only ever sees these: the menu, the room's home cards and the
 * section tabs all read this list, and a page not listed has no address. The room home (DR-ROOM-01) is Home itself.
 */
export const BUILT_SCREENS: Readonly<Record<string, Route['loadComponent']>> = {
  'DR-ROOM-02': () => import('../features/room/journeys.page').then((m) => m.JourneysPage),
  'DR-ROOM-03': () => import('../features/room/capabilities.page').then((m) => m.CapabilitiesPage),
  'DR-ROOM-04': () => import('../features/room/fit.page').then((m) => m.FitPage),
  'DR-ROOM-05': () => import('../features/room/features.page').then((m) => m.FeaturesPage),
  'DR-ROOM-06': () => import('../features/room/brand.page').then((m) => m.BrandPage),
  'DR-ROOM-07': () => import('../features/room/infrastructure.page').then((m) => m.InfrastructurePage),
  'DR-ROOM-08': () => import('../features/room/documents.page').then((m) => m.DocumentsPage),
  'DR-ROOM-09': () => import('../features/room/questions.page').then((m) => m.QuestionsPage),
  'DR-ROOM-10': () => import('../features/room/plan.page').then((m) => m.PlanPage),
  'DR-ROOM-11': () => import('../features/room/proposal.page').then((m) => m.ProposalPage),
  'DR-ROOM-12': () => import('../features/room/sandbox-setup.page').then((m) => m.SandboxSetupPage),
  'DR-ROOM-13': () => import('../features/room/sandbox-try.page').then((m) => m.SandboxTryPage),
};

/** True for a page a guest may be shown: the room home, or a built page. */
export function isBuilt(screenId: string): boolean {
  return screenId === 'DR-ROOM-01' || screenId in BUILT_SCREENS;
}
