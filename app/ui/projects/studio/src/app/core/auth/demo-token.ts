/**
 * Wave 8 (26 Oct 2026): the demo bearer token. The demo provider sends `Authorization: Bearer demo.<payload>` on every
 * API call, as an ARX access token would be sent; the in-browser mock reads the user (and the role acted in) from it
 * on `GET /session`, as a real gateway would from a verified token. It is not signed and proves nothing: demo only.
 *
 * 8 Dec 2026: each sign-in carries a random `nonce`, so signing out ends that session only, as the service's tokens
 * do. The stand-in remembers the nonces signed out and refuses them (401); a token without one (specs, scripts) is
 * never refused.
 */
export interface DemoTokenClaims {
  readonly userId: string;
  readonly activeRole: string | null;
  readonly nonce?: string | null;
}

const PREFIX = 'demo.';

export function encodeDemoToken(claims: DemoTokenClaims): string {
  return PREFIX + encodeURIComponent(JSON.stringify({ u: claims.userId, r: claims.activeRole, ...(claims.nonce ? { n: claims.nonce } : {}) }));
}

/** The claims of an `Authorization` header value ("Bearer demo.…"); null for anything else. */
export function decodeDemoToken(header: string | null | undefined): DemoTokenClaims | null {
  const token = header?.replace(/^Bearer\s+/i, '') ?? '';
  if (!token.startsWith(PREFIX)) return null;
  try {
    const raw = JSON.parse(decodeURIComponent(token.slice(PREFIX.length))) as { u?: unknown; r?: unknown; n?: unknown };
    return typeof raw.u === 'string'
      ? { userId: raw.u, activeRole: typeof raw.r === 'string' ? raw.r : null, nonce: typeof raw.n === 'string' ? raw.n : null }
      : null;
  } catch {
    return null;
  }
}

/** A fresh session nonce. */
export function newNonce(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  }
}
