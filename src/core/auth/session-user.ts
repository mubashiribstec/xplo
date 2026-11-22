/**
 * What a session exposes, derived from the JWT. Edge-safe (no Node or DB
 * imports): the proxy's auth config (auth.edge.ts) uses it as well as the
 * server's (auth.config.ts), so both see the same id, role and ban state.
 *
 * Admin two-factor rule: an ADMIN token whose second factor is missing or
 * older than ADMIN_MFA_MAX_AGE_SECS is exposed with role "USER" and
 * `pendingRole: "ADMIN"`. Every `role === "ADMIN"` check in the app therefore
 * refuses it until /admin/2fa has been completed; the proxy uses
 * `pendingRole` only to send the admin there.
 */
export const ADMIN_MFA_MAX_AGE_SECS = 12 * 60 * 60;

export interface SessionUserFields {
  id: string;
  phone: string | null;
  role: string;
  /** Set when the token's real role is held back pending a second factor. */
  pendingRole: string | null;
  bannedAt: string | null;
  /** Per-sign-in id, used to tie a 2FA verification to this session. */
  sid: string | null;
}

type TokenLike = Record<string, unknown>;

export function adminMfaFresh(mfaAt: unknown, nowSecs: number = Math.floor(Date.now() / 1000)): boolean {
  return typeof mfaAt === "number" && mfaAt <= nowSecs && nowSecs - mfaAt < ADMIN_MFA_MAX_AGE_SECS;
}

export function sessionUserFromToken(token: TokenLike, nowSecs?: number): SessionUserFields {
  const role = typeof token.role === "string" ? token.role : "USER";
  const held = role === "ADMIN" && !adminMfaFresh(token.mfaAt, nowSecs);
  return {
    id: (token.id as string | undefined) ?? (token.sub as string | undefined) ?? "",
    phone: (token.phone as string | null | undefined) ?? null,
    role: held ? "USER" : role,
    pendingRole: held ? "ADMIN" : null,
    bannedAt: (token.bannedAt as string | null | undefined) ?? null,
    sid: (token.sid as string | undefined) ?? null,
  };
}
