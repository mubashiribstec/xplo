import { createHash, timingSafeEqual } from "crypto";

/**
 * The shared secret the scheduled maintenance jobs send in `x-cron-secret`.
 *
 * `CRON_SECRET` is the name going forward; `RECOMMENDATION_CRON_SECRET` is
 * still read so an existing deployment keeps working until it is renamed.
 * Anything shorter than 16 characters counts as unset: every cron route then
 * refuses every call rather than running unauthenticated.
 */
export function cronSecret(): string | null {
  const secret = (process.env.CRON_SECRET || process.env.RECOMMENDATION_CRON_SECRET || "").trim();
  return secret.length >= 16 ? secret : null;
}

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * Constant-time check of the cron secret, sent either as `x-cron-secret`
 * (Docker's cron service, manual runs) or as `Authorization: Bearer <secret>`
 * (what Vercel Cron sends when CRON_SECRET is set on the project).
 */
export function isAuthorizedCron(req: { headers: Headers }): boolean {
  const secret = cronSecret();
  if (!secret) return false;
  const bearer = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1]?.trim();
  const provided = req.headers.get("x-cron-secret") ?? bearer ?? "";
  if (!provided) return false;
  // Hash both sides so the comparison is constant-time whatever the lengths.
  return timingSafeEqual(digest(provided), digest(secret));
}
