import { TestBed } from '@angular/core/testing';
import { WcAuthProvider, WcSignInResult } from '@wc/core';
import { provideAppAuth } from './auth';
import { DemoAuthProvider } from './demo-auth.provider';
import { DEMO_PASSWORD, demoPersonByKey, demoPersonByUsername } from './demo-directory';
import { decodeDemoToken } from './demo-token';
import { safeReturnUrl } from './navigation';

describe('demo sign-in (deal room guests)', () => {
  let auth: DemoAuthProvider;
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideAppAuth({ useMockApi: true })] });
    auth = TestBed.inject(WcAuthProvider) as DemoAuthProvider;
  });

  it('signs a persona card in and carries the person in the bearer token', () => {
    expect((auth.signInAs('pbe') as WcSignInResult).ok).toBe(true);
    expect(auth.person()?.name).toBe('Harriet Cole');
    expect(decodeDemoToken(`Bearer ${auth.accessToken()}`)).toEqual({ userId: 'DR-G-PBE', activeRole: null });
  });

  it('accepts a username with the demo password, refuses anything else alike', async () => {
    expect((await auth.signIn({ username: 'Martin.Doyle', password: DEMO_PASSWORD })).ok).toBe(true);
    expect(auth.identity()?.userId).toBe('DR-G-PPR');
    expect((await auth.signIn({ username: 'martin.doyle', password: 'wrong' })).ok).toBe(false);
    expect((await auth.signIn({ username: 'nobody', password: DEMO_PASSWORD })).ok).toBe(false);
  });

  it('finds people by key in either case and by username', () => {
    expect(demoPersonByKey('PIT')?.persona).toBe('PIT');
    expect(demoPersonByUsername('jonathan.reeve')?.userId).toBe('DR-G-PSP');
  });

  it('keeps the session for the tab and clears it on sign-out', async () => {
    auth.signInAs('psp');
    expect(JSON.parse(sessionStorage.getItem('dr.demo.auth.v1')!).userId).toBe('DR-G-PSP');
    await auth.signOut();
    expect(auth.identity()).toBeNull();
    expect(sessionStorage.getItem('dr.demo.auth.v1')).toBeNull();
  });

  it('honours only an in-app return address, and drops a demoUser that would switch person', () => {
    expect(safeReturnUrl('/presales/dr-bid-04')).toBe('/presales/dr-bid-04');
    expect(safeReturnUrl('//elsewhere.example')).toBeNull();
    expect(safeReturnUrl('/login')).toBeNull();
    expect(safeReturnUrl('/home?demoUser=pit')).toBe('/home');
  });
});
