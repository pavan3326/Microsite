import { MockConflictError, MockStore, registerMockCollection } from './mock-store';

interface Row {
  id: string;
  version?: number;
  name: string;
}

registerMockCollection<Row>('spec.rows', () => [{ id: 'a', name: 'Alpha' }]);

describe('MockStore', () => {
  it('seeds lazily, versions rows and resets to the seed', () => {
    const store = new MockStore();
    store.reset();
    const col = store.collection<Row>('spec.rows');
    expect(col.get('a')).toEqual({ id: 'a', name: 'Alpha', version: 1 });
    expect(col.update('a', { name: 'Beta' })?.version).toBe(2);
    store.reset();
    expect(store.collection<Row>('spec.rows').get('a')?.name).toBe('Alpha');
  });

  it('enforces If-Match versions', () => {
    const store = new MockStore();
    store.reset();
    const col = store.collection<Row>('spec.rows');
    expect(() => col.update('a', { name: 'X' }, 7)).toThrow(MockConflictError);
  });

  it('returns copies, never live references', () => {
    const store = new MockStore();
    store.reset();
    const col = store.collection<Row>('spec.rows');
    const row = col.get('a')!;
    row.name = 'mutated';
    expect(col.get('a')?.name).toBe('Alpha');
  });
});
