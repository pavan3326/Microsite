import { Injectable, inject } from '@angular/core';
import { WcAuthProvider, WcBusinessDateService, WcPreferencesService, WcSessionService, WcShortcutService } from '@wc/core';
import { firstValueFrom } from 'rxjs';
import { AppSession, AppSessionApi } from './app-session';

/**
 * Loads the session before routing (so the capability guards see it) and pushes it into the @wc/core
 * services. Also used after a demo reset.
 */
@Injectable({ providedIn: 'root' })
export class SessionBootstrap {
  private readonly api = inject(AppSessionApi);
  private readonly session = inject(WcSessionService);
  private readonly dates = inject(WcBusinessDateService);
  private readonly prefs = inject(WcPreferencesService);
  private readonly shortcuts = inject(WcShortcutService);

  private readonly auth = inject(WcAuthProvider);

  /**
   * Wave 8: the identity first (`WcAuthProvider.restore`: stored demo session, `?demoUser=`, or at integration the ARX
   * callback). Nobody signed in: no session is loaded, and the shell's guard sends the person to sign in.
   */
  async load(): Promise<void> {
    try {
      if (!this.auth.identity() && !(await this.auth.restore())) {
        this.session.clear();
        return;
      }
      const guestAuth = this.auth as WcAuthProvider & { getGuestSession?: () => Promise<AppSession> };
      this.apply(guestAuth.getGuestSession
        ? await guestAuth.getGuestSession()
        : await firstValueFrom(this.api.getSession()));
    } catch (err: unknown) {
      // Wave 1 (UXR-007): Never stall Angular bootstrap on expired/revoked tokens (401/403) or transient API failure.
      const status = (err as { status?: number } | null)?.status;
      if (status === 401 || status === 403) {
        await this.auth.signOut().catch(() => undefined);
      }
      this.session.clear();
    }
  }

  apply(s: AppSession): void {
    const firstLoad = !this.session.loaded();
    this.session.set({
      user: {
        id: s.user.id,
        name: s.user.name,
        firstName: s.user.firstName,
        initials: s.user.initials,
        officeId: s.user.officeId,
        officeName: s.user.officeName,
      },
      roles: s.roles,
      activeRole: s.activeRole,
      capabilities: s.capabilities,
      businessDate: s.businessDate,
      valuationAsAt: s.valuationAsAt,
      adviserScope: [],
    });
    this.dates.set({ businessDate: s.businessDate, valuationAsAt: s.valuationAsAt, clock: s.clock ?? null });
    if (firstLoad) {
      this.prefs.loadFor(s.user.id);
      this.shortcuts.setSingleKeyEnabled(this.prefs.preferences().singleKeyShortcuts);
    }
  }
}
