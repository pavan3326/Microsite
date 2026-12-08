import { Signal, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap, Params, Router, convertToParamMap } from '@angular/router';

/** Sort key: `field` ascending, `-field` descending (Engineering Guide §5 "Lists"). */
export type WcSortKey = string;

/**
 * The complete state of a list, held in the URL so a deep link and browser Back restore it
 * (01 §8 "Deep links", catalogue §0.7, 04 NV-03).
 */
export interface WcListQuery {
  readonly q: string;
  readonly sort: readonly WcSortKey[];
  readonly page: number;
  readonly size: number;
  /** Filter name → selected values (multi-select filters repeat the parameter). */
  readonly filters: Readonly<Record<string, readonly string[]>>;
  /** Saved view id, if one is applied. */
  readonly view: string | null;
}

export const WC_PAGE_SIZES = [25, 50, 100] as const;

export interface WcListQueryDefaults {
  readonly q?: string;
  readonly sort?: readonly WcSortKey[];
  readonly page?: number;
  readonly size?: number;
  readonly filters?: Readonly<Record<string, readonly string[]>>;
  readonly view?: string | null;
  /** Query parameters this list owns as filters. Anything else in the URL is left alone. */
  readonly filterKeys?: readonly string[];
  /**
   * URL key prefix (PMS 7 Oct 2026, CR-STR-01) so two URL-bound lists live on one page: prefix `s` writes `sq`,
   * `ssort`, `spage`, `ssize`, `sview` and each filter as `s<filter>` (`ssector`). The query object, its defaults
   * and `toApiParams` keep the plain names. A prefixed list's filters are its `filterKeys` (else its default filters'
   * keys); other prefixed-looking keys are ignored. Omitted: today's unprefixed keys.
   */
  readonly prefix?: string;
}

const RESERVED = new Set(['q', 'sort', 'page', 'size', 'view']);

export function defaultListQuery(defaults: WcListQueryDefaults = {}): WcListQuery {
  return {
    q: defaults.q ?? '',
    sort: defaults.sort ?? [],
    page: defaults.page ?? 1,
    size: defaults.size ?? 25,
    filters: defaults.filters ?? {},
    view: defaults.view ?? null,
  };
}

/** URL → state. Unknown or malformed values fall back to the defaults. */
export function parseListQuery(all: ParamMap, defaults: WcListQueryDefaults = {}): WcListQuery {
  const params = ownParams(all, defaults.prefix);
  const base = defaultListQuery(defaults);
  const page = Number.parseInt(params.get('page') ?? '', 10);
  const size = Number.parseInt(params.get('size') ?? '', 10);
  const sortRaw = params.get('sort');
  const filters: Record<string, readonly string[]> = { ...base.filters };
  // With a prefix, unknown keys are never guessed as filters (`status` is not `s` + `tatus`): the list's filters are
  // its `filterKeys`, else the keys of its default filters.
  const filterKeys =
    defaults.filterKeys ?? (defaults.prefix ? Object.keys(defaults.filters ?? {}) : params.keys.filter((k) => !RESERVED.has(k)));
  for (const key of filterKeys) {
    if (params.has(key)) {
      const values = params
        .getAll(key)
        .flatMap((v) => v.split(','))
        .map((v) => v.trim())
        .filter((v) => v.length > 0);
      filters[key] = values;
    }
  }
  return {
    q: params.get('q') ?? base.q,
    sort: sortRaw !== null ? sortRaw.split(',').filter((s) => s.length > 0) : base.sort,
    page: Number.isFinite(page) && page >= 1 ? page : base.page,
    size: (WC_PAGE_SIZES as readonly number[]).includes(size) ? size : base.size,
    filters,
    view: params.get('view') ?? base.view,
  };
}

/**
 * State → query params. Values equal to the default are written as `null`, which removes them
 * from the URL, so a list at its defaults has a clean address. A filter with a default that the user
 * has emptied is written as an empty parameter (`?bucket=`), which `parseListQuery` reads as "no
 * values", so the default does not come back (CR-F1-12).
 */
export function serializeListQuery(query: WcListQuery, defaults: WcListQueryDefaults = {}): Params {
  const base = defaultListQuery(defaults);
  const out: Params = {
    q: query.q && query.q !== base.q ? query.q : null,
    sort: sameList(query.sort, base.sort) ? null : query.sort.join(','),
    page: query.page !== base.page ? query.page : null,
    size: query.size !== base.size ? query.size : null,
    view: query.view !== base.view ? query.view : null,
  };
  const keys = new Set([...Object.keys(base.filters), ...Object.keys(query.filters), ...(defaults.filterKeys ?? [])]);
  for (const key of keys) {
    const value = query.filters[key] ?? [];
    const baseValue = base.filters[key] ?? [];
    out[key] = sameList(value, baseValue) ? null : value.length ? value.join(',') : baseValue.length ? '' : null;
  }
  const prefix = defaults.prefix ?? '';
  return prefix ? Object.fromEntries(Object.entries(out).map(([k, v]) => [prefix + k, v])) : out;
}

