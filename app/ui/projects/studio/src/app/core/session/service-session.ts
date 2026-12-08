import { BID_DEMO } from '@wc/api/lib/domains/bid/bid.seed';
import { DS_PERSONAS } from '../../policy/policy.generated';
import { demoPersonByUsername } from '../auth/demo-directory';
import type { DsCapability } from '../capabilities';
import { areaCapabilitiesFor } from '../consoles';
import type { AppSession } from './app-session';

/**
 * The Studio service's session (`GET /api/ds/v1/session`, app/api SessionController): who is signed in, the role codes
 * they hold, and the screens those roles reach.
 */
export interface ServiceSession {
  readonly user: { readonly login: string; readonly name: string; readonly jobTitle?: string | null };
  /** Role codes, the scope pack's persona codes (FNL, PRV, ...). */
  readonly roles: readonly string[];
  readonly screens?: readonly { readonly screenId: string; readonly role: string; readonly mode: string; readonly purpose?: string }[];
}

/** Where each role's grant sits, as the service's demo data grants it (app/db/tools/generate_seed.py DEMO_PEOPLE). */
const SCOPE_KIND: Record<string, 'businessUnit' | 'productLine' | 'region'> = {
  SEL: 'region', FNL: 'productLine', TEC: 'productLine', PRV: 'productLine', SIZ: 'productLine', BID: 'productLine',
  PLA: 'productLine', CED: 'productLine', PLP: 'productLine', CMO: 'productLine', SBO: 'productLine', RGO: 'region',
};

const SCOPE_NAME: Record<string, string> = { businessUnit: 'Wealth business unit', productLine: 'eMACH.ai Wealth', region: 'United Kingdom' };

const titleOf = (code: string): string => DS_PERSONAS.find((p) => p.code === code)?.title ?? code;

/**
 * Adapts the service's session to the house session the shell, guards and field policy read (slice 1a, scaffold
 * mismatch 1). Nothing is renamed on the server.
 *
 * - `user.id` is the demo directory's id for the login (so preferences and the "signed in as" line match the
 *   stand-in), or the login itself for a person the directory does not know.
 * - `roles` are the persona titles, as the stand-in's session gives them; the role acted in is the one named, else the
 *   first the service lists.
 * - Capabilities are worked out exactly as the stand-in does: `persona.<CODE>`, one `scope.*` and the `area.*` of
 *   every console where that persona works or reviews. The service's `screens` list says the same thing in its own
 *   words; the menu keeps using the generated policy so both modes show the same rail.
 * - The service has no business date or demo clock: the bid demo's date fills them so dates read the same.
 */
export function fromServiceSession(s: ServiceSession, activeRole: string | null = null): AppSession {
  const codes = s.roles.length ? [...s.roles] : [];
  const titles = codes.map(titleOf);
  const index = Math.max(0, activeRole ? titles.indexOf(activeRole) : 0);
  const code = codes[index] ?? '';
  const kind = SCOPE_KIND[code] ?? 'businessUnit';
  const person = demoPersonByUsername(s.user.login);
  const parts = s.user.name.trim().split(/\s+/);
  const capabilities: DsCapability[] = code
    ? [`persona.${code}` as DsCapability, `scope.${kind}` as DsCapability, ...areaCapabilitiesFor(code)]
    : ['area.home'];
  return {
    user: {
      id: person?.userId ?? s.user.login,
      name: s.user.name,
      firstName: parts[0] ?? s.user.name,
      initials: parts.map((w) => w[0] ?? '').join('').slice(0, 2).toUpperCase(),
      jobTitle: s.user.jobTitle ?? '',
      officeId: `${kind}:${SCOPE_NAME[kind]}`,
      officeName: SCOPE_NAME[kind],
      reportsTo: null,
    },
    roles: titles,
    activeRole: titles[index] ?? '',
    capabilities,
    businessDate: BID_DEMO.businessDate,
    valuationAsAt: BID_DEMO.businessDate,
    clock: null,
  };
}

/** True when a body looks like the service's session rather than the house one. */
export function isServiceSession(body: unknown): body is ServiceSession {
  const b = body as { user?: { login?: unknown; id?: unknown } } | null;
  return !!b && typeof b === 'object' && !!b.user && typeof b.user.login === 'string' && b.user.id === undefined;
}
