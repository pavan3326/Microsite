import { registerLocaleData } from '@angular/common';
import localeEnGb from '@angular/common/locales/en-GB';
import { EnvironmentProviders, ErrorHandler, LOCALE_ID, inject, makeEnvironmentProviders } from '@angular/core';
import { TitleStrategy } from '@angular/router';
import { WC_ENVIRONMENT, WcEnvironment } from './config/environment';
import { WC_MARKET } from './market/market';
import { WcErrorHandler } from './errors/error-handler';
import { WcTitleStrategy } from './title/title';

/**
 * Everything @wc/core contributes to an application, except the HTTP interceptors (pass
 * `WC_CORE_INTERCEPTORS` to `provideHttpClient(withInterceptors([...]))` so their order is explicit).
 * `LOCALE_ID` comes from the market (D-003): en-GB by default, the application's with `provideWcMarket`
 * (which also registers that locale's data). en-GB data is always registered, as before.
 */
export function provideWcCore(environment: WcEnvironment): EnvironmentProviders {
  registerLocaleData(localeEnGb, 'en-GB');
  return makeEnvironmentProviders([
    { provide: WC_ENVIRONMENT, useValue: environment },
    { provide: LOCALE_ID, useFactory: () => inject(WC_MARKET).locale },
    { provide: ErrorHandler, useClass: WcErrorHandler },
    { provide: TitleStrategy, useClass: WcTitleStrategy },
  ]);
}
