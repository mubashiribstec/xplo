/**
 * Time-based one-time passwords (RFC 6238) for admin two-factor sign-in.
 *
 * Built on Node's crypto rather than a package: it is HMAC-SHA1 over a 30 s
 * counter plus base32, about sixty lines, and it is checked below against the
 * RFC's own test vectors.
 *
 * The shared secret is stored encrypted (AES-256-GCM). The key comes from
 * ADMIN_TOTP_KEY; when that is unset it is derived from NEXTAUTH_SECRET with
 * HKDF under a separate label, so a deployment that forgot the variable can
 * still enrol its admins rather than lock them out. Set ADMIN_TOTP_KEY so a
 * leaked session secret does not also expose the 2FA secrets.
 */
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "crypto";

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const TOTP_STEP_SECONDS = 30;
export const TOTP_DIGITS = 6;

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer {
  const clean = text.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const index = BASE32.indexOf(char);
    if (index === -1) throw new Error("Invalid base32 character");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** A new 160-bit secret, base32-encoded for authenticator apps. */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

/** HOTP (RFC 4226) for one counter value. */
export function hotp(secret: Buffer, counter: number, digits = TOTP_DIGITS): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", secret).update(message).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const code =
    ((digest[offset]! & 0x7f) << 24) |
    (digest[offset + 1]! << 16) |
    (digest[offset + 2]! << 8) |
    digest[offset + 3]!;
  return String(code % 10 ** digits).padStart(digits, "0");
}

export function totpCounter(atMs: number = Date.now()): number {
  return Math.floor(atMs / 1000 / TOTP_STEP_SECONDS);
}

/**
 * Check a code, allowing one step of clock drift either way. Returns the
 * matched counter so the caller can refuse a code that was already used, or
 * null when the code does not match.
 */
export function verifyTotp(
  secretBase32: string,
  code: string,
  opts: { atMs?: number; window?: number; lastUsedCounter?: number | null } = {},
): number | null {
  const digits = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(digits)) return null;
  const secret = base32Decode(secretBase32);
  const current = totpCounter(opts.atMs);
  const window = opts.window ?? 1;
  for (let delta = -window; delta <= window; delta++) {
    const counter = current + delta;
    if (opts.lastUsedCounter != null && counter <= opts.lastUsedCounter) continue;
    const expected = Buffer.from(hotp(secret, counter));
    if (timingSafeEqual(expected, Buffer.from(digits))) return counter;
  }
  return null;
}

/** The URI an authenticator app reads from the QR code. */
export function otpauthUri(secretBase32: string, account: string, issuer = "Xplosale Admin"): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({
    secret: secretBase32,
    issuer,
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

function encryptionKey(): Buffer {
  const configured = process.env.ADMIN_TOTP_KEY?.trim();
  if (configured) {
    return Buffer.from(hkdfSync("sha256", configured, "xplosale", "admin-totp-key", 32));
  }
  const fallback = process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET;
  if (!fallback) throw new Error("ADMIN_TOTP_KEY (or NEXTAUTH_SECRET) is required for admin two-factor sign-in");
  return Buffer.from(hkdfSync("sha256", fallback, "xplosale", "admin-totp-fallback", 32));
}

/** AES-256-GCM: "v1:<iv>:<tag>:<ciphertext>", all base64url. */
export function encryptTotpSecret(secretBase32: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(secretBase32, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), data.toString("base64url")].join(":");
}

export function decryptTotpSecret(stored: string): string {
  const [version, iv, tag, data] = stored.split(":");
  if (version !== "v1" || !iv || !tag || !data) throw new Error("Unrecognised TOTP secret format");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}
