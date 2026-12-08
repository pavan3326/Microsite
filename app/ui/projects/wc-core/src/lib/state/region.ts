import { DestroyRef, Signal, computed, effect, inject, signal, untracked } from '@angular/core';
import { Observable, Subscription, firstValueFrom } from 'rxjs';
import { ApiError } from '../http/api-error';
import { Params } from '@angular/router';
import { WcListQueryDefaults, WcListQueryState, clearedListParams, injectListQuery, toApiParams } from './list-query';

/**
 * THE shared page-region and URL-bound-list helpers for every eMACH / WealthConnect portal.
 *
 * WealthConnect grew one copy of this per area — `Region<T>` (client-record/portfolio/shared/serve.ts),
 * `AdviceList<T>` (advice-work/shared/advice-list.ts), `financial-plan/data/list-store.ts` and `plan-kit.ts` —
 * and the handover logged the duplication as debt (WCUI_APPROACH_BRIEF section 1.5: "promote into @wc/core
 * from day one"). This file is that promotion: feature code uses these two classes and does not write its own.
 *
 * - `WcRegion<T>` — one independently loading page region (a tile, a panel, a record header). Catalogue 0.6
 *   standard states: loading skeleton, error with a support reference, and "data already loaded stays and is
 *   marked not refreshed" (`stale`). Pure class (no `inject`), so it works in a component, a store or a test.
 * - `injectListRegion<T>()` — a list whose search, filters, sort and page live in the URL (catalogue 0.7,
 *   04 LT-03 / NV-03), built on `injectListQuery` + `toApiParams`. Refetches on every URL change (cancelling the
 *   request in flight) and maps to the `wc-data-table` states. Call it in an injection context.
 *
 * Usage on a desk page:
 *
 * ```ts
 * @Component({ ... })
 * export class PmsHoldingsPage {
 *   private readonly api = inject(PmsDeskApi);
 *   readonly summary = new WcRegion(() => this.api.strategySummary(this.iaId()), {
 *     asAt: (s) => s.asAt,
 *   });
 *   readonly list = injectListRegion({
 *     defaults: { sort: ['-marketValue'], filterKeys: ['status'] },
 *     fetch: (params) => this.api.holdings(this.iaId(), params),
 *   });
 *   constructor() { void this.summary.load(); }
 * }
 * ```
 *
 * ```html
 * <wc-data-table [rows]="list.rows()" [total]="list.total()" [state]="list.state()"
 *   [sort]="list.sort()" (sortChange)="list.setSort($event)"
 *   [page]="list.pageModel()" (pageChange)="list.setPage($event)"
 *   [errorReference]="list.reference()" (retry)="list.reload()" (clearFilters)="list.clearFilters()" ... />
 * ```
 */

/** The short support reference shown with a system error (04 ER-09): `XXXX-XXXX` from the correlation id, '' if none. */
export function errorReference(err: unknown): string {
  const id = err instanceof ApiError ? err.correlationId : null;
  const compact = (id ?? '').replace(/[^0-9a-z]/gi, '').slice(0, 8).toUpperCase();
  return compact.length === 8 ? `${compact.slice(0, 4)}-${compact.slice(4)}` : compact;
}

// ------------------------------------------------------------------ one page region

export type WcRegionState = 'loading' | 'ready' | 'empty' | 'error';

export interface WcRegionOptions<T> {
  /** The loaded value counts as empty (state 'empty' rather than 'ready'). */
  readonly isEmpty?: (value: T) => boolean;
  /** The as-at date the value carries (catalogue 0.6 "As-at": the last signed-off value-series date). */
  readonly asAt?: (value: T) => string | null;
}

/**
 * One independently loading region (04 LD-02, ER-08). Keeps the previous data while refreshing and after a
 * failed refresh (LD-04): `state` is 'error' only when there is nothing to show; otherwise it stays
 * 'ready' / 'empty' and `stale` turns true so the page can mark the region "not refreshed".
 */
export class WcRegion<T> {
  private readonly _data = signal<T | null>(null);
  private readonly _loaded = signal(false);
  private readonly _state = signal<WcRegionState>('loading');
  private readonly _refreshing = signal(false);
  private readonly _error = signal<unknown>(null);
  private seq = 0;

