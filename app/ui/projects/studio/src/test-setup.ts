/**
 * Browser APIs that jsdom does not implement, stubbed once for every spec so components that
 * measure or scroll (record header, data table, charts, timelines) can be tested without per-spec stubs.
 */
const noop = (): void => undefined;

class NoopObserver {
  observe = noop;
  unobserve = noop;
  disconnect = noop;
  takeRecords(): [] {
    return [];
  }
}

const g = globalThis as Record<string, unknown>;
g['ResizeObserver'] ??= NoopObserver;
g['IntersectionObserver'] ??= NoopObserver;

if (typeof Element !== 'undefined' && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = noop;
}

// Inherited from WealthConnect: component specs run in parallel; a heavy page spec can exceed Vitest's 5 s default
// under that load while passing alone in well under it. The budget is time, not behaviour: no expectation changes.
import { vi } from 'vitest';
vi.setConfig({ testTimeout: 15_000 });
