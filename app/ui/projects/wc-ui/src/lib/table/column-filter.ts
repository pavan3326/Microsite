import type { WcColumn } from './table.models';
import { wcIsMoneyLike, wcIsNumericColumn } from './table.models';

/**
 * 4-Dec-2026: column filters for `wc-data-table` (opt-in, `columnFilters`). Each column gets the control its values
 * call for: numbers a from / to range, dates a from / to range, text with at most 30 different values a pick list,
 * other text a "contains" box. Filtering runs on the rows the table holds; a host whose result was cut at its row
 * limit says so (`columnFilterNote`), because rows that were never loaded cannot be found by a filter.
 */
export type WcColumnFilterKind = 'text' | 'pick' | 'number' | 'date';

/** Text columns with this many different values or fewer offer a pick list instead of a "contains" box. */
export const WC_PICK_LIMIT = 30;

export interface WcColumnFilterSpec {
  readonly id: string;
  readonly header: string;
  readonly kind: WcColumnFilterKind;
  /** The values to pick from (pick kind), sorted. */
  readonly options: readonly string[];
}

/** One column's filter: whichever fields its kind uses. Empty strings and nulls mean "not set". */
export interface WcColumnFilterValue {
  readonly contains?: string;
  readonly pick?: string;
  readonly min?: number | null;
  readonly max?: number | null;
  readonly from?: string;
  readonly to?: string;
}

export type WcColumnFilterState = Readonly<Record<string, WcColumnFilterValue>>;

/** A cell as a number for a range filter: the sort value when it is a number, else the value (number, decimal string, money). */
export function wcCellNumber<T>(c: WcColumn<T>, row: T): number | null {
  const s = c.sortValue?.(row);
  if (typeof s === 'number') return Number.isFinite(s) ? s : null;
  const v = c.value(row);
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  if (wcIsMoneyLike(v)) {
    const n = Number(v.amount);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** A cell as an ISO day ("2026-12-04") for a date range, or null. */
export function wcCellDay<T>(c: WcColumn<T>, row: T): string | null {
  const v = c.value(row);
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  return null;
}

/** A cell as the text a "contains" box or a pick list compares with. */
export function wcCellText<T>(c: WcColumn<T>, row: T): string {
  const v = c.value(row);
  if (v === null || v === undefined) return '';
  if (wcIsMoneyLike(v)) return String(v.amount);
  return String(v);
}

/** A column that sorts by number (a right-aligned text column with a numeric sort value, such as "AED 6.4M"). */
function numericValues<T>(c: WcColumn<T>, rows: readonly T[]): boolean {
  if (wcIsNumericColumn(c.type)) return true;
  if (c.align !== 'end') return false;
  let seen = 0;
  for (const r of rows) {
    const s = c.sortValue ? c.sortValue(r) : c.value(r);
    if (s === null || s === undefined || s === '') continue;
    if (typeof s !== 'number') return false;
    seen++;
  }
  return seen > 0;
}

/** The filter each column offers, from its type and the rows it holds. `header` turns a header (or text key) into words. */
export function wcFilterSpecs<T>(cols: readonly WcColumn<T>[], rows: readonly T[], header: (c: WcColumn<T>) => string): WcColumnFilterSpec[] {
  return cols.map((c) => {
    const base = { id: c.id, header: header(c) };
    if (c.type === 'date') return { ...base, kind: 'date' as const, options: [] };
    if (numericValues(c, rows)) return { ...base, kind: 'number' as const, options: [] };
    const values = new Set<string>();
    for (const r of rows) {
      const t = wcCellText(c, r);
      if (t !== '') values.add(t);
      if (values.size > WC_PICK_LIMIT) break;
    }
    return values.size <= WC_PICK_LIMIT && values.size > 0
      ? { ...base, kind: 'pick' as const, options: [...values].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) }
      : { ...base, kind: 'text' as const, options: [] };
  });
}

const set = (v: string | undefined) => !!v && v.trim() !== '';
const setNum = (v: number | null | undefined) => typeof v === 'number' && Number.isFinite(v);

/** Is this column's filter doing anything? */
export function wcFilterIsSet(f: WcColumnFilterValue | undefined): boolean {
  return !!f && (set(f.contains) || set(f.pick) || setNum(f.min) || setNum(f.max) || set(f.from) || set(f.to));
}

/** How many columns are filtered. */
export function wcActiveFilterCount(state: WcColumnFilterState): number {
  return Object.values(state).filter(wcFilterIsSet).length;
}

/** The rows that pass every set filter. A row with no value in a filtered column does not pass (it cannot match). */
export function wcApplyColumnFilters<T>(rows: readonly T[], cols: readonly WcColumn<T>[], specs: readonly WcColumnFilterSpec[], state: WcColumnFilterState): readonly T[] {
  const active = specs.filter((s) => wcFilterIsSet(state[s.id]));
  if (!active.length) return rows;
  const colOf = new Map(cols.map((c) => [c.id, c]));
  const tests = active.map((s) => {
    const c = colOf.get(s.id)!;
    const f = state[s.id];
    switch (s.kind) {
      case 'number':
        return (r: T) => {
          const n = wcCellNumber(c, r);
          return n !== null && (!setNum(f.min) || n >= f.min!) && (!setNum(f.max) || n <= f.max!);
        };
      case 'date':
        return (r: T) => {
          const d = wcCellDay(c, r);
          return d !== null && (!set(f.from) || d >= f.from!) && (!set(f.to) || d <= f.to!);
        };
      case 'pick':
        return (r: T) => !set(f.pick) || wcCellText(c, r) === f.pick;
      default: {
        const needle = (f.contains ?? '').trim().toLocaleLowerCase();
        return (r: T) => !needle || wcCellText(c, r).toLocaleLowerCase().includes(needle);
      }
    }
  });
  return rows.filter((r) => tests.every((t) => t(r)));
}
