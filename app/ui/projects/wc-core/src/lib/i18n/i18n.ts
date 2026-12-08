import { HttpBackend, HttpClient } from '@angular/common/http';
import {
  ChangeDetectorRef,
  DestroyRef,
  EnvironmentProviders,
  Injectable,
  Pipe,
  PipeTransform,
  inject,
  isDevMode,
  makeEnvironmentProviders,
  provideAppInitializer,
  signal,
} from '@angular/core';
import {
  DefaultTranspiler,
  TranspileParams,
  Translation,
  TranslocoLoader,
  TranslocoMissingHandler,
  TranslocoService,
  provideTransloco,
  provideTranslocoMissingHandler,
  provideTranslocoTranspiler,
  getValue,
} from '@jsverse/transloco';
import { Observable, catchError, filter, firstValueFrom, forkJoin, map, of } from 'rxjs';
import { WC_ENVIRONMENT } from '../config/environment';
import { WC_MARKET } from '../market/market';
import { WcLocaleService } from './locale';

/**
 * UI text, externalised (Workstream WS-01).
 *
 * Every label, heading, button, message and empty state is a key in a resource bundle, never a literal in
 * code. Bundles ship with the app as `public/i18n/<lang>.json` (shared text and the wc- component library,
 * key prefix `wc.`) and `public/i18n/<scope>/<lang>.json` (one scope per feature area). At runtime the
 * bundle is merged with the firm's overrides from `GET {apiBasePath}/ui-text/{lang}/{scope}` (the market's
 * API base path, D-003), so changing
 * wording needs no code change and no deployment; adding a language is a new set of files.
 *
 * Key convention: `<scope>.<screen>.<element>[.<qualifier>]`, e.g. `onboarding.prospect.firstName.label`.
 * Validation messages: `<scope>.val.<VAL-code>` — the server returns the code, the UI resolves the text.
 *
 * The text language stays `en-GB` in every application (the bundle files are named for it), including the
 * PMS apps whose market is en-IN (D-003): the wording is English either way, and formatting follows the
 * market, not the text language. A second language means new bundle files plus the tools that name them.
 */
export const WC_DEFAULT_LANG = 'en-GB';
/** UI text languages with bundles (`public/i18n/<lang>.json`, `<scope>/<lang>.json`). Insights, 26 Nov 2026: Arabic. */
export const WC_LANGS = ['en-GB', 'ar'] as const;

@Injectable({ providedIn: 'root' })
export class WcTextLoader implements TranslocoLoader {
  // HttpBackend bypasses the interceptors: bundles are static files and must not need a session.
  private readonly http = new HttpClient(inject(HttpBackend));
  private readonly apiHttp = inject(HttpClient);
  private readonly env = inject(WC_ENVIRONMENT);
  private readonly market = inject(WC_MARKET);

  getTranslation(path: string): Observable<Translation> {
    // Transloco passes `en-GB` for the root bundle and `<scope>/en-GB` for a scope.
    const [scope, lang] = path.includes('/') ? path.split('/') : ['global', path];
    const bundle = this.http.get<Translation>(`i18n/${path}.json`).pipe(catchError(() => of({})));
    const overrides = this.apiHttp
      .get<Record<string, string>>(`${this.env.apiBaseUrl.replace(/\/$/, '')}${this.market.apiBasePath}/ui-text/${lang}/${scope}`)
      .pipe(catchError(() => of({})));
    return forkJoin([bundle, overrides]).pipe(map(([b, o]) => applyOverrides(b, o, path.includes('/') ? scope : '')));
  }
}

/** Overrides are flat dotted keys (`onboarding.prospect.firstName.label`), applied onto the nested bundle. */
export function applyOverrides(bundle: Translation, overrides: Record<string, string>, scope: string): Translation {
  const out: Translation = structuredClone(bundle);
  for (const [fullKey, value] of Object.entries(overrides)) {
    const key = scope && fullKey.startsWith(`${scope}.`) ? fullKey.slice(scope.length + 1) : fullKey;
    const parts = key.split('.');
    let node: Record<string, unknown> = out;
    for (const p of parts.slice(0, -1)) {
      if (typeof node[p] !== 'object' || node[p] === null) node[p] = {};
      node = node[p] as Record<string, unknown>;
    }
    node[parts[parts.length - 1]] = value;
  }
  return out;
}

/** A missing key is a defect: it is logged in development and shown as the key, so it is seen in review. */
export class WcMissingText implements TranslocoMissingHandler {
  handle(key: string): string {
    if (isDevMode()) console.warn(`[wc-text] missing key: ${key}`);
    return key;
  }
}

/** A text key, as opposed to literal text: dotted lowerCamel segments, no spaces. */
const TEXT_KEY = /^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9-]+)+$/;
export function isTextKey(v: unknown): v is string {
  return typeof v === 'string' && TEXT_KEY.test(v);
}

/**
 * `{{ value | wcText }}` — translates `value` when it is a key, otherwise shows it as given. For inputs
 * that may carry either (route titles and breadcrumbs, labels passed into wc- components) while areas
 * migrate; new code passes keys.
 */
