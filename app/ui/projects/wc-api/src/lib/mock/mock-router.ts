import { HttpMethod, MockHandler } from './mock-types';

interface CompiledRoute {
  readonly handler: MockHandler;
  readonly segments: readonly Segment[];
  /** Static segments count more, so `/queues/summary` beats `/queues/:queue`. */
  readonly specificity: number;
}

type Segment = { kind: 'static'; value: string } | { kind: 'param'; name: string };

export interface MockMatch {
  readonly handler: MockHandler;
  readonly params: Readonly<Record<string, string>>;
}

function split(path: string): string[] {
  return path.split('/').filter((s) => s.length > 0);
}

function compile(handler: MockHandler): CompiledRoute {
  const segments: Segment[] = split(handler.path).map((s) =>
    s.startsWith(':') ? { kind: 'param', name: s.slice(1) } : { kind: 'static', value: s },
  );
  const specificity = segments.reduce((n, s, i) => n + (s.kind === 'static' ? 2 ** (segments.length - i) : 0), 0);
  return { handler, segments, specificity };
}

/**
 * Matches `method + path` against handler patterns. Path params are URI-decoded. When two patterns
 * match, the one with static segments further left wins (so literal routes shadow parameterised ones).
 */
export class MockRouter {
  private readonly routes: readonly CompiledRoute[];

  constructor(handlers: readonly MockHandler[]) {
    this.routes = handlers.map(compile).sort((a, b) => b.specificity - a.specificity);
  }

  get size(): number {
    return this.routes.length;
  }

  match(method: HttpMethod, path: string): MockMatch | null {
    const parts = split(path);
    for (const route of this.routes) {
      if (route.handler.method !== method || route.segments.length !== parts.length) continue;
      const params: Record<string, string> = {};
      let ok = true;
      for (let i = 0; i < parts.length; i++) {
        const seg = route.segments[i];
        if (seg.kind === 'static') {
          if (seg.value !== parts[i]) {
            ok = false;
            break;
          }
        } else {
          params[seg.name] = safeDecode(parts[i]);
        }
      }
      if (ok) return { handler: route.handler, params };
    }
    return null;
  }

  /** Methods registered for a path regardless of method, for 405 responses. */
  allowedMethods(path: string): HttpMethod[] {
    const methods = new Set<HttpMethod>();
    const parts = split(path);
    for (const route of this.routes) {
      if (route.segments.length !== parts.length) continue;
      if (route.segments.every((s, i) => s.kind === 'param' || s.value === parts[i])) methods.add(route.handler.method);
    }
    return [...methods];
  }
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
