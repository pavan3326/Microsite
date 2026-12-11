import { DsScreen, DsScreenMode } from '../policy/policy.generated';
import { ROOM_SCREENS } from './guest-copy';
import { isBuilt } from './built-screens';
import type { DrAreaCapability } from './capabilities';

/**
 * The deal room (console C01) on the rail: its screens grouped into sections a buying team reads as one. The room's
 * own page (DR-ROOM-01) is Home. DR-ROOM-14 and -15 belong to an existing client after the win and are not routed in
 * this scaffold (no demo guest holds them).
 */
export interface DrArea {
  readonly id: string;
  readonly route: string;
  readonly capability: DrAreaCapability;
  readonly screens: readonly string[];
  readonly shortcutKey: string;
}

export const DR_AREAS: readonly DrArea[] = [
  { id: 'home', route: '/home', capability: 'area.home', screens: ['DR-ROOM-01', 'DR-ROOM-02', 'DR-ROOM-03'], shortcutKey: 'h' },
  { id: 'fit', route: '/fit', capability: 'area.fit', screens: ['DR-ROOM-04', 'DR-ROOM-05', 'DR-ROOM-06'], shortcutKey: 'f' },
  { id: 'technical', route: '/technical', capability: 'area.technical', screens: ['DR-ROOM-07', 'DR-ROOM-08', 'DR-ROOM-12', 'DR-ROOM-13'], shortcutKey: 't' },
  { id: 'proposal', route: '/proposal', capability: 'area.proposal', screens: ['DR-ROOM-11'], shortcutKey: 'p' },
  { id: 'conversation', route: '/conversation', capability: 'area.conversation', screens: ['DR-ROOM-09', 'DR-ROOM-10'], shortcutKey: 'q' },
];

export interface DsPersonaTask {
  readonly screenId: string;
  readonly title: string;
  readonly mode: DsScreenMode;
  readonly purpose: string;
}

const ORDER: Record<DsScreenMode, number> = { work: 0, review: 1, read: 2 };

export function screenById(screenId: string): DsScreen | undefined {
  return ROOM_SCREENS.find((s) => s.screenId === screenId);
}

export function taskOn(screen: DsScreen, personas: readonly string[]): DsPersonaTask | null {
  const held = personas.map((p) => screen.personas[p]).filter((x) => !!x);
  if (!held.length) return null;
  const best = held.reduce((a, b) => (ORDER[b.mode] < ORDER[a.mode] ? b : a));
  return { screenId: screen.screenId, title: screen.title, mode: best.mode, purpose: best.purpose };
}

/** In the menu only where the guest works or reviews; Read pages open from the room's own page. */
export function inMenu(task: DsPersonaTask | null): boolean {
  return !!task && task.mode !== 'read';
}

export function areaOf(screenId: string): DrArea | undefined {
  return DR_AREAS.find((a) => a.screens.includes(screenId));
}

/** The pages of a section this guest may open; an unbuilt page is never offered. */
export function tasksIn(area: DrArea, personas: readonly string[], menuOnly = false): DsPersonaTask[] {
  return area.screens
    .filter(isBuilt)
    .map((id) => screenById(id))
    .filter((s): s is DsScreen => !!s)
    .map((s) => taskOn(s, personas))
    .filter((t): t is DsPersonaTask => !!t && (!menuOnly || inMenu(t)));
}

export function screenRoute(screenId: string): string {
  return `${areaOf(screenId)?.route ?? ''}/${screenId.toLowerCase()}`;
}

/** Home for every guest, plus each section holding a page they work in. */
export function areaCapabilitiesFor(persona: string): DrAreaCapability[] {
  return DR_AREAS.filter((a) => a.id === 'home' || tasksIn(a, [persona], true).length > 0).map((a) => a.capability);
}