@Pipe({ name: 'wcText', pure: false })
export class WcTextPipe implements PipeTransform {
  private readonly text = inject(WcText);
  private readonly cdr = inject(ChangeDetectorRef);

  constructor() {
    // Redraw when a bundle finishes loading, so a key resolved before its bundle arrived never sticks.
    const sub = inject(TranslocoService)
      .events$.pipe(filter((e) => e.type === 'translationLoadSuccess'))
      .subscribe(() => this.cdr.markForCheck());
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }

  transform(value: string | null | undefined, params?: Record<string, unknown>): string {
    if (value === null || value === undefined) return '';
    return isTextKey(value) ? this.text.get(value, params) : value;
  }
}

/**
 * Interpolation in one pass. Transloco's default transpiler re-scans the text after each substitution, so a
 * parameter value that itself contains `{{…}}` (an email-template placeholder such as `{{client.name}}`
 * shown to the user) is resolved again and blanked. Here a parameter value is inserted verbatim; a
 * `{{key}}` that is not a parameter still resolves to that bundle entry, as before.
 */
@Injectable()
export class WcTranspiler extends DefaultTranspiler {
  override transpile(p: TranspileParams): any { // eslint-disable-line @typescript-eslint/no-explicit-any
    const { value, params = {}, translation } = p;
    if (typeof value !== 'string') return super.transpile(p);
    return value.replace(/{{(.*?)}}/g, (_m: string, raw: string) => {
      const name = raw.trim();
      const param = getValue(params, name);
      if (param !== undefined && param !== null) return String(param);
      return translation?.[name] !== undefined ? this.transpile({ ...p, value: translation[name] }) : '';
    });
  }
}

/**
 * Bundles loaded before the app starts. The root bundle (common, wc., val., nav.) always; `scopes` are the
 * feature bundles to preload as well. Preloading every scope (≈100 KB compressed in all) means any key
 * resolves synchronously anywhere — including drawers and dialogs opened outside their route, which never
 * load their area's scope themselves.
 */
export function provideWcText(opts: { scopes?: readonly string[] } = {}): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideAppInitializer(() => {
      const t = inject(TranslocoService);
      // The person's language (WcLocaleService: ?lang=, saved choice, default) is active before the first render;
      // English is always loaded too, as the fallback for any key a translation lacks.
      const lang = inject(WcLocaleService).lang();
      const langs = lang === WC_DEFAULT_LANG ? [WC_DEFAULT_LANG] : [WC_DEFAULT_LANG, lang];
      const loads = langs.flatMap((l) => [l, ...(opts.scopes ?? []).map((s) => `${s}/${l}`)]).map((path) => firstValueFrom(t.load(path)).catch(() => undefined));
      return Promise.all(loads).then(() => {
        if (lang !== WC_DEFAULT_LANG) t.setActiveLang(lang);
      });
    }),
    provideTransloco({
      config: {
        availableLangs: [...WC_LANGS],
        defaultLang: WC_DEFAULT_LANG,
        fallbackLang: WC_DEFAULT_LANG,
        reRenderOnLangChange: true,
        prodMode: !isDevMode(),
        missingHandler: { useFallbackTranslation: true, logMissingKey: false },
      },
      loader: WcTextLoader,
    }),
    provideTranslocoMissingHandler(WcMissingText),
    provideTranslocoTranspiler(WcTranspiler),
  ]);
}

/**
 * Resolves message text in code (toasts, dialogs, server errors) where a template pipe cannot be used.
 */
@Injectable({ providedIn: 'root' })
export class WcText {
  private readonly t = inject(TranslocoService);
  private readonly requested = new Set<string>();
  /** Ticks whenever a bundle finishes loading; `get()` reads it, so computed text updates by itself. */
  private readonly version = signal(0);

  constructor() {
    this.t.events$.pipe(filter((e) => e.type === 'translationLoadSuccess')).subscribe(() => this.version.update((v) => v + 1));
  }

  /**
   * Text for a key, with `{{param}}` interpolation. Reactive: inside `computed()` or a template it
   * re-evaluates when bundles load. A key whose scope bundle was never requested triggers its load.
   */
  get(key: string, params?: Record<string, unknown>): string {
    this.version();
    const text = this.t.translate(key, params);
    if (text === key) this.ensureScope(key);
    return text;
  }

  private ensureScope(key: string): void {
    const scope = key.split('.')[0];
    if (['common', 'wc', 'val', 'nav'].includes(scope)) return;
    const path = `${scope}/${this.t.getActiveLang()}`;
    if (this.requested.has(path)) return;
    this.requested.add(path);
    this.t.load(path).subscribe({ error: () => this.requested.delete(path) });
  }

  /**
   * The message for a validation code the server returned (`VAL-08`). Each area keeps its specification's
   * messages in its own scope bundle under `<scope>.val.<code>`; shared codes live in the root `val.<code>`.
   * Falls back to the server's own message, so a missing bundle entry never hides an error.
   */
  validation(scope: string, code: string, serverMessage = ''): string {
    for (const key of [`${scope}.val.${code}`, `val.${code}`]) {
      const text = this.get(key);
      if (text && text !== key) return text;
    }
    return serverMessage || code;
  }
}
