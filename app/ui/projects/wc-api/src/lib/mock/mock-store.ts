import { Injectable } from '@angular/core';

/** Anything the store holds has an id. Mutable resources also carry `version` (the ETag, Engineering Guide §5). */
export interface MockEntity {
  readonly id: string;
  version?: number;
}

type Seeder = () => unknown[];

/**
 * Seeds are registered at module load by each domain's `.mock.ts` (`registerMockCollection`), so the
 * store never needs to know the domains. Seeds run lazily on first access and again on `reset()`.
 */
const SEEDERS = new Map<string, Seeder>();

export function registerMockCollection<T extends MockEntity>(name: string, seed: () => T[]): void {
  SEEDERS.set(name, seed as Seeder);
}

/** Names of every registered collection (for diagnostics and tests). */
export function registeredCollections(): string[] {
  return [...SEEDERS.keys()].sort();
}

const STORAGE_KEY = 'wc.mock.store.v1';

export class MockConflictError extends Error {
  constructor(
    readonly expected: number | undefined,
    readonly actual: number | undefined,
  ) {
    super(`Version mismatch: expected ${expected}, current ${actual}`);
  }
}

/**
 * A typed view over one collection. Every read returns deep copies, so a handler can never leak a
 * live reference into a response (and a response can never mutate the store).
 */
export class MockCollection<T extends MockEntity> {
  constructor(
    private readonly rows: () => T[],
    private readonly changed: () => void,
  ) {}

  all(): T[] {
    return structuredClone(this.rows());
  }

  find(predicate: (row: T) => boolean): T[] {
    return structuredClone(this.rows().filter(predicate));
  }

  get(id: string): T | undefined {
    const row = this.rows().find((r) => r.id === id);
    return row ? structuredClone(row) : undefined;
  }

  has(id: string): boolean {
    return this.rows().some((r) => r.id === id);
  }

  count(predicate?: (row: T) => boolean): number {
    return predicate ? this.rows().filter(predicate).length : this.rows().length;
  }

  insert(row: T): T {
    const copy = structuredClone(row);
    if (copy.version === undefined) copy.version = 1;
    this.rows().push(copy);
    this.changed();
    return structuredClone(copy);
  }

  /**
   * Merge a patch. With `ifMatch`, the stored version must equal it (412 otherwise). Bumps `version`.
   */
  update(id: string, patch: Partial<T> | ((current: T) => Partial<T>), ifMatch?: number): T | undefined {
    const rows = this.rows();
    const index = rows.findIndex((r) => r.id === id);
    if (index < 0) return undefined;
    const current = rows[index];
    if (ifMatch !== undefined && current.version !== undefined && current.version !== ifMatch) {
      throw new MockConflictError(ifMatch, current.version);
    }
    const delta = typeof patch === 'function' ? patch(structuredClone(current)) : patch;
    const next = { ...current, ...structuredClone(delta), id: current.id, version: (current.version ?? 0) + 1 } as T;
    rows[index] = next;
    this.changed();
    return structuredClone(next);
  }

  remove(id: string): boolean {
    const rows = this.rows();
    const index = rows.findIndex((r) => r.id === id);
    if (index < 0) return false;
    rows.splice(index, 1);
    this.changed();
    return true;
  }
}

/**
 * The in-memory database behind the mock backend. Mutations persist for the browser session
 * (sessionStorage), so a page reload keeps the demo state; `reset()` restores the seed
 * (user menu → Reset demo data, development only).
 */
@Injectable({ providedIn: 'root' })
export class MockStore {
  private data = new Map<string, unknown[]>();
  private readonly persist: boolean;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.persist = typeof sessionStorage !== 'undefined';
    this.restore();
  }

  collection<T extends MockEntity>(name: string): MockCollection<T> {
    return new MockCollection<T>(
      () => this.rows<T>(name),
      () => this.markChanged(),
    );
  }

  /** A singleton document (e.g. the session's active role), stored as a one-row collection. */
  getDoc<T>(name: string, fallback: () => T): T {
    const rows = this.data.get(name) as { id: string; value: T }[] | undefined;
    if (rows && rows[0]) return structuredClone(rows[0].value);
    const value = fallback();
    this.data.set(name, [{ id: name, value }]);
    return structuredClone(value);
  }

  setDoc<T>(name: string, value: T): void {
    this.data.set(name, [{ id: name, value: structuredClone(value) }]);
    this.markChanged();
  }

  /** Back to the canonical seed, for every collection. */
  reset(): void {
    this.data = new Map();
    if (this.persist) {
      try {
        sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore
      }
    }
  }

  private rows<T>(name: string): T[] {
    let rows = this.data.get(name);
    if (!rows) {
      const seed = SEEDERS.get(name);
      rows = seed ? structuredClone(seed()) : [];
      for (const r of rows as MockEntity[]) {
        if (r && typeof r === 'object' && r.version === undefined) r.version = 1;
      }
      this.data.set(name, rows);
    }
    return rows as T[];
  }

  private markChanged(): void {
    if (!this.persist) return;
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(this.data)));
      } catch {
        // Quota exceeded: state stays in memory only.
      }
    }, 50);
  }

  private restore(): void {
    if (!this.persist) return;
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, unknown[]>;
      this.data = new Map(Object.entries(parsed));
    } catch {
      this.data = new Map();
    }
  }
}
