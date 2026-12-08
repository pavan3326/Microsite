import { ApiFieldError, wcMarket } from '@wc/core';
import { Page } from '../common/common.models';
import { MockEntity } from './mock-store';
import { MockRequest, MockResponse } from './mock-types';

export const PROBLEM_CONTENT_TYPE = 'application/problem+json';

export function ok<T>(body: T, headers: Record<string, string> = {}): MockResponse<T> {
  return new MockResponse(200, body, headers);
}

/** 200 with the resource's ETag, for anything that carries `version`. */
export function okVersioned<T extends { version?: number }>(body: T): MockResponse<T> {
  return new MockResponse(200, body, body.version !== undefined ? { ETag: `"${body.version}"` } : {});
}

export function created<T extends { version?: number }>(body: T, location?: string): MockResponse<T> {
  const headers: Record<string, string> = {};
  if (location) headers['Location'] = location;
  if (body.version !== undefined) headers['ETag'] = `"${body.version}"`;
  return new MockResponse(201, body, headers);
}

export function noContent(): MockResponse<null> {
  return new MockResponse(204, null);
}

/** RFC 9457 problem. `errors` carry VAL-nn codes the UI maps to fields. */
export function problem(
  status: number,
  title: string,
  detail = '',
  errors: readonly ApiFieldError[] = [],
  type?: string,
): MockResponse {
  return new MockResponse(
    status,
    {
      type: type ?? `https://api.wealthconnect.example/problems/${slug(title)}`,
      title,
      status,
      detail,
      ...(errors.length ? { errors } : {}),
    },
    { 'Content-Type': PROBLEM_CONTENT_TYPE },
  );
}

export const notFound = (what = 'Resource') =>
  problem(404, 'Not found', `${what} does not exist or is outside your client book.`);

/** Entitlement denials read exactly like not-found, so nothing about the record is revealed (04 NV-08). */
export const notEntitled = () =>
  problem(404, 'Not found', 'This page isn\'t available to you. It may have moved, or it may be outside your client book.');

export const forbidden = (detail = 'This action is not available in your role.') => problem(403, 'Forbidden', detail);

export const validation = (errors: readonly ApiFieldError[], detail = 'Some of the information needs correcting.') =>
  problem(422, 'Validation failed', detail, errors);

/** 409 `Conflict` (`_common.yaml`): the action is not available in the resource's current state. `errors` carry the domain code. */
export const stateConflict = (detail: string, errors: readonly ApiFieldError[] = []) => problem(409, 'Conflict', detail, errors);

export const conflict = () =>
  problem(
    412,
    'Precondition failed',
    'Someone else changed this record since you opened it. Reload to see their changes.',
  );

/**
 * The If-Match rule (06 §2): optional on the wire; when sent and stale, 412 and nothing is written.
 * For handlers that check before a write the store cannot guard (a delete, a sub-resource change).
 */
export function staleIfMatch(req: MockRequest, version: number | undefined): MockResponse | null {
  const expected = ifMatchVersion(req);
  return expected !== undefined && (version ?? 1) !== expected ? conflict() : null;
}

/** Reads `If-Match: "3"` → 3. */
export function ifMatchVersion(req: MockRequest): number | undefined {
  const raw = req.headers.get('If-Match');
  if (!raw) return undefined;
  const n = Number.parseInt(raw.replace(/[W/"]/g, ''), 10);
  return Number.isFinite(n) ? n : undefined;
}

export interface PaginateOptions<T> {
  /** Fields matched by `q` (case-insensitive substring, 2+ characters). */
  readonly searchFields?: readonly ((row: T) => string | null | undefined)[];
  /** Sortable fields: name → value accessor. */
  readonly sortable?: Readonly<Record<string, (row: T) => string | number | null | undefined>>;
  /** Applied when the request has no `sort`. */
  readonly defaultSort?: readonly string[];
  /** Filters: parameter name → predicate for one of the comma-separated values. */
  readonly filters?: Readonly<Record<string, (row: T, value: string) => boolean>>;
  readonly asAt?: string;
}

/**
 * The list convention (Engineering Guide §5): `?q=&sort=field,-field2&page=1&size=25&<filter>=a,b`
 * → `{ items, page, size, total, asAt? }`.
 */
export function paginate<T>(rows: readonly T[], req: MockRequest, opts: PaginateOptions<T> = {}): Page<T> {
  const q = (req.query.get('q') ?? '').trim().toLowerCase();
  let items = [...rows];
  if (q.length >= 2 && opts.searchFields?.length) {
    items = items.filter((row) => opts.searchFields!.some((f) => (f(row) ?? '').toLowerCase().includes(q)));
  }
  for (const [name, predicate] of Object.entries(opts.filters ?? {})) {
    const raw = req.query.get(name);
    if (!raw) continue;
    const values = raw.split(',').map((v) => v.trim()).filter(Boolean);
    if (values.length) items = items.filter((row) => values.some((v) => predicate(row, v)));
  }
  const sortKeys = (req.query.get('sort') ?? '').split(',').filter(Boolean);
  const keys = sortKeys.length ? sortKeys : (opts.defaultSort ?? []);
  if (keys.length && opts.sortable) {
    items.sort((a, b) => {
      for (const key of keys) {
        const desc = key.startsWith('-');
        const name = desc ? key.slice(1) : key;
        const accessor = opts.sortable![name];
        if (!accessor) continue;
        const c = compare(accessor(a), accessor(b));
        if (c !== 0) return desc ? -c : c;
      }
      return 0;
    });
  }
  const size = clampInt(req.query.get('size'), 25, 1, 100);
  const total = items.length;
  const lastPage = Math.max(1, Math.ceil(total / size));
  const page = Math.min(clampInt(req.query.get('page'), 1, 1, Number.MAX_SAFE_INTEGER), lastPage);
  const start = (page - 1) * size;
  return {
    items: items.slice(start, start + size),
    page,
    size,
    total,
    ...(opts.asAt ? { asAt: opts.asAt } : {}),
  };
}

export function compare(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), wcMarket().locale, { numeric: true, sensitivity: 'base' });
}

function clampInt(raw: string | null, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** Stamp a mutable entity for a response (keeps handlers terse). */
export function withVersion<T extends MockEntity>(row: T): T {
  return { ...row, version: row.version ?? 1 };
}
