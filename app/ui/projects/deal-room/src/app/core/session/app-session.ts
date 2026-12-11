import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { WC_ENVIRONMENT, WcAuthProvider } from '@wc/core';
import { injectApiUrl } from '@wc/api/lib/common/api-base';
import { Observable, map } from 'rxjs';
import type { DrEnvironment } from '../../../environments/dr-environment';
import { DemoAuthProvider } from '../auth/demo-auth.provider';
import { DsThemeService } from '../theme/theme';
import { GuestSession, fromGuestSession } from './guest-session';

/**
 * The session as this application reads it — `contracts/session.yaml` (wave 8b, 26 Oct 2026: the session joined the
 * contracts; `tools/check_contracts.py` checks it with the others). Kept identical to the `Session` schema by hand.
 */
export interface AppSession {
  readonly user: {
    readonly id: string;
    readonly name: string;
    readonly firstName: string;
    readonly initials: string;
    readonly jobTitle: string;
    readonly officeId: string;
    readonly officeName: string;
    /** The person's manager on the reporting line (00.1; N12); null at the top of the firm. */
    readonly reportsTo?: { readonly userId: string; readonly name: string; readonly jobTitle: string } | null;
  };
  readonly roles: readonly string[];
  readonly activeRole: string;
  /** Capability codes granted to the active role. */
  readonly capabilities: readonly string[];
  readonly businessDate: string;
  readonly valuationAsAt: string;
  /** The demo clock (ISO date-time) when the server runs one; null or absent = the real clock. */
  readonly clock?: string | null;
}

@Injectable({ providedIn: 'root' })
export class AppSessionApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('session');
  private readonly guestUrl = injectApiUrl('guest-session');
  private readonly live = (inject(WC_ENVIRONMENT) as DrEnvironment).liveService === true;
  private readonly auth = inject(WcAuthProvider);
  private readonly theme = inject(DsThemeService);

  /**
   * operationId getSession — GET /session. Live, the Room API answers the guest session instead
   * (operationId getGuestSession — GET /guest-session), adapted to this shape.
   */
  getSession(): Observable<AppSession> {
    if (this.live) {
      return this.http.get<GuestSession>(this.guestUrl()).pipe(
        map((gs) => {
          this.theme.applyRoomBrand(gs.room?.brand);
          return fromGuestSession(gs);
        }),
      );
    }
    return this.http.get<AppSession>(this.url());
  }

  /**
   * operationId signOut — POST /session/actions/sign-out. A guest holding a room token (live, or by link) ends that
   * room session instead (operationId guestSignOut — POST /guest-session/actions/sign-out).
   */
  signOut(): Observable<void> {
    if (this.live || (this.auth instanceof DemoAuthProvider && this.auth.hasRoomToken())) {
      return this.http.post<void>(this.guestUrl('actions/sign-out'), {});
    }
    return this.http.post<void>(this.url('actions/sign-out'), {});
  }

  /**
   * operationId switchSessionRole — POST /session/actions/switch-role. For an identity provider whose token does not
   * carry the role acted in; the demo provider carries it in the token (`r` claim), so the demo does not call it.
   */
  switchRole(role: string): Observable<AppSession> {
    return this.http.post<AppSession>(this.url('actions/switch-role'), { role });
  }
}
