import { Injectable, computed, signal } from '@angular/core';
import { type WcNumerals, type WcUiLang, setWcDisplayLocale, wcDirOf } from '@wc/ui/lib/format/display-locale';

/**
 * The person's UI language, direction, digits and calendar (eMACH Insights, 26 Nov 2026: Arabic and right-to-left).
 *
 * Read once at start-up — a link's `?lang=ar`, else this browser's saved choice, else English — and applied before the
 * first screen renders: `<html lang dir>`, the text bundles Transloco loads, and the formatters' display locale
 * (month names, digits). Changing the language saves the choice and reloads the page, as switching tenant or role does,
 * so every chart, table and cached text is redrawn in the new direction (an in-place switch would leave Highcharts and
 * text computed in code in the old language).
 *
 * Numbers stay Western digits by default (`numerals: 'latn'`), as banks in the region commonly show them; Arabic-Indic
 * digits are a preference. The Hijri date is a preference too: shown as secondary text beside the Gregorian date.
 * Storage is a per-viewer convenience: every access is guarded, and the page works without it.
 */
export const WC_UI_LANGS: readonly WcUiLang[] = ['en-GB', 'ar'];
const KEY = 'wc.displayLocale.v1';

export interface WcLocalePrefs {
  readonly lang: WcUiLang;
  readonly numerals: WcNumerals;
  readonly hijri: boolean;
}

export const WC_LOCALE_DEFAULT: WcLocalePrefs = { lang: 'en-GB', numerals: 'latn', hijri: false };

/** Storage as the service reads it; injectable for specs. */
export interface WcLocaleStorage {
  get(): string | null;
  set(v: string): void;
}

export const BROWSER_LOCALE_STORAGE: WcLocaleStorage = {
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

const isLang = (v: unknown): v is WcUiLang => typeof v === 'string' && (WC_UI_LANGS as readonly string[]).includes(v);

/** The preferences a page load starts with: `?lang=` (`ar`, `en`, `en-GB`), else the saved choice, else the default. Pure, for the specs. */
export function initialLocale(saved: string | null, urlLang: string | null): WcLocalePrefs {
  let base: WcLocalePrefs = WC_LOCALE_DEFAULT;
  try {
    const p = saved ? (JSON.parse(saved) as Partial<WcLocalePrefs>) : null;
    if (p) base = { lang: isLang(p.lang) ? p.lang : 'en-GB', numerals: p.numerals === 'arab' ? 'arab' : 'latn', hijri: p.hijri === true };
  } catch {
    // a damaged value: start from the default
  }
  const url = urlLang === 'en' ? 'en-GB' : urlLang;
  return isLang(url) ? { ...base, lang: url } : base;
}

function urlLang(): string | null {
  try {
    return new URLSearchParams(globalThis.location?.search ?? '').get('lang');
  } catch {
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class WcLocaleService {
  private store: WcLocaleStorage = BROWSER_LOCALE_STORAGE;
  private readonly prefs = signal<WcLocalePrefs>(initialLocale(this.store.get(), urlLang()));

  readonly lang = computed(() => this.prefs().lang);
  readonly dir = computed(() => wcDirOf(this.prefs().lang));
  readonly rtl = computed(() => this.dir() === 'rtl');
  readonly numerals = computed(() => this.prefs().numerals);
  readonly hijri = computed(() => this.prefs().hijri);

  constructor() {
    // A link's ?lang= is a choice, kept like the avatar-menu one (as a link's ?tenant= is).
    if (urlLang()) this.store.set(JSON.stringify(this.prefs()));
    this.apply();
  }

  /** For specs: read from another storage. */
  useStorage(store: WcLocaleStorage, url: string | null = null): void {
    this.store = store;
    this.prefs.set(initialLocale(store.get(), url));
    this.apply();
  }

  /** The language changed: save it and reload so every surface is redrawn in it. */
  setLang(lang: WcUiLang, reload = true): void {
    if (!isLang(lang) || lang === this.lang()) return;
    this.save({ ...this.prefs(), lang });
    if (reload) this.reload();
  }

  /** Digits and the Hijri date are redrawn by a reload too (formatters are not reactive). */
  setNumerals(numerals: WcNumerals, reload = true): void {
    this.save({ ...this.prefs(), numerals });
    if (reload) this.reload();
  }

  setHijri(hijri: boolean, reload = true): void {
    this.save({ ...this.prefs(), hijri });
    if (reload) this.reload();
  }

  private save(p: WcLocalePrefs): void {
    this.prefs.set(p);
    this.store.set(JSON.stringify(p));
    this.apply();
  }

  private reload(): void {
    try {
      const u = new URL(globalThis.location.href);
      u.searchParams.delete('lang');
      globalThis.location.replace(u.toString());
    } catch {
      // not in a browser (specs)
    }
  }

  /** `<html lang dir>` and the formatters' display locale. */
  private apply(): void {
    const p = this.prefs();
    setWcDisplayLocale({ lang: p.lang, numerals: p.numerals, hijri: p.hijri });
    const html = globalThis.document?.documentElement;
    if (html) {
      html.lang = p.lang === 'ar' ? 'ar' : 'en-GB';
      html.dir = wcDirOf(p.lang);
    }
  }
}
