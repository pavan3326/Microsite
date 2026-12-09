import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { WcAuthIdentity, WcAuthProvider, WcSignInRequest, WcSignInResult } from '@wc/core';
import { firstValueFrom } from 'rxjs';
import { injectApiUrl } from '@wc/api/lib/common/api-base';
import { DEMO_ROOM } from './demo-directory';
import type { AppSession } from '../session/app-session';

const STORAGE_KEY = 'dr.live.guest-session.v1';

interface GuestSessionResponse {
  readonly accessToken: string;
  readonly tokenType: 'Bearer';
  readonly expiresAt: string;
  readonly guest: { readonly id: string; readonly persona: string; readonly roomId: string };
  readonly session: AppSession;
}

/** Live Deal Room identity: an invitation exchange, never an arbitrary persona or staff sign-in. */
@Injectable()
export class RoomInviteAuthProvider extends WcAuthProvider {
  private readonly http = inject(HttpClient);
  private readonly roomsUrl = injectApiUrl('rooms');
  private readonly state = signal<WcAuthIdentity | null>(null);
  readonly identity = this.state.asReadonly();
  readonly loginRoute = null;
  private token: string | null = null;
  private loadedSession: AppSession | null = null;

  async restore(): Promise<WcAuthIdentity | null> {
    const saved = readToken();
    if (saved) {
      try {
        this.token = saved;
        this.loadedSession = await firstValueFrom(this.http.get<AppSession>(
          this.roomsUrl('session'), { headers: new HttpHeaders({ Authorization: `Bearer ${saved}` }) },
        ));
        return this.establish(this.loadedSession);
      } catch {
        this.clear();
      }
    }
    const inviteToken = inviteFromUrl();
    if (!inviteToken) return null;
    const requestedRoomId = roomFromUrl() || DEMO_ROOM.id;
    try {
      const result = await firstValueFrom(this.http.post<GuestSessionResponse>(this.roomsUrl('session'), {
        roomId: requestedRoomId,
        inviteToken,
      }));
      if (!result.accessToken || result.tokenType !== 'Bearer' || result.guest.roomId !== requestedRoomId) {
        throw new Error('The invitation response was incomplete.');
      }
      this.token = result.accessToken;
      this.loadedSession = result.session;
      this.establish(result.session);
      writeToken(result.accessToken);
      cleanInvitationUrl();
      return this.state();
    } catch {
      this.clear();
      return null;
    }
  }

  async signIn(_request: WcSignInRequest): Promise<WcSignInResult> {
    const identity = await this.restore();
    return identity ? { ok: true, identity } : { ok: false, reason: 'invalid-credentials' };
  }

  async signOut(): Promise<void> {
    this.clear();
  }

  async selectRole(_role: string): Promise<void> {
    throw new Error('A room invitation grants one fixed buying-team role.');
  }

  accessToken(): string | null {
    return this.token;
  }

  /** Live guest session view used by SessionBootstrap; all fields are the API's verified invite-derived response. */
  async getGuestSession(): Promise<AppSession> {
    if (!this.token) throw new Error('Your room invitation has expired. Open a current invitation to continue.');
    this.loadedSession = await firstValueFrom(this.http.get<AppSession>(
      this.roomsUrl('session'), { headers: new HttpHeaders({ Authorization: `Bearer ${this.token}` }) },
    ));
    return this.loadedSession;
  }

  private establish(session: AppSession): WcAuthIdentity {
    const identity = { userId: session.user.id, activeRole: session.activeRole };
    this.state.set(identity);
    return identity;
  }

  private clear(): void {
    this.token = null;
    this.loadedSession = null;
    this.state.set(null);
    try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* storage can be unavailable */ }
  }
}

function inviteFromUrl(): string | null {
  try {
    return typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('invite');
  } catch {
    return null;
  }
}

function roomFromUrl(): string | null {
  try {
    const raw = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('room');
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

function readToken(): string | null {
  try {
    const token = sessionStorage.getItem(STORAGE_KEY);
    return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
  } catch {
    return null;
  }
}

function writeToken(token: string): void {
  try { sessionStorage.setItem(STORAGE_KEY, token); } catch { /* memory-only session is still usable in this page */ }
}

function cleanInvitationUrl(): void {
  try {
    if (typeof window !== 'undefined') window.history.replaceState({}, document.title, '/home');
  } catch {
    // URL cleanup is best-effort; the invitation secret is never persisted client-side.
  }
}
