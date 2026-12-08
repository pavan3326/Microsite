/**
 * Wave 11 (28 Oct 2026; handover-pack refresh finding 3) — the identity provider follows the environment: the demo
 * provider only where the in-browser mock answers; with the mock off (production, integration) the ARX stub, which
 * sends no token to the real gateway and fails sign-in with a clear "not wired" error.
 */
import { TestBed } from '@angular/core/testing';
import { WC_AUTH_TOKEN_PROVIDER, WcAuthProvider } from '@wc/core';
import { environment as development } from '../../../environments/environment.development';
import { environment as integration } from '../../../environments/environment.integration';
import { ARX_NOT_WIRED, ArxAuthProvider } from './arx-auth.provider';
import { provideAppAuth } from './auth';
import { DemoAuthProvider } from './demo-auth.provider';

const bind = (env: { useMockApi: boolean }) => {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [provideAppAuth(env)] });
  return TestBed.inject(WcAuthProvider);
};

describe('provideAppAuth per environment (wave 11)', () => {
  it('development (mock on): the demo provider with its sign-in page', () => {
    const auth = bind(development);
    expect(auth).toBeInstanceOf(DemoAuthProvider);
    expect(auth.loginRoute).toBe('/login');
  });

  // environments/environment.ts (production) is swapped for the development file in the test build, so production is
  // taken as written there: `useMockApi: false`.
  for (const [name, env] of [['production', { useMockApi: false }], ['integration', integration]] as const) {
    it(`${name} (mock off): the ARX stub — no demo provider, no token, sign-in fails with a clear error`, async () => {
      const auth = bind(env);
      expect(auth).toBeInstanceOf(ArxAuthProvider);
      expect(TestBed.inject(DemoAuthProvider, null)).toBeNull();
      expect(auth.loginRoute).toBeNull();
      expect(await auth.restore()).toBeNull();
      expect(await TestBed.inject(WC_AUTH_TOKEN_PROVIDER)()).toBeNull();
      await expect(auth.signIn({ returnUrl: '/today' })).rejects.toThrow(ARX_NOT_WIRED);
    });
  }
});