  /** The last successfully loaded value (null until the first load). */
  readonly data: Signal<T | null> = this._data.asReadonly();
  readonly state: Signal<WcRegionState> = this._state.asReadonly();
  /** A reload is in flight while data is already shown. */
  readonly refreshing: Signal<boolean> = this._refreshing.asReadonly();
  /** The latest load's error; null after a successful load. */
  readonly error: Signal<unknown> = this._error.asReadonly();
  readonly reference = computed(() => errorReference(this._error()));
  readonly asAt = computed(() => {
    const opts = this.opts;
    return this._loaded() && opts.asAt ? opts.asAt(this._data() as T) : null;
  });
  /** Data is shown but the latest load failed (catalogue 0.6: "data already loaded stays and is marked not refreshed"). */
  readonly stale = computed(() => this._loaded() && this._error() !== null);

  constructor(
    private readonly loader: () => Observable<T>,
    private readonly opts: WcRegionOptions<T> = {},
  ) {}

  /** Load (or reload). A response that arrives after a newer load started is dropped. */
  async load(): Promise<void> {
    const seq = ++this.seq;
    if (this._loaded()) {
      this._refreshing.set(true);
    } else {
      this._state.set('loading');
    }
    try {
      const value = await firstValueFrom(this.loader());
      if (seq !== this.seq) return;
      this.apply(value);
    } catch (e) {
      if (seq !== this.seq) return;
      this._error.set(e);
      if (!this._loaded()) this._state.set('error');
    } finally {
      if (seq === this.seq) this._refreshing.set(false);
    }
  }

  /** Replace the value locally (e.g. with the resource an action returned). Supersedes any load in flight. */
  set(value: T): void {
    this.seq++;
    this._refreshing.set(false);
    this.apply(value);
  }

  private apply(value: T): void {
    this._data.set(value);
    this._loaded.set(true);
    this._error.set(null);
    this._state.set(this.opts.isEmpty?.(value) ? 'empty' : 'ready');
  }
}

// ------------------------------------------------------------------ a URL-bound list

/** The `wc-data-table` states (same strings as `WcTableState`; wc-core does not import @wc/ui). */
export type WcListState = 'loading' | 'refreshing' | 'empty' | 'no-results' | 'error' | 'ready';

/** One page of a list response (the shape of @wc/api `Page<T>`; wc-core does not import @wc/api). */
export interface WcPageLike<T> {
  readonly items: readonly T[];
  readonly page: number;
  readonly size: number;
  readonly total: number;
  readonly asAt?: string;
}

export interface WcListRegionConfig<T> {
  /** List defaults: sort, size, default filters, and the query keys the list owns as filters. */
  readonly defaults: WcListQueryDefaults;
  /** One page for the API params (`toApiParams` of the URL state: page, size, q, sort, filters). */
  readonly fetch: (params: Record<string, string>) => Observable<WcPageLike<T>>;
  /** When false the list waits (e.g. until the investment approach id is known). Read reactively. */
  readonly ready?: () => boolean;
  /**
   * URL key prefix for a second URL-bound list on the page (CR-STR-01): `s` → `sq`, `ssort`, `spage`, `ssize`,
   * `s<filter>`. Same as `defaults.prefix`; this one wins when both are given.
   */
  readonly prefix?: string;
}

export interface WcListSort {
  readonly active: string;
  readonly direction: 'asc' | 'desc';
}

export interface WcListPageModel {
  readonly index: number;
  readonly size: number;
}

/**
 * A URL-bound list (catalogue 0.7, 04 NV-03). Create with `injectListRegion()` in an injection context.
 * After a failed refresh the previous page stays (`stale` = true) and `state` keeps describing it; 'error'
 * is shown only when nothing has loaded yet.
 */
export class WcListRegion<T> {
  readonly query: WcListQueryState;
  private readonly _page = signal<WcPageLike<T> | null>(null);
  private readonly _error = signal<unknown>(null);
  private readonly loading = signal(true);
  private readonly tick = signal(0);
  private sub: Subscription | null = null;

  /** The last loaded page (null until the first response). */
  readonly page: Signal<WcPageLike<T> | null> = this._page.asReadonly();
  readonly error: Signal<unknown> = this._error.asReadonly();
  readonly reference = computed(() => errorReference(this._error()));
  readonly rows = computed<T[]>(() => [...(this._page()?.items ?? [])]);
  readonly total = computed(() => this._page()?.total ?? 0);
  readonly asAt = computed(() => this._page()?.asAt ?? null);
  /** A page is shown but the latest request failed. */
  readonly stale = computed(() => this._page() !== null && this._error() !== null);

