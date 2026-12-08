import { WcTranslate, wcFallbackTranslate } from '../format/format';
import { wcMarket } from '../format/market';
import { isWcTextKey } from '../core/text';
import { InjectionToken, Signal, TemplateRef } from '@angular/core';

/**
 * What a table tells the content projected into it (its toolbar): whether its rows are still loading.
 * Ported from WealthConnect LS-04 (D-014): a loading list shows no count, never "0 orders" over skeleton rows.
 */
export interface WcTableContext {
  readonly loadingNow: Signal<boolean>;
  /** Fix wave 7: the table's singular noun, so a toolbar inside it says "1 item", not "1 items". */
  readonly nounOne?: Signal<string>;
}
export const WC_TABLE_CONTEXT = new InjectionToken<WcTableContext>('WC_TABLE_CONTEXT');

export type WcColumnType =
  | 'text'
  | 'identifier'
  | 'link'
  | 'money'
  | 'number'
  | 'percent'
  | 'date'
  | 'status'
  | 'severity'
  | 'custom';

/** Where a column shows in the phone card layout (RS-04). */
export type WcColumnPriority = 'title' | 'key' | 'status' | 'meta' | 'none';

export interface WcColumn<T> {
  id: string;
  header: string;
  type: WcColumnType;
  /**
   * The cell value. `money` columns take a number (major units), the contract's `Money` (`{ amount, currency }`)
   * or its 2-dp decimal string, formatted exactly from the string (CR-T2); `percent` columns take a number.
   */
  value: (row: T) => unknown;
  /** Value used for sorting when it differs from `value` (e.g. severity ordinal). */
  sortValue?: (row: T) => unknown;
  sortable?: boolean;
  /** Router link for `link` columns (the identity column is the row's one real link, LT-11). */
  link?: (row: T) => string | null;
  hideable?: boolean;
  defaultHidden?: boolean;
  width?: string;
  cell?: TemplateRef<{ $implicit: T }>;
  priority?: WcColumnPriority;
  /** Stays pinned on the left when the table scrolls sideways (the first column always is; e.g. a pivot's row headers). */
  sticky?: boolean;
  /**
   * Overflow priority (04 RS-13): when the container is too narrow the table hides the column with the
   * HIGHEST number first and shows it in the row's expandable detail. Omit = never hidden by fit.
   */
  hidePriority?: number;
  /** Minimum width in px; defaults by type so dates and money never clip (e.g. 29 Sep 2026, £2,840,500.00, ₹2,84,05,000.00). */
  minWidth?: number;
  /** Decimal places for number / percent columns. */
  decimals?: number;
  /** Money columns: negative values are adverse (error colour) - FD-05. */
  adverse?: boolean;
  /** Change columns carry an explicit + on positive values (FD-04): money and percent columns (CR-PERF-02). */
  signed?: boolean;
  /**
   * `percent` columns: `pp` renders percentage points (`+2.40 pp`, FD-12) instead of `%`. The column stays numeric
   * (right-aligned, sorted by value). CR-PERF-02.
   */
  unit?: 'pp';
  /**
   * Cell alignment. `end` right-aligns (with tabular figures) a column whose values arrive pre-formatted as text —
   * "₹145 Cr", "+6.00% (4 months)" (CR-TODAY-06); `start` left-aligns a numeric type. Omit = by type.
   */
  align?: 'start' | 'end';
  /** `money` columns: whole rupees / pounds in the cells (N9 — lists show whole units; CR-DEP-S6-11, CR-STR-24). Totals keep the minor unit. */
  whole?: boolean;
  internalOnly?: boolean;
}

/** The column facts the toolbar and column chooser need (any WcColumn<T> satisfies it). */
export interface WcColumnInfo {
  id: string;
  header: string;
  hideable?: boolean;
  defaultHidden?: boolean;
  sortable?: boolean;
}

export type WcSortDirection = 'asc' | 'desc';

export interface WcSort {
  active: string;
  direction: WcSortDirection;
}

export interface WcPage {
  index: number;
  size: number;
}

/**
 * Totals (footer) row of `wc-data-table` (03 B6.1, 04 LT-20; PM desk catalogue 0.7): holdings roll-up,
 * allocation, cash, fee batch, cost lots.
 */
export interface WcTableFooter {
  /** "Total of 12 securities" — text or a text key; shown in the first visible column. */
  readonly label: string;
  /** Column id -> total, formatted by that column's type (money: number or 2-dp decimal string; number; percent; text). Columns absent show nothing. */
  readonly values: Readonly<Record<string, unknown>>;
  /** Wave 10: money columns whose total prints in whole rupees like their rows (N9); the default keeps paise (Merge B). */
  readonly wholeColumns?: readonly string[];
}

/**
 * A row's group (`wc-data-table` `groupBy`; ported from WealthConnect, UX review 6 Oct 2026). Rows arrive ordered by
 * group; the count is the group's whole-result total when the server knows it (the page may hold only part of it).
 */
export interface WcRowGroup {
  id: string;
  /** Display text (already translated) or a text key. */
  label: string;
  count?: number | null;
  tone?: 'error' | 'warning' | 'neutral';
}

