import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, Injector, inject, signal } from '@angular/core';
import { ApiError, WC_ENVIRONMENT, WcAuthIdentity, WcAuthProvider, WcSignInRequest, WcSignInResult } from '@wc/core';
import { firstValueFrom } from 'rxjs';
import type { DrEnvironment } from '../../../environments/dr-environment';
import { APP_MARKET } from '../market';
import { DEMO_PASSWORD, DemoPerson, demoPersonById, demoPersonByKey, demoPersonByUsername } from './demo-directory';
import { encodeDemoToken } from './demo-token';

/**
 * Wave 8 (26 Oct 2026): the demo implementation of the identity seam (`WcAuthProvider`, @wc/core). Replaced by an ARX
 * provider at integration — see the seam's own comment and `docs/dev/MERGE_LOG.md` "Wave 8".
 *
 * - Sign in: a persona card (`signInAs`) or a username from the demo directory with the shared demo password.
 * - A personal link (9 Dec 2026, Room API): `/invite?token=` hands the link's token to `signInWithLink`, which asks the
 *   room to accept it (`POST /guest-session/actions/accept-invite`). The room answers a session token for the guest's
 *   one seat, kept and sent as the bearer from then on. An expired or revoked link is refused with the room's own words.
 * - Two back ends behind the same page:
 *   - stand-in (default): a persona is established in the browser and sent as an unsigned demo token;
 *   - live (`environment.liveService`): the persona's login goes to the Room API's guest demo sign-in
 *     (`POST /guest-session/actions/demo-sign-in`), and the token it returns is sent on every call.
 * - `?demoUser=<key>` on the page address signs that person in at start-up (scripts, gates, deep links), replacing any
 *   stored demo session.
 * - The session (user id, the role acted in and any room token; never a password) is kept in sessionStorage for the
 *   browser tab, so a reload keeps it and a fresh tab starts at the sign-in page. Storage can throw (private window,
 *   blocked site data): then the session lives in memory for this page only.
 */
const STORAGE_KEY = 'dr.demo.auth.v1';

interface Stored extends WcAuthIdentity {
  /** A token the room issued (a personal link, or the live demo sign-in). */
  readonly token?: string | null;
}

/** What the room answers to a sign-in: its token and the guest's session (`GuestSignIn` in deal-room.yaml). */
interface GuestSignIn {
  readonly token: string;
  readonly session: { readonly user: { readonly id: string; readonly name: string }; readonly role: string };
}

/** A link the room refused: its code (ROOM-INVITE-EXPIRED, ROOM-INVITE-REVOKED, NOT-FOUND, ...) and its sentence. */
export interface LinkRefusal {
  readonly ok: false;
  readonly code: string;
  readonly message: string | null;
}

@Injectable()
export class DemoAuthProvider extends WcAuthProvider {
  private readonly env = inject(WC_ENVIRONMENT) as DrEnvironment;
  private readonly injector = inject(Injector);
  private readonly state = signal<WcAuthIdentity | null>(null);
  private token: string | null = null;
  readonly identity = this.state.asReadonly();
  readonly loginRoute = '/login';

