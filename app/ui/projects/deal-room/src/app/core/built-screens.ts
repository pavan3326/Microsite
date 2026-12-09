import type { Route } from '@angular/router';

/**
 * Room pages built so far (one line per screen). A guest only ever sees these: the menu, the room's home cards and the
 * section tabs all read this list, and a page not listed has no address. The room home (DR-ROOM-01) is Home itself.
 */
export const BUILT_SCREENS: Readonly<Record<string, Route['loadComponent']>> = {
  'DR-ROOM-02': () => import('../features/room/journeys.page').then((m) => m.JourneysPage),
  'DR-ROOM-04': () => import('../features/room/fit.page').then((m) => m.FitPage),
  'DR-ROOM-05': () => import('../features/room/features.page').then((m) => m.FeaturesPage),
  'DR-ROOM-09': () => import('../features/room/questions.page').then((m) => m.QuestionsPage),
  'DR-ROOM-10': () => import('../features/room/plan.page').then((m) => m.PlanPage),
};

/** True for a page a guest may be shown: the room home, or a built page. */
export function isBuilt(screenId: string): boolean {
  return screenId === 'DR-ROOM-01' || screenId in BUILT_SCREENS;
}
