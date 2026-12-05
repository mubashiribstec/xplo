import crypto from "crypto";
import { env } from "@/lib/env";

/** CNIC numbers are 13 digits; "35202-1234567-1" and "3520212345671" are the same person. */
export function normalizeCnic(cnicNumber: string): string {
  return cnicNumber.replace(/\D/g, "");
}

function hmac(value: string): string {
  return crypto.createHmac("sha256", env.CNIC_HASH_SALT).update(value).digest("hex");
}

/** Salted hash of the normalized CNIC (digits only). */
export function hashCnic(cnicNumber: string): string {
  return hmac(normalizeCnic(cnicNumber));
}

/**
 * Every hash a CNIC may be stored under: the normalized form, plus the raw
 * input as typed (hashes created before normalization was introduced).
 */
export function cnicHashCandidates(cnicNumber: string): string[] {
  return Array.from(new Set([hashCnic(cnicNumber), hmac(cnicNumber)]));
}
