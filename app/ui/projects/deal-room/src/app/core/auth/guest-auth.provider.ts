import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, Injector, inject, signal } from '@angular/core';
import { ApiError, WC_ENVIRONMENT, WcAuthIdentity, WcAuthProvider, WcSignInRequest, WcSignInResult } from '@wc/core';
import { firstValueFrom } from 'rxjs';
import type { DrEnvironment } from '../../../environments/dr-environment';
import { APP_MARKET } from '../market';
import type { LinkRefusal } from './demo-auth.provider';

const STORAGE_KEY = 'dr.guest.auth.v1';

interface StoredGuest extends WcAuthIdentity {
  readonly token: string;
}

interface GuestSignIn {
  readonly token: string;
  readonly session: { readonly user: { readonly id: string; readonly name: string }; readonly role: string };
}

/**
 * Wave 1 (UXR-005): Dedicated guest authentication provider for Deal Room microsites.
 * Used in all non-mock builds (production, integration, live) so prospect invite links
 * (`/invite?token=...`) work cleanly without depending on DemoAuthProvider or staff ARX SSO.
 */
@Injectable()
export class GuestAuthProvider extends WcAuthProvider {
  private readonly env = inject(WC_ENVIRONMENT) as DrEnvironment;
  private readonly injector = inject(Injector);
  private readonly state = signal<WcAuthIdentity | null>(null);
  private token: string | null = null;

  readonly identity = this.state.asReadonly();
  readonly loginRoute = null;

  async restore(): Promise<WcAuthIdentity | null> {
    const stored = readStored();
    if (stored?.token) {
      this.token = stored.token;
      const identity: WcAuthIdentity = { userId: stored.userId, activeRole: stored.activeRole };
      this.state.set(identity);
      return identity;
    }
    this.token = null;
    this.state.set(null);
    return null;
  }

  /** Guests sign in through their personal room invite link rather than a staff password form. */
  async signIn(_request: WcSignInRequest): Promise<WcSignInResult> {
    return { ok: false, reason: 'unavailable' };
  }

  /** Exchanges a personal invite link token for a room-scoped guest session token. */
  async signInWithLink(linkToken: string): Promise<{ ok: true; identity: WcAuthIdentity } | LinkRefusal> {
    try {
      const body = await firstValueFrom(
        this.http().post<GuestSignIn>(`${this.env.apiBaseUrl}${APP_MARKET.apiBasePath}/guest-session/actions/accept-invite`, { token: linkToken }),
      );
      this.token = body.token;
      const identity: WcAuthIdentity = { userId: body.session.user.id, activeRole: null };
      this.state.set(identity);
      writeStored({ ...identity, token: body.token });
      return { ok: true, identity };
    } catch (e) {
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
      // storage blocked
    }
  }

  async selectRole(_role: string): Promise<void> {
    // Guests hold a single room-scoped role.
  }

  accessToken(): string | null {
    return this.token;
  }

  hasRoomToken(): boolean {
    return !!this.token;
  }

  private http(): HttpClient {
    return this.injector.get(HttpClient);
  }
}

function readStored(): StoredGuest | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const v = raw ? (JSON.parse(raw) as Partial<StoredGuest>) : null;
    return v && typeof v.userId === 'string' && typeof v.token === 'string' && v.token.length > 0
      ? { userId: v.userId, activeRole: typeof v.activeRole === 'string' ? v.activeRole : null, token: v.token }
      : null;
  } catch {
    return null;
  }
}

function writeStored(value: StoredGuest): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // storage blocked: session lives in memory for this tab
  }
}
