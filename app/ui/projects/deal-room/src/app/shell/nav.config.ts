import { LucideFileText, LucideHouse, LucideLayoutGrid, LucideMessagesSquare, LucideServer } from '@lucide/angular';
import { WcNavItem } from '@wc/ui/lib/shell';
import { DrCapability } from '../core/capabilities';
import { DR_AREAS, screenRoute, tasksIn } from '../core/consoles';

const ICONS: Record<string, WcNavItem['icon']> = {
  home: LucideHouse,
  fit: LucideLayoutGrid,
  technical: LucideServer,
  proposal: LucideFileText,
  conversation: LucideMessagesSquare,
};

/** The rail areas in fixed order (the house NavArea shape). */
export const NAV_AREAS = DR_AREAS.map((a) => ({
  id: a.id,
  label: `nav.area.${a.id}`,
  shortLabel: `nav.areaShort.${a.id}`,
  icon: ICONS[a.id],
  shortcutKey: a.shortcutKey,
  anyOf: [a.capability] as readonly DrCapability[],
  prefix: a.route,
  route: a.route,
}));

/** The guest's areas; a section's entries are the pages they work in (Read pages open from the room's page). */
export function buildNav(can: (c: DrCapability) => boolean, personas: readonly string[], short = false): WcNavItem[] {
  return DR_AREAS.filter((a) => can(a.capability)).map((a) => {
    const views = a.id === 'home' || short ? [] : tasksIn(a, personas, true);
    return {
      id: a.id,
      label: short ? `nav.areaShort.${a.id}` : `nav.area.${a.id}`,
      icon: ICONS[a.id],
      route: a.route,
      shortcutKey: a.shortcutKey,
      matchPrefixes: [a.route],
      children: views.map((t) => ({ id: t.screenId, label: t.title, route: screenRoute(t.screenId) })),
    };
  });
}

export function buildPhoneNav(nav: readonly WcNavItem[]): { bar: WcNavItem[]; more: WcNavItem[] } {
  const bar = nav.slice(0, 4).map((a) => ({ ...a, label: NAV_AREAS.find((n) => n.id === a.id)?.shortLabel ?? a.label, children: [] }));
  return { bar, more: nav.slice(4) };
}