/**
 * How the inline row action is styled (PMS N5, ruling 4). `tertiary` (default): the library's quiet button on every row.
 * `next-action`: the row's next action as a visible button — the first row on the page whose action is enabled is
 * primary, every other row secondary (the outlined `ghost` button).
 */
export type WcInlineActionStyle = 'tertiary' | 'next-action';

/** A fact constant for every row of the list (N7): its column and the value the page states once in its header. */
export interface WcConstantFact {
  readonly columnId: string;
  readonly value: unknown;
}

/**
 * The constant-column rule (N7, D-009 ruling 8). A column whose value is the same on every row says nothing per row:
 * the list states it once (header, filter chip, group heading) and hides the column. Returns the columns to hide and
 * the facts to state:
 * - `constant` — same non-empty value on every row (needs at least `minRows` rows, default 2, so a one-row list
 *   keeps its columns);
 * - `groupOf` — a column whose value equals its row's group label on every row (a status chip repeating its group
 *   heading) is hidden too; the heading already says it;
 * - `filters` — column id → the value an active filter pins it to (the chip already says it).
 * Columns with `hideable: false` (the identity column) are never hidden.
 */
export function wcConstantColumns<T>(
  columns: readonly WcColumn<T>[],
  rows: readonly T[],
  opts: { groupOf?: (row: T) => WcRowGroup | null; filters?: Readonly<Record<string, unknown>>; minRows?: number } = {},
): { hide: string[]; facts: WcConstantFact[] } {
  const hide: string[] = [];
  const facts: WcConstantFact[] = [];
  const key = (v: unknown) => (wcIsMoneyLike(v) ? `${v.amount}|${v.currency ?? ''}` : typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v));
  const empty = (v: unknown) => v === null || v === undefined || v === '';
  for (const c of columns) {
    if (c.hideable === false) {
      continue;
    }
    const values = rows.map((r) => c.value(r));
    const pinned = opts.filters?.[c.id];
    if (!empty(pinned) && values.length && values.every((v) => key(v) === key(pinned))) {
      hide.push(c.id);
      continue;
    }
    if (opts.groupOf && values.length && rows.every((r, i) => {
      const g = opts.groupOf!(r);
      return !!g && !empty(values[i]) && key(values[i]).toLowerCase() === g.label.toLowerCase();
    })) {
      hide.push(c.id);
      continue;
    }
    if (values.length >= (opts.minRows ?? 2) && !empty(values[0]) && values.every((v) => key(v) === key(values[0]))) {
      hide.push(c.id);
      facts.push({ columnId: c.id, value: values[0] });
    }
  }
  return { hide, facts };
}

export type WcTableState = 'loading' | 'ready' | 'refreshing' | 'empty' | 'no-results' | 'error';

/** Default minimum widths by type (cell padding included) - figures and dates never wrap or clip. */
export const WC_COLUMN_MIN_WIDTH: Record<WcColumnType, number> = {
  text: 140,
  identifier: 120,
  link: 200,
  money: 150,
  number: 110,
  percent: 100,
  date: 128,
  status: 150,
  severity: 120,
  custom: 140,
};

/** Right-aligned column types (numeric alignment, LT-15). */
export function wcIsNumericColumn(type: WcColumnType): boolean {
  return type === 'money' || type === 'number' || type === 'percent';
}

/** A contract `Money` (`{ amount: '1250.00', currency: 'INR' }`), as a money column's value may be (CR-T2). */
export function wcIsMoneyLike(v: unknown): v is { amount: string; currency?: string } {
  return typeof v === 'object' && v !== null && typeof (v as { amount?: unknown }).amount === 'string';
}

function normalise(v: unknown, numeric = false): number | string | null {
  if (v === null || v === undefined || v === '') {
    return null;
  }
  // Money values sort by amount (order only; display is formatted exactly from the string).
  if (wcIsMoneyLike(v)) {
    return normalise(v.amount, true);
  }
  if (numeric && typeof v === 'string' && /^\s*[+-]?\d+(\.\d+)?\s*$/.test(v)) {
    return Number(v);
  }
  if (v instanceof Date) {
    return v.getTime();
  }
  if (typeof v === 'number') {
    return Number.isNaN(v) ? null : v;
  }
  if (typeof v === 'boolean') {
    return v ? 1 : 0;
  }
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) {
    const t = Date.parse(v);
    return Number.isNaN(t) ? v.toLowerCase() : t;
  }
  return String(v).toLowerCase();
}

/**
 * Sort rows by a column (LT-02): by value, not formatted text; text case-insensitive; empty values
 * last in both directions; a stable tie-breaker (the row id) so rows never shuffle between reloads.
 */
