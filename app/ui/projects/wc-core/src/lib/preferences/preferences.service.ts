import { Injectable, effect, signal } from '@angular/core';
import { WcDensity } from '../session/session.models';

export interface WcPreferences {
  readonly density: WcDensity;
  /** null = the breakpoint default (collapsed 1024–1439, expanded ≥ 1440; 03 A.8). */
  readonly railCollapsed: boolean | null;
  readonly singleKeyShortcuts: boolean;
  /** Decision GAP-74 (5 Oct 2026): the docked assistant panel is 640 px wide (true) or 400 px. */
  readonly assistantWide: boolean;
}

const DEFAULTS: WcPreferences = { density: 'Comfortable', railCollapsed: null, singleKeyShortcuts: true, assistantWide: false };
const KEY_PREFIX = 'wc.prefs.';

/**
 * Per-user preferences that persist across sessions (04 NV-06): rail collapsed/expanded, density,
 * single-key shortcuts. Stored in localStorage under the user id; the session contract also accepts
 * them so a real backend can hold them.
 */
@Injectable({ providedIn: 'root' })
export class WcPreferencesService {
  private readonly userId = signal<string>('anonymous');
  private readonly prefs = signal<WcPreferences>(DEFAULTS);

  readonly preferences = this.prefs.asReadonly();

  constructor() {
    effect(() => {
      const value = this.prefs();
      const key = KEY_PREFIX + this.userId();
      try {
        globalThis.localStorage?.setItem(key, JSON.stringify(value));
      } catch {
        // Storage full or blocked: preferences still work for this session.
      }
    });
  }

  /** Load the stored preferences for a user (call after the session loads). */
  loadFor(userId: string): void {
    this.userId.set(userId);
    try {
      const raw = globalThis.localStorage?.getItem(KEY_PREFIX + userId);
      const parsed = raw ? (JSON.parse(raw) as Partial<WcPreferences>) : {};
      this.prefs.set({ ...DEFAULTS, ...parsed });
    } catch {
      this.prefs.set(DEFAULTS);
    }
  }

  update(patch: Partial<WcPreferences>): void {
    this.prefs.update((p) => ({ ...p, ...patch }));
  }
}
