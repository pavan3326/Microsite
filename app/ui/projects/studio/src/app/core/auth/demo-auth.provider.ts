import { Injectable, signal } from '@angular/core';
import { WcAuthIdentity, WcAuthProvider, WcSignInRequest, WcSignInResult } from '@wc/core';
import { DEMO_PASSWORD, DemoPerson, demoPersonById, demoPersonByKey, demoPersonByUsername } from './demo-directory';
import { encodeDemoToken } from './demo-token';

/**
 * Wave 8 (26 Oct 2026): the demo implementation of the identity seam (`WcAuthProvider`, @wc/core). Replaced by an ARX
 * provider at integration — see the seam's own comment and `docs/dev/MERGE_LOG.md` "Wave 8".
 *
 * - Sign in: a persona card (`signInAs`) or a username from the demo directory with the shared demo password.
 * - `?demoUser=<key>` on the page address signs that person in at start-up (scripts, gates, deep links), replacing any
 *   stored demo session.
 * - The session (user id and the role acted in, nothing else; never a password) is kept in sessionStorage for the
 *   browser tab, so a reload keeps it and a fresh tab starts at the sign-in page. Storage can throw (private window,
 *   blocked site data): then the session lives in memory for this page only.
 */
const STORAGE_KEY = 'ds.demo.auth.v1';

@Injectable()
export class DemoAuthProvider extends WcAuthProvider {
  private readonly state = signal<WcAuthIdentity | null>(null);
  readonly identity = this.state.asReadonly();
  readonly loginRoute = '/login';

  /** The signed-in demo person (name and title for the sign-in page's "signed in as"). */
  person(): DemoPerson | undefined {
    return demoPersonById(this.state()?.userId);
  }

  async restore(): Promise<WcAuthIdentity | null> {
    const fromUrl = demoPersonByKey(readDemoUserParam());
    if (fromUrl) return this.establish({ userId: fromUrl.userId, activeRole: null });
    const stored = readStored();
    if (stored && demoPersonById(stored.userId)) return this.establish(stored);
    this.state.set(null);
    return null;
  }

  /** The username form. Unknown username and wrong password answer alike, so the page never says which was wrong. */
  async signIn(request: WcSignInRequest): Promise<WcSignInResult> {
    const person = demoPersonByUsername(request.username ?? '');
    if (!person || request.password !== DEMO_PASSWORD) return { ok: false, reason: 'invalid-credentials' };
    return { ok: true, identity: this.establish({ userId: person.userId, activeRole: null }) };
  }

  /** A persona card: no password (demo only). */
  signInAs(key: string): WcSignInResult {
    const person = demoPersonByKey(key);
    if (!person) return { ok: false, reason: 'invalid-credentials' };
    return { ok: true, identity: this.establish({ userId: person.userId, activeRole: null }) };
  }

  async signOut(): Promise<void> {
    this.state.set(null);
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
    return s?.userId ? encodeDemoToken({ userId: s.userId, activeRole: s.activeRole }) : null;
  }

  private establish(identity: WcAuthIdentity): WcAuthIdentity {
    this.state.set(identity);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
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

function readStored(): WcAuthIdentity | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const v = raw ? (JSON.parse(raw) as Partial<WcAuthIdentity>) : null;
    return v && typeof v.userId === 'string' ? { userId: v.userId, activeRole: typeof v.activeRole === 'string' ? v.activeRole : null } : null;
  } catch {
    return null;
  }
}
