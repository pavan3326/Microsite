import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
} from '@angular/core';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { mockBackendInterceptor, provideMockEngine } from '@wc/api/lib/mock/mock-engine';
import { WC_CORE_INTERCEPTORS, WC_DISCARD_PROMPT, WC_PRODUCT, provideWcCapabilities, provideWcCore, provideWcMarket, provideWcText } from '@wc/core';
import { WcDiscardDialogService } from '@wc/ui/lib/shell';
import { environment } from '../environments/environment';
import { routes } from './app.routes';
import { provideAppAuth } from './core/auth/auth';
import { DR_CAPABILITIES } from './core/capabilities';
import { APP_MARKET } from './core/market';
import { DR_MOCK_ALIASES, DR_MOCK_DOMAINS } from './core/mock/mock-domains';
import { SessionBootstrap } from './core/session/session.bootstrap';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    provideWcCore(environment),
    // UK (demo): en-GB, Europe/London, GBP, API base /api/ds/v1.
    provideWcMarket(APP_MARKET),
    // The product name in the document title, from the root bundle.
    { provide: WC_PRODUCT, useValue: 'nav.shell.productName' },
    provideWcCapabilities(DR_CAPABILITIES),
    // UI text: the root bundle plus one bundle per area, preloaded so no key ever shows raw.
    provideWcText({ scopes: ['home', 'screens'] }),
    provideRouter(routes, withComponentInputBinding(), withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' })),
    // Core interceptors first; the mock backend last, so its errors are mapped to ApiError like real ones.
    provideHttpClient(withInterceptors([...WC_CORE_INTERCEPTORS, mockBackendInterceptor])),
    // The application's own mock runtime: session, reference data and UI text, (the room's own API comes with its first screen).
    // Per-domain switch: `environment.mockDomains` names the areas the mock answers; the rest go to the network.
    ...(environment.useMockApi
      ? [provideMockEngine({ runtime: () => import('./core/mock/mock-runtime').then((m) => m.APP_MOCK_RUNTIME), domains: DR_MOCK_DOMAINS, aliases: DR_MOCK_ALIASES })]
      : []),
    { provide: WC_DISCARD_PROMPT, useExisting: WcDiscardDialogService },
    // Who is signed in (the seam: WcAuthProvider, core/auth/auth.ts): demo with the mock on, the ARX stub with it off.
    provideAppAuth(environment),
    provideAppInitializer(() => inject(SessionBootstrap).load()),
  ],
};
