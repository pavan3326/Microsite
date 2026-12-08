import { HttpHeaders } from '@angular/common/http';
import type { MockStore } from './mock-store';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** The request as a mock handler sees it. */
export interface MockRequest<TBody = unknown> {
  readonly method: HttpMethod;
  /** Path without origin or query, e.g. `${WC_API_BASE_PATH}/samples/S-1`. */
  readonly path: string;
  /** Path parameters from the handler pattern (`:queue` → `params.queue`). */
  readonly params: Readonly<Record<string, string>>;
  readonly query: URLSearchParams;
  readonly body: TBody;
  readonly headers: HttpHeaders;
}

/** The signed-in user and active role, as the mock "server" resolves them for entitlement. */
export interface MockSessionContext {
  readonly userId: string;
  readonly role: 'Adviser' | 'Paraplanner' | 'Supervisor';
  /** Adviser ids whose records are in scope for the active role. */
  readonly adviserScope: readonly string[];
  /** Advisers whose books are in scope only as a supervisor (results tagged "Supervised"). */
  readonly supervisedAdviserIds: readonly string[];
}

export interface MockContext {
  readonly store: MockStore;
  /** Resolves the current session from the store (session domain). */
  readonly session: () => MockSessionContext;
  /** The demo clock: 29 Sep 2026 08:40 London. */
  readonly now: () => Date;
}

/** An explicit response. A handler may instead return a plain value, which becomes `200` with that body. */
export class MockResponse<T = unknown> {
  constructor(
    readonly status: number,
    readonly body: T | null = null,
    readonly headers: Readonly<Record<string, string>> = {},
  ) {}

  get ok(): boolean {
    return this.status >= 200 && this.status < 300;
  }
}

export type MockHandlerResult = MockResponse | unknown;

/**
 * One operation of a contract, implemented in memory.
 *
 *   export const sampleMockHandlers: MockHandler[] = [
 *     { method: 'GET', path: `${WC_API_BASE_PATH}/samples/:id`, handle: (req, ctx) => … },
 *   ];
 */
export interface MockHandler {
  readonly method: HttpMethod;
  /** Pattern relative to the origin, with `:param` segments. Must start with `WC_API_BASE_PATH`. */
  readonly path: string;
  /** The contract `operationId` this implements (for traceability). */
  readonly operationId?: string;
  readonly handle: (req: MockRequest, ctx: MockContext) => MockHandlerResult;
}
