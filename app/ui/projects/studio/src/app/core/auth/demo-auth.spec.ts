import { TestBed } from '@angular/core/testing';
import { WcAuthProvider } from '@wc/core';
import { provideAppAuth } from './auth';
import { DemoAuthProvider } from './demo-auth.provider';
import { DEMO_PASSWORD, demoPersonByKey, demoPersonByUsername } from './demo-directory';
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

  it('signs a persona card in and carries the person in the bearer token', () => {
    expect(auth.signInAs('bid').ok).toBe(true);
    expect(auth.person()?.name).toBe('Tom Hale');
    expect(decodeDemoToken(`Bearer ${auth.accessToken()}`)).toEqual({ userId: 'DS-U-BID', activeRole: null });
  });

  it('accepts a username with the demo password, refuses anything else alike', async () => {
    expect((await auth.signIn({ username: 'Asha.Rao', password: DEMO_PASSWORD })).ok).toBe(true);
    expect(auth.identity()?.userId).toBe('DS-U-FNL');
    expect((await auth.signIn({ username: 'asha.rao', password: 'wrong' })).ok).toBe(false);
    expect((await auth.signIn({ username: 'nobody', password: DEMO_PASSWORD })).ok).toBe(false);
  });

  it('finds people by key in either case and by username', () => {
    expect(demoPersonByKey('COM')?.persona).toBe('COM');
    expect(demoPersonByUsername('sofia.costa')?.userId).toBe('DS-U-COM');
  });

  it('keeps the session for the tab and clears it on sign-out', async () => {
    auth.signInAs('prv');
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