  /** True when sign-in and every room call go to the real Room API. */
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
    // A guest who came by link may not be in the demo directory; their room token is what identifies them.
    if (stored && (stored.token || (!this.live && demoPersonById(stored.userId)))) {
      this.token = stored.token ?? null;
      return this.establish({ userId: stored.userId, activeRole: stored.activeRole });
    }
    this.state.set(null);
    return null;
  }

  /** The username form. Unknown username and wrong password answer alike, so the page never says which was wrong. */
  async signIn(request: WcSignInRequest): Promise<WcSignInResult> {
    const person = demoPersonByUsername(request.username ?? '');
    if (!person || request.password !== DEMO_PASSWORD) return { ok: false, reason: 'invalid-credentials' };
    return this.signInPerson(person);
  }

  /** A persona card: no password (demo only). Answers at once on the stand-in, after the service live. */
  signInAs(key: string): WcSignInResult | Promise<WcSignInResult> {
    const person = demoPersonByKey(key);
    if (!person) return { ok: false, reason: 'invalid-credentials' };
    return this.signInPerson(person);
  }

  /** Opens the room from a personal link's token. */
  async signInWithLink(linkToken: string): Promise<{ ok: true; identity: WcAuthIdentity } | LinkRefusal> {
    try {
      const body = await firstValueFrom(
        this.http().post<GuestSignIn>(`${this.env.apiBaseUrl}${APP_MARKET.apiBasePath}/guest-session/actions/accept-invite`, { token: linkToken }),
      );
      return { ok: true, identity: this.fromGuest(body) };
    } catch (e) {
      // The house error interceptor turns a problem answer into an ApiError; a bare HttpErrorResponse is read the same way.
      if (e instanceof ApiError) {
        const first = e.fieldErrors[0];
        return { ok: false, code: first?.code ?? (e.status === 404 ? 'NOT-FOUND' : 'UNAVAILABLE'), message: first?.message ?? (e.detail || null) };
      }
      const problem = e instanceof HttpErrorResponse ? (e.error as { errors?: { code?: string; message?: string }[]; detail?: string } | null) : null;
      const first = problem?.errors?.[0];
      return { ok: false, code: first?.code ?? 'UNAVAILABLE', message: first?.message ?? problem?.detail ?? null };
    }
  }

  async signOut(): Promise<void> {
    this.state.set(null);
    this.token = null;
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
    if (this.token) return this.token;
    return this.live ? null : encodeDemoToken({ userId: s.userId, activeRole: s.activeRole });
  }

  /** True when the bearer is a token the room issued (a link or the live sign-in), not the stand-in's demo token. */
  hasRoomToken(): boolean {
    return !!this.token;
  }

  private signInPerson(person: DemoPerson): WcSignInResult | Promise<WcSignInResult> {
    if (!this.live) {
      this.token = null;
      return { ok: true, identity: this.establish({ userId: person.userId, activeRole: null }) };
    }
    return this.liveSignIn(person);
  }

  private async liveSignIn(person: DemoPerson): Promise<WcSignInResult> {
    try {
      const body = await firstValueFrom(
        this.http().post<GuestSignIn>(`${this.env.apiBaseUrl}${APP_MARKET.apiBasePath}/guest-session/actions/demo-sign-in`, { login: person.username }),
      );
      return { ok: true, identity: this.fromGuest(body) };
    } catch (e) {
      const status = e instanceof HttpErrorResponse || e instanceof ApiError ? e.status : 0;
      return { ok: false, reason: status >= 400 && status < 500 ? 'invalid-credentials' : 'unavailable' };
    }
  }

  /** The demo directory's id for a guest of the same name and role (so the shell reads alike), else the seat's own id. */
  private fromGuest(body: GuestSignIn): WcAuthIdentity {
    this.token = body.token;
    const known = demoPersonByUsername(body.session.user.name.toLowerCase().replace(/[^a-z ]/g, '').replace(/ +/g, '.'));
    const userId = known && known.persona === body.session.role ? known.userId : body.session.user.id;
    return this.establish({ userId, activeRole: null });
  }

  /** Resolved when first used: the HTTP interceptors ask this provider for the token, so it cannot be injected eagerly. */
  private http(): HttpClient {
    return this.injector.get(HttpClient);
  }

  private establish(identity: WcAuthIdentity): WcAuthIdentity {
    this.state.set(identity);
    try {
      const stored: Stored = { ...identity, token: this.token };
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
      ? { userId: v.userId, activeRole: typeof v.activeRole === 'string' ? v.activeRole : null, token: typeof v.token === 'string' ? v.token : null }
      : null;
  } catch {
    return null;
  }
}
