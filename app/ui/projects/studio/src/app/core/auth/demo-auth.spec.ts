import { TestBed } from '@angular/core/testing';
import { WcAuthProvider } from '@wc/core';
import { provideAppAuth } from './auth';
import { DemoAuthProvider } from './demo-auth.provider';
import { demoPersonByKey, demoPersonByUsername } from './demo-directory';
import { decodeDemoToken } from './demo-token';
import { safeReturnUrl } from './navigation';

describe('demo sign-in (Deal Studio personas)', () => {
  let auth: DemoAuthProvider;
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideAppAuth({ useMockApi: true })] });
    auth = TestBed.inject(WcAuthProvider) as DemoAuthProvider;
  });

  it('signs a persona card in and carries the person in the bearer token', async () => {
    expect((await auth.signInAs('bid')).ok).toBe(true);
    expect(auth.person()?.name).toBe('Tom Hale');
    const claims = decodeDemoToken(`Bearer ${auth.accessToken()}`);
    expect(claims).toMatchObject({ userId: 'DS-U-BID', activeRole: null });
    // Each sign-in carries its own nonce, so signing out ends this session only.
    expect(claims?.nonce).toBeTruthy();
    const first = claims?.nonce;
    await auth.signOut();
    await auth.signInAs('bid');
    expect(decodeDemoToken(`Bearer ${auth.accessToken()}`)?.nonce).not.toBe(first);
  });

  it('signs in by login alone (no password), and refuses an unknown login', async () => {
    expect((await auth.signIn({ username: 'Asha.Rao' })).ok).toBe(true);
    expect(auth.identity()?.userId).toBe('DS-U-FNL');
    expect((await auth.signIn({ username: 'nobody' })).ok).toBe(false);
  });

  it('finds people by key in either case and by username', () => {
    expect(demoPersonByKey('COM')?.persona).toBe('COM');
    expect(demoPersonByUsername('sofia.costa')?.userId).toBe('DS-U-COM');
  });

  it('keeps the session for the tab and clears it on sign-out', async () => {
    await auth.signInAs('prv');
    expect(JSON.parse(sessionStorage.getItem('ds.demo.auth.v1')!).userId).toBe('DS-U-PRV');
    await auth.signOut();
    expect(auth.identity()).toBeNull();
    expect(sessionStorage.getItem('ds.demo.auth.v1')).toBeNull();
  });

  it('honours only an in-app return address, and drops a demoUser that would switch person', () => {
    expect(safeReturnUrl('/presales/ds-bid-04')).toBe('/presales/ds-bid-04');
    expect(safeReturnUrl('//elsewhere.example')).toBeNull();
    expect(safeReturnUrl('/login')).toBeNull();
    expect(safeReturnUrl('/home?demoUser=adm')).toBe('/home');
  });
});
