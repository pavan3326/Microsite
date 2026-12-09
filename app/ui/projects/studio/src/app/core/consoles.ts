import { DS_CONSOLES, DS_SCREENS, DsScreen, DsScreenMode } from '../policy/policy.generated';
import type { DsAreaCapability } from './capabilities';

/**
 * The consoles on the studio rail, in rail order (scope pack: C02-C11; C01 is the deal room app). 9 Dec 2026: the
 * partner portal (C10) joined the rail. Its one screen had a route of its own and no rail entry, so a partner who
 * signed in saw Home and nothing else; sellers review partner deals there too. Each console is one area: one route, one capability. `placeholderId` is the
 * area's first screen id (the scaffold's placeholder id for the console).
 */
export interface DsConsoleArea {
  readonly console: string;
  readonly id: string;
  readonly route: string;
  readonly capability: DsAreaCapability;
  readonly placeholderId: string;
  readonly shortcutKey: string;
}

export const DS_CONSOLE_AREAS: readonly DsConsoleArea[] = [
  { console: 'C02', id: 'seller', route: '/seller', capability: 'area.seller', placeholderId: 'DS-SEL-01', shortcutKey: 's' },
  { console: 'C03', id: 'studio', route: '/deal-studio', capability: 'area.studio', placeholderId: 'DS-STU-01', shortcutKey: 'd' },
  { console: 'C04', id: 'presales', route: '/presales', capability: 'area.presales', placeholderId: 'DS-BID-01', shortcutKey: 'p' },
  { console: 'C05', id: 'desk', route: '/deal-desk', capability: 'area.desk', placeholderId: 'DS-DSK-01', shortcutKey: 'k' },
  { console: 'C06', id: 'leadership', route: '/leadership', capability: 'area.leadership', placeholderId: 'DS-LDR-01', shortcutKey: 'l' },
  { console: 'C07', id: 'sandbox', route: '/sandbox', capability: 'area.sandbox', placeholderId: 'DS-SBX-01', shortcutKey: 'b' },
  { console: 'C08', id: 'knowledge', route: '/knowledge', capability: 'area.knowledge', placeholderId: 'DS-KNW-01', shortcutKey: 'c' },
  { console: 'C09', id: 'enablement', route: '/enablement', capability: 'area.enablement', placeholderId: 'DS-ENB-01', shortcutKey: 'e' },
  { console: 'C10', id: 'partner', route: '/partner', capability: 'area.partner', placeholderId: 'DS-PTR-01', shortcutKey: 'r' },
  { console: 'C11', id: 'admin', route: '/admin', capability: 'area.admin', placeholderId: 'DS-ADM-01', shortcutKey: 'a' },
];

export function consoleName(id: string): string {
  return DS_CONSOLES.find((c) => c.id === id)?.name ?? id;
}

export function consoleArea(id: string): DsConsoleArea | undefined {
  return DS_CONSOLE_AREAS.find((a) => a.id === id);
}

/** What a persona does on one screen. */
export interface DsPersonaTask {
  readonly screenId: string;
  readonly title: string;
  readonly mode: DsScreenMode;
  readonly purpose: string;
}

const ORDER: Record<DsScreenMode, number> = { work: 0, review: 1, read: 2 };

/** The most open mode among the personas held (Work, then Review, then Read); null when none may open the screen. */
export function taskOn(screen: DsScreen, personas: readonly string[]): DsPersonaTask | null {
  const held = personas.map((p) => screen.personas[p]).filter((x) => !!x);
  if (!held.length) return null;
  const best = held.reduce((a, b) => (ORDER[b.mode] < ORDER[a.mode] ? b : a));
  return { screenId: screen.screenId, title: screen.menu, mode: best.mode, purpose: best.purpose };
}

/** A screen is in the menu only where the persona works or reviews; Read screens open from their record. */
export function inMenu(task: DsPersonaTask | null): boolean {
  return !!task && task.mode !== 'read';
}

/** The persona's screens in one console, in scope order. `menuOnly` keeps the Work and Review ones. */
export function tasksIn(consoleId: string, personas: readonly string[], menuOnly = false, screens: readonly DsScreen[] = DS_SCREENS): DsPersonaTask[] {
  return screens
    .filter((s) => s.console === consoleId)
    .map((s) => taskOn(s, personas))
    .filter((t): t is DsPersonaTask => !!t && (!menuOnly || inMenu(t)));
}

export function screenById(screenId: string): DsScreen | undefined {
  return DS_SCREENS.find((s) => s.screenId === screenId);
}

/** The screen's address: its console's route plus the screen id in lower case. */
export function screenRoute(screen: DsScreen): string {
  const area = DS_CONSOLE_AREAS.find((a) => a.console === screen.console);
  return `${area?.route ?? ''}/${screen.screenId.toLowerCase()}`;
}

/** The area capabilities a persona's menu implies: Home for everyone, plus each console holding a Work or Review screen. */
export function areaCapabilitiesFor(persona: string, screens: readonly DsScreen[] = DS_SCREENS): DsAreaCapability[] {
  const caps: DsAreaCapability[] = ['area.home'];
  for (const area of DS_CONSOLE_AREAS) {
    if (screens.some((s) => s.console === area.console && inMenu(taskOn(s, [persona])))) caps.push(area.capability);
  }
  return caps;
}
