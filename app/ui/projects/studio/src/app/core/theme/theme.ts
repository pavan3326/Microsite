import { Injectable, computed, signal } from '@angular/core';

/**
 * The person's colour theme (30-Nov-2026, UX fix 19): System, Light or Dark (beta), chosen in the user menu.
 *
 * Applied as `<html data-theme>`: `light` (the default), `dark`, or `system`, which follows prefers-color-scheme
 * through the media query in theme-dark.scss. Light stays the default until every screen has passed AA in dark.
 * Changing it reloads the page, as the language and digits do (WcLocaleService): charts read the colour tokens when
 * they are drawn, so a reload redraws every chart, table and cached colour in the new theme.
 * Storage is a per-viewer convenience: every access is guarded, and the page works without it.
 */
export type DsTheme = 'system' | 'light' | 'dark';
export const DS_THEMES: readonly DsTheme[] = ['system', 'light', 'dark'];
const KEY = 'ds.theme.v1';

/** Storage as the service reads it; injectable for specs. */
export interface DsThemeStorage {
  get(): string | null;
  set(v: string): void;
}

export const BROWSER_THEME_STORAGE: DsThemeStorage = {
  get() {
    try {
      return globalThis.localStorage?.getItem(KEY) ?? null;
    } catch {
      return null;
    }
  },
  set(v) {
    try {
      globalThis.localStorage?.setItem(KEY, v);
    } catch {
      // blocked storage: the choice lasts for this page only
    }
  },
};

/** A saved value as a theme; anything unknown is the default (light). Pure, for the specs. */
export function themeOf(saved: string | null | undefined): DsTheme {
  return (DS_THEMES as readonly string[]).includes(saved ?? '') ? (saved as DsTheme) : 'light';
}

@Injectable({ providedIn: 'root' })
export class DsThemeService {
  private store: DsThemeStorage = BROWSER_THEME_STORAGE;
  private readonly pref = signal<DsTheme>(themeOf(this.store.get()));

  readonly theme = computed(() => this.pref());

  constructor() {
    this.apply();
  }

  /** For specs: read from another storage. */
  useStorage(store: DsThemeStorage): void {
    this.store = store;
    this.pref.set(themeOf(store.get()));
    this.apply();
  }

  /** Save the choice, apply it, and reload so charts redraw in the new colours. */
  setTheme(theme: DsTheme, reload = true): void {
    if (!(DS_THEMES as readonly string[]).includes(theme) || theme === this.pref()) return;
    this.pref.set(theme);
    this.store.set(theme);
    this.apply();
    if (reload) {
      try {
        globalThis.location.reload();
      } catch {
        // not in a browser (specs)
      }
    }
  }

  private apply(): void {
    const html = globalThis.document?.documentElement;
    if (html) html.dataset['theme'] = this.pref();
  }
}
