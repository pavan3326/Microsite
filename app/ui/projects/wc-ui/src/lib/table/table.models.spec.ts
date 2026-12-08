import { WcColumn, wcActiveFilters, wcNextSort, wcRemoveFilter, wcSelection, wcSortRows } from './table.models';

interface Row {
  id: string;
  name: string;
  value: number | null;
  date: string;
  sev: number;
}

const rows: Row[] = [
  { id: 'b', name: 'cedar account', value: 9000, date: '2026-06-04', sev: 2 },
  { id: 'a', name: 'Alder account', value: 10000, date: '2026-10-01', sev: 0 },
  { id: 'c', name: 'Birch account', value: null, date: '2025-12-31', sev: 1 },
  { id: 'd', name: 'Birch account', value: 10000, date: '2026-01-15', sev: 1 },
];
const col = (id: keyof Row): WcColumn<Row> => ({ id, header: id, type: 'text', value: (r) => r[id], sortable: true });
const ids = (r: Row[]) => r.map((x) => x.id).join('');
const track = (r: Row) => r.id;

describe('wcSortRows (04 LT-02)', () => {
  it('sorts text case-insensitively with a stable id tie-breaker', () => {
    expect(ids(wcSortRows(rows, col('name'), 'asc', track))).toBe('acdb');
    expect(ids(wcSortRows(rows, col('name'), 'desc', track))).toBe('bcda');
  });

  it('sorts money by value, not text (£9,000 below £10,000), empty values last', () => {
    expect(ids(wcSortRows(rows, col('value'), 'asc', track))).toBe('badc');
    expect(ids(wcSortRows(rows, col('value'), 'desc', track))).toBe('adbc');
  });

  it('sorts ISO dates chronologically', () => {
    expect(ids(wcSortRows(rows, col('date'), 'asc', track))).toBe('cdba');
  });

  it('uses sortValue (e.g. a severity ordinal) when given', () => {
    const sev: WcColumn<Row> = { ...col('name'), sortValue: (r) => r.sev };
    expect(ids(wcSortRows(rows, sev, 'asc', track))).toBe('acdb');
  });

  it('does not mutate its input', () => {
    const copy = [...rows];
    wcSortRows(rows, col('name'), 'asc', track);
    expect(rows).toEqual(copy);
  });

  it('starts a new column ascending and toggles the same column', () => {
    expect(wcNextSort(null, 'name')).toEqual({ active: 'name', direction: 'asc' });
    expect(wcNextSort({ active: 'name', direction: 'asc' }, 'name')).toEqual({ active: 'name', direction: 'desc' });
    expect(wcNextSort({ active: 'name', direction: 'desc' }, 'value')).toEqual({ active: 'value', direction: 'asc' });
  });
});

describe('wcSelection (04 LT-10)', () => {
  const page = ['a', 'b', 'c'];

  it('toggles single rows', () => {
    expect(wcSelection.toggle([], 'a')).toEqual(['a']);
    expect(wcSelection.toggle(['a', 'b'], 'a')).toEqual(['b']);
  });

  it('reports none / some / all for the page', () => {
    expect(wcSelection.pageState([], page)).toBe('none');
    expect(wcSelection.pageState(['b'], page)).toBe('some');
    expect(wcSelection.pageState(['a', 'b', 'c', 'z'], page)).toBe('all');
    expect(wcSelection.pageState(['a'], [])).toBe('none');
  });

  it('selects the whole page, keeping selections from other pages, then clears the page', () => {
    const sel = wcSelection.togglePage(['z', 'b'], page);
    expect(sel.sort()).toEqual(['a', 'b', 'c', 'z']);
    expect(wcSelection.togglePage(sel, page)).toEqual(['z']);
  });
});

describe('active filter chips (04 LT-07)', () => {
  const facets = [
    { id: 'stage', label: 'Stage', kind: 'multi' as const, options: [{ value: 'plan', label: 'Plan' }, { value: 'serve', label: 'Serve' }] },
    { id: 'dd', label: 'Due diligence', kind: 'single' as const, options: [{ value: 'exp', label: 'Expiring' }] },
    { id: 'mine', label: 'My clients only', kind: 'toggle' as const },
  ];

  it('makes one chip per applied value', () => {
    const chips = wcActiveFilters(facets, { stage: ['plan', 'serve'], dd: 'exp', mine: true });
    expect(chips.map((c) => c.label)).toEqual(['Stage: Plan', 'Stage: Serve', 'Due diligence: Expiring', 'My clients only']);
    expect(wcActiveFilters(facets, { stage: [], mine: false })).toEqual([]);
  });

  it('removes one chip', () => {
    const v = { stage: ['plan', 'serve'], dd: 'exp' };
    expect(wcRemoveFilter(v, { facetId: 'stage', value: 'plan', label: '' })).toEqual({ stage: ['serve'], dd: 'exp' });
    expect(wcRemoveFilter(v, { facetId: 'dd', value: 'exp', label: '' })).toEqual({ stage: ['plan', 'serve'] });
  });
});
