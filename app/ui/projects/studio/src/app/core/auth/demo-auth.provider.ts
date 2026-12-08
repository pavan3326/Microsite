import { Injectable, inject, signal } from '@angular/core';
import { WC_ENVIRONMENT, WcAuthIdentity, WcAuthProvider, WcSignInRequest, WcSignInResult } from '@wc/core';
import type { DsEnvironment } from '../../../environments/ds-environment';
import { APP_MARKET } from '../market';
import { DemoPerson, demoPersonById, demoPersonByKey, demoPersonByUsername } from './demo-directory';
import { encodeDemoToken, newNonce } from './demo-token';

/**
 * Wave 8 (26 Oct 2026): the demo implementation of the identity seam (`WcAuthProvider`, @wc/core). Replaced by single
 * sign-on at integration; see the seam's own comment.
 *
 * - Sign in: a persona card or a login from the demo directory. No password: the service's demo sign-in takes a login
 *   alone (`POST /session/actions/demo-sign-in { login }`), and a password checked only in the browser protected
 *   nothing (8 Dec 2026, slice 1a).
 * - Two back ends behind the same page:
 *   - stand-in (default): the person is established in the browser and sent as an unsigned demo token, which the
 *     in-browser stand-in reads;
 *   - live (`environment.liveService`): the login goes to the service's demo sign-in, and the token it returns is sent
 *     on every call. People who exist only in the stand-in are refused by the service, and the page says so.
 * - `?demoUser=<key>` on the page address signs that person in at start-up (scripts, gates, deep links), replacing any
 *   stored demo session.
 * - The session (user id, the role acted in and, live, the service's token; never a password) is kept in
 *   sessionStorage for the browser tab, so a reload keeps it and a fresh tab starts at the sign-in page. Storage can
 *   throw (private window, blocked site data): then the session lives in memory for this page only.
 */
const STORAGE_KEY = 'ds.demo.auth.v1';

interface Stored extends WcAuthIdentity {
  /** The service's bearer token (live only). */
  readonly token?: string | null;
  /** This sign-in's nonce (stand-in only), so signing out ends this session and no other. */
  readonly nonce?: string | null;
}

@Injectable()
export class DemoAuthProvider extends WcAuthProvider {
  private readonly env = inject(WC_ENVIRONMENT) as DsEnvironment;
  private readonly state = signal<WcAuthIdentity | null>(null);
  private token: string | null = null;
  private nonce: string | null = null;
  readonly identity = this.state.asReadonly();
  readonly loginRoute = '/login';

  /** True when sign-in and every bid, meeting and action call go to the real service. */
  get live(): boolean {
    return this.env.liveService === true;
  }

  /** The signed-in demo person (name and title for the sign-in page's "signed in as"). */
  person(): DemoPerson | undefined {
    return demoPersonById(this.state()?.userId);
  }

  async restore(): Promise<WcAuthIdentity | null> {
    const fromUrl = demoPersonByKey(readDemoUserParam());
    if (fromUrl) {
      const r = await this.signInPerson(fromUrl);
      return r.ok ? r.identity : null;
    }
    const stored = readStored();
    if (stored && demoPersonById(stored.userId) && (!this.live || stored.token)) {
      this.token = stored.token ?? null;
      this.nonce = stored.nonce ?? null;
      return this.establish({ userId: stored.userId, activeRole: stored.activeRole });
    }
    this.state.set(null);
    return null;
  }

  /** The login form. An unknown login answers like a refused one, so the page never says which people exist. */
  async signIn(request: WcSignInRequest): Promise<WcSignInResult> {
    const person = demoPersonByUsername(request.username ?? '');
    if (!person) return { ok: false, reason: 'invalid-credentials' };
    return this.signInPerson(person);
  }

  /** A persona card. */
  signInAs(key: string): Promise<WcSignInResult> {
    const person = demoPersonByKey(key);
    return person ? this.signInPerson(person) : Promise.resolve({ ok: false, reason: 'invalid-credentials' });
  }

  async signOut(): Promise<void> {
    this.state.set(null);
    this.token = null;
    this.nonce = null;
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // storage blocked: nothing was stored
    }
  }

  async selectRole(role: string): Promise<void> {
    const s = this.state();
    if (s) this.establish({ userId: s.userId, activeRole: role });
  }

  accessToken(): string | null {
    const s = this.state();
    if (!s?.userId) return null;
    if (this.live) return this.token;
    return encodeDemoToken({ userId: s.userId, activeRole: s.activeRole, nonce: this.nonce });
  }

  private async signInPerson(person: DemoPerson): Promise<WcSignInResult> {
    if (!this.live) {
      this.token = null;
      this.nonce = newNonce();
      return { ok: true, identity: this.establish({ userId: person.userId, activeRole: null }) };
    }
    try {
      const res = await fetch(`${this.env.apiBaseUrl}${APP_MARKET.apiBasePath}/session/actions/demo-sign-in`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ login: person.username }),
      });
      if (res.status === 401 || res.status === 403 || res.status === 404 || res.status === 422) {
        return { ok: false, reason: 'invalid-credentials' };
      }
      if (!res.ok) return { ok: false, reason: 'unavailable' };
      const body = (await res.json()) as { token?: unknown };
      if (typeof body.token !== 'string' || !body.token) return { ok: false, reason: 'unavailable' };
      this.token = body.token;
      return { ok: true, identity: this.establish({ userId: person.userId, activeRole: null }) };
    } catch {
      return { ok: false, reason: 'unavailable' };
    }
  }

  private establish(identity: WcAuthIdentity): WcAuthIdentity {
    this.state.set(identity);
    try {
      const stored: Stored = { ...identity, token: this.token, nonce: this.nonce };
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    } catch {
      // storage blocked: the session lasts for this page only
    }
    return identity;
  }
}

function readDemoUserParam(): string | null {
  try {
    return typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('demoUser');
  } catch {
    return null;
  }
}

function readStored(): Stored | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const v = raw ? (JSON.parse(raw) as Partial<Stored>) : null;
    return v && typeof v.userId === 'string'
      ? {
          userId: v.userId,
          activeRole: typeof v.activeRole === 'string' ? v.activeRole : null,
          token: typeof v.token === 'string' ? v.token : null,
          nonce: typeof v.nonce === 'string' ? v.nonce : null,
        }
      : null;
  } catch {
    return null;
  }
}