export function wcSortRows<T>(
  rows: readonly T[],
  column: WcColumn<T> | undefined,
  direction: WcSortDirection,
  trackBy: (row: T) => string,
): T[] {
  const copy = [...rows];
  if (!column) {
    return copy;
  }
  const get = column.sortValue ?? column.value;
  const dir = direction === 'asc' ? 1 : -1;
  const collator = new Intl.Collator(wcMarket().locale, { sensitivity: 'base', numeric: true });
  return copy
    .map((row) => ({ row, key: normalise(get(row), column.type === 'money'), id: trackBy(row) }))
    .sort((a, b) => {
      if (a.key === null && b.key === null) {
        return collator.compare(a.id, b.id);
      }
      if (a.key === null) {
        return 1;
      }
      if (b.key === null) {
        return -1;
      }
      let c: number;
      if (typeof a.key === 'number' && typeof b.key === 'number') {
        c = a.key - b.key;
      } else {
        c = collator.compare(String(a.key), String(b.key));
      }
      return c !== 0 ? c * dir : collator.compare(a.id, b.id);
    })
    .map((x) => x.row);
}

/** Next sort when a header is activated: a new column starts ascending; the same column toggles. */
export function wcNextSort(current: WcSort | null | undefined, columnId: string): WcSort {
  if (!current || current.active !== columnId) {
    return { active: columnId, direction: 'asc' };
  }
  return { active: columnId, direction: current.direction === 'asc' ? 'desc' : 'asc' };
}

export type WcPageSelectionState = 'none' | 'some' | 'all';

/**
 * Selection across pages of one query (LT-10), by row id. Pure functions, so the table, the bulk bar
 * and tests share one model. Selection is cleared by the owner when the query changes.
 */
export const wcSelection = {
  toggle(selected: readonly string[], id: string): string[] {
    return selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
  },
  pageState(selected: readonly string[], pageIds: readonly string[]): WcPageSelectionState {
    if (!pageIds.length) {
      return 'none';
    }
    const n = pageIds.filter((id) => selected.includes(id)).length;
    return n === 0 ? 'none' : n === pageIds.length ? 'all' : 'some';
  },
  /** Header checkbox: select the whole page, or clear it when it is already fully selected. */
  togglePage(selected: readonly string[], pageIds: readonly string[]): string[] {
    if (wcSelection.pageState(selected, pageIds) === 'all') {
      return selected.filter((id) => !pageIds.includes(id));
    }
    const set = new Set(selected);
    pageIds.forEach((id) => set.add(id));
    return [...set];
  },
};

export interface WcFacetOption {
  value: string;
  label: string;
  count?: number;
}

export interface WcFacet {
  id: string;
  label: string;
  kind: 'single' | 'multi' | 'toggle' | 'date-range';
  options?: WcFacetOption[];
  /** Shown as a quick filter chip in the toolbar. */
  quick?: boolean;
}

export type WcFilterValue = Record<string, unknown>;

export interface WcActiveFilter {
  facetId: string;
  value?: string;
  label: string;
  /** The facet's own label and the value's label as given (text or keys), so a component that can
   * translate (the table toolbar) composes the chip text at display time. Absent for toggles. */
  parts?: { facet: string; value: string };
}

/**
 * Applied filters as chips: "Stage: Plan", one chip per value of a multi facet (LT-07). Facet and option
 * labels may be text keys; pass `t` (TranslocoService.translate) to resolve them and the chip wording.
 */
export function wcActiveFilters(facets: readonly WcFacet[], value: WcFilterValue, t: WcTranslate = wcFallbackTranslate): WcActiveFilter[] {
  const text = (s: string) => (isWcTextKey(s) ? t(s) : s);
  const chip = (facet: string, v: string) => t('wc.tableToolbar.chip', { facet: text(facet), value: text(v) });
  const out: WcActiveFilter[] = [];
  for (const f of facets) {
    const v = value[f.id];
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) || v === false) {
      continue;
    }
    const labelOf = (x: string) => f.options?.find((o) => o.value === x)?.label ?? x;
    if (f.kind === 'multi' && Array.isArray(v)) {
      v.forEach((x: string) => out.push({ facetId: f.id, value: x, label: chip(f.label, labelOf(x)), parts: { facet: f.label, value: labelOf(x) } }));
    } else if (f.kind === 'toggle') {
      out.push({ facetId: f.id, label: text(f.label), parts: { facet: f.label, value: '' } });
    } else if (f.kind === 'date-range') {
      const r = v as { label?: string };
      out.push({ facetId: f.id, label: chip(f.label, r.label ?? 'wc.dateRange.custom'), parts: { facet: f.label, value: r.label ?? 'wc.dateRange.custom' } });
    } else {
      out.push({ facetId: f.id, value: String(v), label: chip(f.label, labelOf(String(v))), parts: { facet: f.label, value: labelOf(String(v)) } });
    }
  }
  return out;
}

/** Remove one applied filter chip from a filter value. */
export function wcRemoveFilter(value: WcFilterValue, chip: WcActiveFilter): WcFilterValue {
  const next = { ...value };
  const v = next[chip.facetId];
  if (Array.isArray(v) && chip.value !== undefined) {
    next[chip.facetId] = v.filter((x) => x !== chip.value);
  } else {
    delete next[chip.facetId];
  }
  return next;
}

export interface WcView {
  id: string;
  name: string;
  system?: boolean;
}
