/**
 * Wave 8 (26 Oct 2026): the demo bearer token. The demo provider sends `Authorization: Bearer demo.<payload>` on every
 * API call, as an ARX access token would be sent; the in-browser mock reads the user (and the role acted in) from it
 * on `GET /session`, as a real gateway would from a verified token. It is not signed and proves nothing: demo only.
 */
export interface DemoTokenClaims {
  readonly userId: string;
  readonly activeRole: string | null;
}

const PREFIX = 'demo.';

export function encodeDemoToken(claims: DemoTokenClaims): string {
  return PREFIX + encodeURIComponent(JSON.stringify({ u: claims.userId, r: claims.activeRole }));
}

/** The claims of an `Authorization` header value ("Bearer demo.…"); null for anything else. */
export function decodeDemoToken(header: string | null | undefined): DemoTokenClaims | null {
  const token = header?.replace(/^Bearer\s+/i, '') ?? '';
  if (!token.startsWith(PREFIX)) return null;
  try {
    const raw = JSON.parse(decodeURIComponent(token.slice(PREFIX.length))) as { u?: unknown; r?: unknown };
    return typeof raw.u === 'string' ? { userId: raw.u, activeRole: typeof raw.r === 'string' ? raw.r : null } : null;
  } catch {
    return null;
  }
}