/** The URL keys a list owns (prefixed), each set to null: merge into a navigation to clear the list's state. */
export function clearedListParams(defaults: WcListQueryDefaults = {}): Params {
  const prefix = defaults.prefix ?? '';
  const keys = [...RESERVED, ...Object.keys(defaults.filters ?? {}), ...(defaults.filterKeys ?? [])];
  return Object.fromEntries([...new Set(keys)].map((k) => [prefix + k, null]));
}

/** With a prefix, only the keys that carry it, with the prefix removed; without one, the map as given. */
function ownParams(params: ParamMap, prefix: string | undefined): ParamMap {
  if (!prefix) return params;
  const own: Params = {};
  for (const key of params.keys) {
    if (key.startsWith(prefix) && key.length > prefix.length) own[key.slice(prefix.length)] = params.getAll(key);
  }
  return convertToParamMap(own);
}

/** State → API query string parameters (`?q=&sort=&page=&size=&<filter>=`). */
export function toApiParams(query: WcListQuery): Record<string, string> {
  const out: Record<string, string> = { page: String(query.page), size: String(query.size) };
  if (query.q.trim().length >= 2) out['q'] = query.q.trim();
  if (query.sort.length) out['sort'] = query.sort.join(',');
  for (const [key, values] of Object.entries(query.filters)) {
    if (values.length) out[key] = values.join(',');
  }
  return out;
}

/** Two list states that read the same: every own key equal (filters compared key by key, order of keys ignored). */
export function sameListQuery(a: WcListQuery, b: WcListQuery): boolean {
  if (a.q !== b.q || a.page !== b.page || a.size !== b.size || a.view !== b.view || !sameList(a.sort, b.sort)) return false;
  const keys = new Set([...Object.keys(a.filters), ...Object.keys(b.filters)]);
  return [...keys].every((k) => a.filters[k] !== undefined && b.filters[k] !== undefined && sameList(a.filters[k], b.filters[k]));
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

export interface WcListQueryState {
  /** The current list state, parsed from the URL. */
  readonly query: Signal<WcListQuery>;
  /** Merge a change. Search, filter, sort and size changes reset to page 1. Replaces the history entry (04 NV-03). */
  update(patch: Partial<WcListQuery>): Promise<boolean>;
  /** Clear search and filters, keep sort and size. */
  clearFilters(): Promise<boolean>;
  /** Back to the list's defaults. */
  reset(): Promise<boolean>;
}

/**
 * Binds a list to the URL. Call in a component or store constructor (injection context).
 *
 *   readonly list = injectListQuery({ sort: ['bucket', '-severity'], filterKeys: ['severity', 'bucket'] });
 *   readonly params = computed(() => toApiParams(this.list.query()));
 */
export function injectListQuery(defaults: WcListQueryDefaults = {}): WcListQueryState {
  const route = inject(ActivatedRoute);
  const router = inject(Router);
  const paramMap = toSignal(route.queryParamMap, { initialValue: route.snapshot.queryParamMap });
  // Value equality: the map is a new object on every navigation, and the parsed state a new object with it. Without
  // this, a parameter the list does not own (`sel`, `panel`, a drawer's `dq`) would wake everything that reads the
  // list's state — and `WcListRegion` would fetch the page again (13 Oct 2026: selecting a row reloaded the list).
  const query = computed(() => parseListQuery(paramMap(), defaults), { equal: sameListQuery });

  const navigate = (next: WcListQuery) =>
    router.navigate([], {
      relativeTo: route,
      queryParams: serializeListQuery(next, defaults),
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });

  // A change not yet in the URL. Two changes in one turn (the table sets a sort and resets the page together) each
  // start a navigation, and the second supersedes the first: built on the URL alone, it would drop the first change
  // (13 Oct 2026: a header click sorted nothing). Each change therefore builds on the one before it.
  let pending: WcListQuery | null = null;
  const go = (next: WcListQuery) => {
    pending = next;
    return navigate(next).finally(() => {
      if (pending === next) pending = null;
    });
  };

  return {
    query,
    update(patch) {
      const current = pending ?? query();
      const resetsPage =
        patch.q !== undefined || patch.filters !== undefined || patch.sort !== undefined || patch.size !== undefined;
      const next: WcListQuery = {
        ...current,
        ...patch,
        page: patch.page ?? (resetsPage ? 1 : current.page),
      };
      return go(next);
    },
    clearFilters() {
      const current = pending ?? query();
      return go({ ...current, q: '', filters: defaultListQuery(defaults).filters, page: 1, view: null });
    },
    reset() {
      return go(defaultListQuery(defaults));
    },
  };
}
