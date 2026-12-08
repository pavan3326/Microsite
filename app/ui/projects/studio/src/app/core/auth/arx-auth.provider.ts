import { Injectable, signal } from '@angular/core';
import { WcAuthIdentity, WcAuthProvider, WcSignInResult } from '@wc/core';

/** The message every ARX call gives until the real provider is bound (wave 11). */
export const ARX_NOT_WIRED = 'ARX single sign-on is not wired yet: bind the ARX provider in core/auth/auth.ts (provideAppAuth).';

/**
 * Wave 11 (28 Oct 2026; handover-pack refresh finding 3): the identity binding for an environment with a real gateway
 * (production, integration) until the ARX provider exists. Before this, those builds bound the demo provider and would
 * have sent its unsigned demo token to a real gateway.
 *
 * It holds no identity, offers no in-app sign-in page (`loginRoute` null: the shell's guard calls `signIn`), sends no
 * bearer token, and every sign-in fails loudly with `ARX_NOT_WIRED` - a clear error in the console instead of a
 * silent demo session. Replace it with the ARX provider (same seam, `WcAuthProvider` from @wc/core).
 */
@Injectable()
export class ArxAuthProvider extends WcAuthProvider {
  private readonly state = signal<WcAuthIdentity | null>(null);
  readonly identity = this.state.asReadonly();
  readonly loginRoute = null;

  restore(): Promise<WcAuthIdentity | null> {
    return Promise.resolve(null);
  }
  signIn(): Promise<WcSignInResult> {
    return Promise.reject(new Error(ARX_NOT_WIRED));
  }
  signOut(): Promise<void> {
    this.state.set(null);
    return Promise.resolve();
  }
  selectRole(): Promise<void> {
    return Promise.reject(new Error(ARX_NOT_WIRED));
  }
  accessToken(): null {
    return null;
  }
}
