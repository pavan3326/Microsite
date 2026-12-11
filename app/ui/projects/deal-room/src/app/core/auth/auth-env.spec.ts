/**
 * Wave 1 (UXR-005): Deal Room auth binding follows the environment:
 * - development (mock on): DemoAuthProvider with its sign-in page;
 * - production / integration (mock off): dedicated GuestAuthProvider (supports invite links,
 *   never exposes DemoAuthProvider or staff ARX stub).
 */
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { WC_AUTH_TOKEN_PROVIDER, WC_ENVIRONMENT, WcAuthProvider } from '@wc/core';
import { environment as development } from '../../../environments/environment.development';
import { environment as integration } from '../../../environments/environment.integration';
import { provideAppAuth } from './auth';
import { DemoAuthProvider } from './demo-auth.provider';
import { GuestAuthProvider } from './guest-auth.provider';

const bind = (env: { useMockApi: boolean; apiBaseUrl?: string }) => {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      { provide: WC_ENVIRONMENT, useValue: { apiBaseUrl: '', ...env } },
      provideAppAuth(env),
    ],
  });
  return TestBed.inject(WcAuthProvider);
};

describe('provideAppAuth per environment (Wave 1 UXR-005)', () => {
  it('development (mock on): the demo provider with its sign-in page', () => {
    const auth = bind(development);
    expect(auth).toBeInstanceOf(DemoAuthProvider);
    expect(auth.loginRoute).toBe('/login');
  });

  for (const [name, env] of [['production', { useMockApi: false }], ['integration', integration]] as const) {
    it(`${name} (mock off): dedicated GuestAuthProvider — no demo provider, no loginRoute, invite-link ready`, async () => {
      const auth = bind(env);
      expect(auth).toBeInstanceOf(GuestAuthProvider);
      expect(TestBed.inject(DemoAuthProvider, null)).toBeNull();
      expect(auth.loginRoute).toBeNull();
      expect(await auth.restore()).toBeNull();
      expect(await TestBed.inject(WC_AUTH_TOKEN_PROVIDER)()).toBeNull();
      expect(typeof (auth as GuestAuthProvider).signInWithLink).toBe('function');
      expect(await auth.signIn({ returnUrl: '/' })).toEqual({ ok: false, reason: 'unavailable' });
    });
  }
});
