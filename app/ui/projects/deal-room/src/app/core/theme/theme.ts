import { Injectable, computed, signal } from '@angular/core';

/**
 * The person's colour theme (30-Nov-2026, UX fix 19): System, Light or Dark (beta), chosen in the user menu.
 *
 * Wave 2 (UXR-013, UXR-017): Also applies each approved room's dynamic brand colours (`primaryColor`, `accentColor`)
 * and `monogram` as CSS custom properties on `:root`, so every prospect/customer Deal Room microsite renders in that
 * account's approved visual identity rather than static house colours.
 */
export type DsTheme = 'system' | 'light' | 'dark';
export const DS_THEMES: readonly DsTheme[] = ['system', 'light', 'dark'];
const KEY = 'dr.theme.v1';
const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;

export interface RoomBrandPalette {
  readonly primaryColor: string;
  readonly accentColor: string;
  readonly monogram: string;
}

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

/** Validates a 6-digit hex colour before writing it to CSS custom properties. */
export function isValidHexColor(value: string | null | undefined): value is string {
  return typeof value === 'string' && HEX_COLOR.test(value.trim());
}

@Injectable({ providedIn: 'root' })
export class DsThemeService {
  private store: DsThemeStorage = BROWSER_THEME_STORAGE;
  private readonly pref = signal<DsTheme>(themeOf(this.store.get()));
  private readonly roomBrandState = signal<RoomBrandPalette | null>(null);

  readonly theme = computed(() => this.pref());
  readonly roomBrand = computed(() => this.roomBrandState());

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

  /** Applies an approved room's primary/accent brand colours and monogram to CSS tokens. */
  applyRoomBrand(brand: Partial<RoomBrandPalette> | null | undefined): void {
    if (!brand || !isValidHexColor(brand.primaryColor)) {
      this.clearRoomBrand();
      return;
    }
    const primary = brand.primaryColor.trim();
    const accent = isValidHexColor(brand.accentColor) ? brand.accentColor.trim() : '#BF9659';
    const monogram = (brand.monogram ?? 'DS').trim().toUpperCase().slice(0, 4) || 'DS';
    const resolved: RoomBrandPalette = { primaryColor: primary, accentColor: accent, monogram };
    this.roomBrandState.set(resolved);
    const html = globalThis.document?.documentElement;
    if (html) {
      html.style.setProperty('--dr-brand-primary', primary);
      html.style.setProperty('--dr-brand-accent', accent);
      html.style.setProperty('--color-forest-900', primary);
      html.style.setProperty('--wc-color-brand-primary', primary);
      html.style.setProperty('--color-aurum-500', accent);
      html.style.setProperty('--wc-color-brand-accent', accent);
      html.dataset['roomMonogram'] = monogram;
    }
  }

  /** Removes room-specific brand overrides and restores default theme tokens. */
  clearRoomBrand(): void {
    this.roomBrandState.set(null);
    const html = globalThis.document?.documentElement;
    if (html) {
      html.style.removeProperty('--dr-brand-primary');
      html.style.removeProperty('--dr-brand-accent');
      html.style.removeProperty('--color-forest-900');
      html.style.removeProperty('--wc-color-brand-primary');
      html.style.removeProperty('--color-aurum-500');
      html.style.removeProperty('--wc-color-brand-accent');
      delete html.dataset['roomMonogram'];
    }
  }

  private apply(): void {
    const html = globalThis.document?.documentElement;
    if (html) html.dataset['theme'] = this.pref();
  }
}