  /** Search (2+ characters) or filters differ from the list's defaults. */
  readonly modified: Signal<boolean>;
  readonly state: Signal<WcListState>;
  /** The first sort key as the table's sort model. */
  readonly sort: Signal<WcListSort | null>;
  /** The table's zero-based page model. */
  readonly pageModel: Signal<WcListPageModel>;

  private readonly defaults: WcListQueryDefaults;

  constructor(private readonly cfg: WcListRegionConfig<T>) {
    const defaults: WcListQueryDefaults = cfg.prefix !== undefined ? { ...cfg.defaults, prefix: cfg.prefix } : cfg.defaults;
    this.defaults = defaults;
    this.query = injectListQuery(defaults);

    this.modified = computed(() => {
      const q = this.query.query();
      if (q.q.trim().length >= 2) return true;
      const base = defaults.filters ?? {};
      const keys = new Set([...Object.keys(base), ...Object.keys(q.filters)]);
      return [...keys].some((k) => (q.filters[k] ?? []).join(',') !== (base[k] ?? []).join(','));
    });
    this.state = computed<WcListState>(() => {
      const page = this._page();
      if (!page) return this._error() !== null ? 'error' : 'loading';
      if (this.loading()) return 'refreshing';
      if (page.total === 0) return this.modified() ? 'no-results' : 'empty';
      return 'ready';
    });
    this.sort = computed<WcListSort | null>(() => {
      const key = this.query.query().sort[0];
      if (!key) return null;
      return key.startsWith('-') ? { active: key.slice(1), direction: 'desc' } : { active: key, direction: 'asc' };
    });
    this.pageModel = computed<WcListPageModel>(() => ({ index: this.query.query().page - 1, size: this.query.query().size }));

    inject(DestroyRef).onDestroy(() => this.sub?.unsubscribe());

    // The request, by value: the list fetches again only when what it would send changes (or on Try again, or when
    // `ready` turns true) — never because the URL moved for someone else.
    const request = computed(() => toApiParams(this.query.query()), { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) });
    effect(() => {
      const params = request();
      this.tick();
      if (!(cfg.ready?.() ?? true)) return;
      // Built here, in the tracked context: whatever signal `fetch` reads to build its request (a tab, an as-at date,
      // a strategy id) is an input of the list too, so the list follows it without the page having to say so twice.
      const source = cfg.fetch(params);
      untracked(() => this.run(source));
    });
  }

  /** Fetch the current URL state again (Try again). */
  reload(): void {
    this.tick.update((n) => n + 1);
  }

  setSort(s: WcListSort | null): void {
    void this.query.update({ sort: s ? [s.direction === 'desc' ? `-${s.active}` : s.active] : (this.cfg.defaults.sort ?? []) });
  }

  setPage(p: WcListPageModel): void {
    void this.query.update({ page: p.index + 1, size: p.size });
  }

  search(q: string): void {
    void this.query.update({ q });
  }

  setFilter(key: string, values: readonly string[]): void {
    void this.query.update({ filters: { ...this.query.query().filters, [key]: [...values] } });
  }

  /** Replace every filter at once (page back to 1). */
  setFilters(filters: Readonly<Record<string, readonly string[]>>): void {
    void this.query.update({ filters });
  }

  /** Clear search and filters back to the list's default filters; keeps sort and size. */
  clearFilters(): void {
    void this.query.clearFilters();
  }

  /** This list's URL keys (with its prefix) set to null, to merge into a navigation that resets the list. */
  clearedParams(): Params {
    return clearedListParams(this.defaults);
  }

  private run(source: Observable<WcPageLike<T>>): void {
    this.sub?.unsubscribe();
    this.loading.set(true);
    this.sub = source.subscribe({
      next: (p) => {
        this._page.set(p);
        this._error.set(null);
        this.loading.set(false);
      },
      error: (e: unknown) => {
        this._error.set(e ?? new Error());
        this.loading.set(false);
      },
    });
  }
}

/**
 * Binds a list to the URL and to its fetch. Call in a component or store constructor (injection context).
 *
 *   readonly list = injectListRegion({ defaults: { sort: ['-marketValue'], filterKeys: ['status'] }, fetch: (p) => api.holdings(p) });
 */
export function injectListRegion<T>(cfg: WcListRegionConfig<T>): WcListRegion<T> {
  return new WcListRegion<T>(cfg);
}
