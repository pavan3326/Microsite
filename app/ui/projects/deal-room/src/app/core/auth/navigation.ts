import { InjectionToken } from '@angular/core';

/**
 * A full page load to an in-app address. Sign-in, sign-out and a role switch start the application afresh, so no store
 * that cached the previous person's data (default strategy, search, counts, notifications) can show it to the next.
 * Tests replace it to record the address.
 */
export const DS_DOCUMENT_NAVIGATION = new InjectionToken<(url: string) => void>('DS_DOCUMENT_NAVIGATION', {
  providedIn: 'root',
  factory: () => (url: string) => window.location.assign(url),
});

/** A return address is honoured only when it is an in-app path (no other site, no loop back to the sign-in page). */
export function safeReturnUrl(url: string | null | undefined): string | null {
  if (!url || !url.startsWith('/') || url.startsWith('//') || url.startsWith('/\\')) return null;
  if (/^\/(login|signed-out)(\/|\?|$)/.test(url)) return null;
  // `?demoUser=` would sign someone else in on arrival.
  const cleaned = url.replace(/([?&])demoUser=[^&#]*&?/, '$1').replace(/[?&]$/, '');
  return cleaned === '/' ? null : cleaned;
}
