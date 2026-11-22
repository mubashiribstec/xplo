import { describe, it, expect } from "vitest";
import {
  base32Decode,
  base32Encode,
  decryptTotpSecret,
  encryptTotpSecret,
  generateTotpSecret,
  hotp,
  otpauthUri,
  totpCounter,
  verifyTotp,
} from "@/lib/totp";

// RFC 6238 Appendix B, SHA-1 rows: the shared secret is the ASCII string
// "12345678901234567890", codes are 8 digits.
const RFC_SECRET = Buffer.from("12345678901234567890", "ascii");
const RFC_VECTORS: Array<[number, string]> = [
  [59, "94287082"],
  [1111111109, "07081804"],
  [1111111111, "14050471"],
  [1234567890, "89005924"],
  [2000000000, "69279037"],
  [20000000000, "65353130"],
];

describe("TOTP (RFC 6238)", () => {
  it("matches the RFC 6238 SHA-1 test vectors", () => {
    for (const [seconds, code] of RFC_VECTORS) {
      expect(hotp(RFC_SECRET, totpCounter(seconds * 1000), 8)).toBe(code);
    }
  });

  it("round-trips base32", () => {
    expect(base32Decode(base32Encode(RFC_SECRET)).equals(RFC_SECRET)).toBe(true);
    expect(base32Encode(Buffer.from("foobar"))).toBe("MZXW6YTBOI");
  });

  it("accepts the current code and one step of drift, refuses others", () => {
    const secret = generateTotpSecret();
    const key = base32Decode(secret);
    const now = 1_700_000_000_000;
    const counter = totpCounter(now);
    expect(verifyTotp(secret, hotp(key, counter), { atMs: now })).toBe(counter);
    expect(verifyTotp(secret, hotp(key, counter - 1), { atMs: now })).toBe(counter - 1);
    expect(verifyTotp(secret, hotp(key, counter + 3), { atMs: now })).toBeNull();
    expect(verifyTotp(secret, "12345", { atMs: now })).toBeNull();
    expect(verifyTotp(secret, "abcdef", { atMs: now })).toBeNull();
  });

  it("refuses a code that was already used", () => {
    const secret = generateTotpSecret();
    const now = 1_700_000_000_000;
    const counter = totpCounter(now);
    const code = hotp(base32Decode(secret), counter);
    expect(verifyTotp(secret, code, { atMs: now, lastUsedCounter: counter })).toBeNull();
  });

  it("encrypts the secret at rest and detects tampering", () => {
    const secret = generateTotpSecret();
    const stored = encryptTotpSecret(secret);
    expect(stored).not.toContain(secret);
    expect(decryptTotpSecret(stored)).toBe(secret);
    const parts = stored.split(":");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => decryptTotpSecret(parts.join(":"))).toThrow();
  });

  it("builds an otpauth URI authenticator apps accept", () => {
    const uri = otpauthUri("JBSWY3DPEHPK3PXP", "alice");
    expect(uri.startsWith("otpauth://totp/Xplosale%20Admin%3Aalice?")).toBe(true);
    expect(uri).toContain("secret=JBSWY3DPEHPK3PXP");
    expect(uri).toContain("period=30");
  });
});
