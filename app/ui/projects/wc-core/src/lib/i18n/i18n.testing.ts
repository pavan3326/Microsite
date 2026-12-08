import { EnvironmentProviders, Provider } from '@angular/core';
import { Translation, TranslocoTestingModule, provideTranslocoTranspiler } from '@jsverse/transloco';
import { importProvidersFrom } from '@angular/core';
import { WC_DEFAULT_LANG, WcTranspiler } from './i18n';

/**
 * UI text in unit tests: the real bundles, loaded synchronously, so a component test asserts the same
 * wording the user sees. `bundles` maps `en-GB` / `<scope>/en-GB` to bundle JSON (import the files).
 */
export function provideWcTextTesting(bundles: Record<string, Translation> = {}): (Provider | EnvironmentProviders)[] {
  return [
    importProvidersFrom(
      TranslocoTestingModule.forRoot({
        langs: { [WC_DEFAULT_LANG]: {}, ...bundles },
        translocoConfig: { availableLangs: [WC_DEFAULT_LANG], defaultLang: WC_DEFAULT_LANG },
        preloadLangs: true,
      }),
    ),
    provideTranslocoTranspiler(WcTranspiler),
  ];
}
