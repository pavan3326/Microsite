import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { injectApiUrl } from '@wc/api/lib/common/api-base';
import { Observable } from 'rxjs';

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

  /** operationId getSession — GET /session */
  getSession(): Observable<AppSession> {
    return this.http.get<AppSession>(this.url());
  }

  /** operationId signOut — POST /session/actions/sign-out */
  signOut(): Observable<void> {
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
