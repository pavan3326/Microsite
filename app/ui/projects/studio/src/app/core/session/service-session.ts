import { DS_PERSONAS } from '../../policy/policy.generated';
import { demoPersonByUsername } from '../auth/demo-directory';
import type { DsCapability } from '../capabilities';
import { areaCapabilitiesFor } from '../consoles';
import type { AppSession } from './app-session';

/** Where a role is granted, as SessionController names it. `code` is absent for a global grant. */
export interface ServiceScope {
  readonly kind: string;
  readonly code?: string | null;
  readonly name?: string | null;
  /** The business unit a product line or region sits in. */
  readonly businessUnit?: string;
}

export interface ServiceGrant {
  readonly role: string;
  readonly scope: ServiceScope;
}

/**
 * The Studio service's session (`GET /api/ds/v1/session`, app/api SessionController): who is signed in, the role codes
 * they hold, where each role is granted, the business date, and the screens those roles reach. The stand-in answers
 * the same shape (core/mock/session.seed.ts).
 */
export interface ServiceSession {
  readonly user: { readonly login: string; readonly name: string; readonly jobTitle?: string | null };
  /** Role codes, the scope pack's persona codes (FNL, PRV, ...), sorted. */
  readonly roles: readonly string[];
  readonly grants?: readonly ServiceGrant[];
  /** The date overdue is judged against (yyyy-mm-dd). */
  readonly businessDate?: string;
  readonly screens?: readonly { readonly screenId: string; readonly scopeItem?: string; readonly role: string; readonly mode: string; readonly purpose?: string }[];
}

/** The scope kinds the web app has a capability for; any other kind reads as the business unit. */
const KNOWN_KINDS = new Set(['global', 'businessUnit', 'productLine', 'region']);

const titleOf = (code: string): string => DS_PERSONAS.find((p) => p.code === code)?.title ?? code;

/** Today on this machine (yyyy-mm-dd): only when a session carries no business date. */
function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Adapts the service's session to the house session the shell, guards and field policy read. Nothing is renamed on
 * the server.
 *
 * - `user.id` is the demo directory's id for the login (so preferences and the "signed in as" line match), or the
 *   login itself for a person the directory does not know.
 * - `roles` are the persona titles. The role acted in is the one named; else the person's own persona from the demo
 *   directory when they hold it (the product reviewer acts as reviewer first, though FNL sorts before PRV); else the
 *   first the service lists.
 * - Capabilities: `persona.<CODE>`, `scope.<kind>` from that role's grant (`grants[].scope.kind`), and the `area.*`
 *   of every console where the persona works or reviews.
 * - The business date is the session's `businessDate`, so dates and overdue read as the service judges them.
 */
export function fromServiceSession(s: ServiceSession, activeRole: string | null = null): AppSession {
  const codes = s.roles.length ? [...s.roles] : [];
  const titles = codes.map(titleOf);
  const person = demoPersonByUsername(s.user.login);
  const named = activeRole ? titles.indexOf(activeRole) : -1;
  const own = person ? codes.indexOf(person.persona) : -1;
  const index = named >= 0 ? named : own >= 0 ? own : 0;
  const code = codes[index] ?? '';
  const grant = s.grants?.find((g) => g.role === code);
  const kind = grant && KNOWN_KINDS.has(grant.scope.kind) ? grant.scope.kind : 'businessUnit';
  const scopeName = grant?.scope.name ?? grant?.scope.code ?? '';
  const parts = s.user.name.trim().split(/\s+/);
  const capabilities: DsCapability[] = code
    ? [`persona.${code}` as DsCapability, `scope.${kind}` as DsCapability, ...areaCapabilitiesFor(code)]
    : ['area.home'];
  const businessDate = s.businessDate || localToday();
  return {
    user: {
      id: person?.userId ?? s.user.login,
      name: s.user.name,
      firstName: parts[0] ?? s.user.name,
      initials: parts.map((w) => w[0] ?? '').join('').slice(0, 2).toUpperCase(),
      jobTitle: s.user.jobTitle ?? '',
      officeId: `${kind}:${scopeName}`,
      officeName: scopeName,
      reportsTo: null,
    },
    roles: titles,
    activeRole: titles[index] ?? '',
    capabilities,
    businessDate,
    valuationAsAt: businessDate,
    clock: null,
  };
}

/** True when a body looks like the service's session rather than the house one. */
export function isServiceSession(body: unknown): body is ServiceSession {
  const b = body as { user?: { login?: unknown; id?: unknown } } | null;
  return !!b && typeof b === 'object' && !!b.user && typeof b.user.login === 'string' && b.user.id === undefined;
}
