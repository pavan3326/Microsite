import {
  LucideUsersRound,
  LucideBriefcase,
  LucideClipboardList,
  LucideFlaskConical,
  LucideGauge,
  LucideGraduationCap,
  LucideHandshake,
  LucideHouse,
  LucideLibrary,
  LucidePenTool,
  LucideSettings,
} from '@lucide/angular';
import { WcNavItem } from '@wc/ui/lib/shell';
import { DsCapability } from '../core/capabilities';
import { DS_CONSOLE_AREAS, screenById, screenRoute, tasksIn } from '../core/consoles';

/** A rail area (the house NavArea shape, without views or badges until an area has screens). */
export interface NavArea {
  readonly id: string;
  readonly label: string;
  /** The phone bar's label. */
  readonly shortLabel: string;
  readonly icon: WcNavItem['icon'];
  readonly shortcutKey: string;
  readonly anyOf: readonly DsCapability[];
  /** Route prefix that lights the area. */
  readonly prefix: string;
  readonly route: string;
  /** The console behind the area; Home has none. */
  readonly console: string | null;
}

const ICONS: Record<string, WcNavItem['icon']> = {
  seller: LucideBriefcase,
  studio: LucidePenTool,
  presales: LucideClipboardList,
  desk: LucideHandshake,
  leadership: LucideGauge,
  sandbox: LucideFlaskConical,
  knowledge: LucideLibrary,
  enablement: LucideGraduationCap,
  partner: LucideUsersRound,
  admin: LucideSettings,
};

/** The rail, in fixed order: Home, then the consoles. Each is shown only to a person holding its `area.*` capability. */
export const NAV_AREAS: readonly NavArea[] = [
  { id: 'home', label: 'nav.area.home', shortLabel: 'nav.areaShort.home', icon: LucideHouse, shortcutKey: 'h', anyOf: ['area.home'], prefix: '/home', route: '/home', console: null },
  ...DS_CONSOLE_AREAS.map((a) => ({
    id: a.id,
    label: `nav.area.${a.id}`,
    shortLabel: `nav.areaShort.${a.id}`,
    icon: ICONS[a.id],
    shortcutKey: a.shortcutKey,
    anyOf: [a.capability],
    prefix: a.route,
    route: a.route,
    console: a.console,
  })),
];

type Can = (c: DsCapability) => boolean;

/**
 * The person's areas, entitlement-filtered. A console's sections are the screens the person works or reviews there
 * (scope pack menu rule); Read screens stay out of the menu. `short` gives the phone bottom bar's labels.
 */
export function buildNav(can: Can, personas: readonly string[], short = false): WcNavItem[] {
  return NAV_AREAS.filter((a) => a.anyOf.some(can)).map((a) => {
    const views = a.console && !short ? tasksIn(a.console, personas, true) : [];
    return {
      id: a.id,
      label: short ? a.shortLabel : a.label,
      icon: a.icon,
      route: a.route,
      shortcutKey: a.shortcutKey,
      matchPrefixes: [a.prefix],
      children: views.map((t) => ({ id: t.screenId, label: t.title, route: screenRoute(screenById(t.screenId)!) })),
    };
  });
}

/** The phone bar (first four areas in rail order, short labels) and the areas behind More. */
export function buildPhoneNav(nav: readonly WcNavItem[]): { bar: WcNavItem[]; more: WcNavItem[] } {
  const bar = nav.slice(0, 4).map((a) => ({ ...a, label: NAV_AREAS.find((n) => n.id === a.id)?.shortLabel ?? a.label, children: [] }));
  return { bar, more: nav.slice(4) };
}
