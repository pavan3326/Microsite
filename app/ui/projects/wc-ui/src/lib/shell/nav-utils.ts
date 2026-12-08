import { WcNavItem } from './shell.models';

function pathOf(url: string): string {
  const cut = url.search(/[?#]/);
  return cut >= 0 ? url.slice(0, cut) : url;
}

function matches(path: string, prefix: string): boolean {
  const p = pathOf(prefix);
  return path === p || path.startsWith(p.endsWith('/') ? p : p + '/');
}

/** Score of how well an item matches the URL (longest prefix wins); 0 = no match. */
export function navMatchScore(item: WcNavItem, url: string): number {
  const path = pathOf(url);
  const prefixes = [item.route, ...(item.matchPrefixes ?? [])];
  return Math.max(0, ...prefixes.filter((p) => matches(path, p)).map((p) => pathOf(p).length));
}

/** The L1 area that owns the URL. */
export function activeArea(items: readonly WcNavItem[], url: string): WcNavItem | null {
  let best: WcNavItem | null = null;
  let score = 0;
  for (const item of items) {
    const s = Math.max(navMatchScore(item, url), ...(item.children ?? []).map((c) => navMatchScore(c, url)));
    if (s > score) {
      best = item;
      score = s;
    }
  }
  return best;
}

/** The current L2 section within an area: the child with the longest matching prefix. */
export function activeSection(area: WcNavItem | null, url: string): WcNavItem | null {
  if (!area?.children?.length) return null;
  let best: WcNavItem | null = null;
  let score = 0;
  for (const child of area.children) {
    const s = navMatchScore(child, url);
    if (s > score) {
      best = child;
      score = s;
    }
  }
  return best;
}

/**
 * Text of a rail / drawer count badge (catalogue PMS-DSK-00): counts above 99 read "99+"; 0, null or
 * undefined show no badge (empty string). The accessible name keeps the real count.
 */
export function wcBadgeText(count: number | null | undefined): string {
  if (count === null || count === undefined || !Number.isFinite(count) || count <= 0) return '';
  return count > 99 ? '99+' : String(Math.trunc(count));
}
