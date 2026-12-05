/**
 * Storage adapter — local filesystem (STORAGE_MODE=local), Netlify Blobs
 * (STORAGE_MODE=netlify), Cloudflare R2 (STORAGE_MODE=r2) or Supabase S3
 * (STORAGE_MODE=s3).
 * "local" and "netlify" share the same app-served URLs and HMAC tokens; only
 * where the bytes live differs.
 * All feature code calls this module; never the underlying SDK directly.
 */
import "server-only";

import { env } from "@/lib/env";

export type StorageBucket = "public" | "private";

/**
 * Storage keys are always server-generated relative paths like
 * "listings/<id>/<uuid>.webp". Reject anything that could escape a bucket or
 * address another one: "..", absolute/backslash paths, URL schemes, control
 * characters. Every public function below goes through this.
 */
export function isSafeStorageKey(key: unknown): key is string {
  if (typeof key !== "string" || key.length === 0 || key.length > 512) return false;
  if (key.startsWith("/") || key.includes("\\") || key.includes("://")) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(key)) return false;
  return key.split("/").every((seg) => seg !== "" && seg !== "." && seg !== "..");
}

function assertSafeKey(key: string): void {
  if (!isSafeStorageKey(key)) throw new Error("Invalid storage key");
}

/** True when files are served through the app's own /uploads + /api/upload routes. */
export function isAppServedStorage(): boolean {
  return env.STORAGE_MODE === "local" || env.STORAGE_MODE === "netlify" || env.STORAGE_MODE === "r2";
}

// ─── Cloudflare R2 implementation (via the UPLOADS binding) ──────────────────

async function r2Put(bucket: StorageBucket, key: string, body: Buffer | Uint8Array): Promise<void> {
  const { uploadsBucket } = await import("@/lib/cloudflare");
  await uploadsBucket().put(`${bucket}/${key}`, new Uint8Array(body));
}

async function r2Get(bucket: StorageBucket, key: string): Promise<Buffer> {
  const { uploadsBucket } = await import("@/lib/cloudflare");
  const obj = await uploadsBucket().get(`${bucket}/${key}`);
  if (!obj) throw new Error(`Object not found: ${bucket}/${key}`);
  return Buffer.from(await obj.arrayBuffer());
}

async function r2Delete(bucket: StorageBucket, key: string): Promise<void> {
  const { uploadsBucket } = await import("@/lib/cloudflare");
  await uploadsBucket().delete(`${bucket}/${key}`).catch(() => {});
}

// ─── Netlify Blobs implementation ────────────────────────────────────────────

async function blobStore(bucket: StorageBucket) {
  const { getStore } = await import("@netlify/blobs");
  // Site-wide stores (not per-deploy), so uploads survive redeploys.
  return getStore({ name: `uploads-${bucket}`, consistency: "strong" });
}

async function blobPut(bucket: StorageBucket, key: string, body: Buffer | Uint8Array): Promise<void> {
  const store = await blobStore(bucket);
  const bytes = body instanceof Buffer ? body : Buffer.from(body);
  await store.set(key, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
}

async function blobGet(bucket: StorageBucket, key: string): Promise<Buffer> {
  const store = await blobStore(bucket);
  const data = await store.get(key, { type: "arrayBuffer" });
  if (!data) throw new Error(`Blob not found: ${bucket}/${key}`);
  return Buffer.from(data);
}

async function blobDelete(bucket: StorageBucket, key: string): Promise<void> {
  const store = await blobStore(bucket);
  await store.delete(key).catch(() => {});
}

// ─── Local filesystem implementation ─────────────────────────────────────────

async function localPut(bucket: StorageBucket, key: string, body: Buffer | Uint8Array): Promise<void> {
  if (env.STORAGE_MODE === "netlify") return blobPut(bucket, key, body);
  if (env.STORAGE_MODE === "r2") return r2Put(bucket, key, body);
  const { writeFile, mkdir } = await import("fs/promises");
  const { join, dirname } = await import("path");
  const base = join(process.cwd(), "uploads", bucket);
  await mkdir(join(base, dirname(key)), { recursive: true });
  await writeFile(join(base, key), body);
}

async function localGet(bucket: StorageBucket, key: string): Promise<Buffer> {
  if (env.STORAGE_MODE === "netlify") return blobGet(bucket, key);
  if (env.STORAGE_MODE === "r2") return r2Get(bucket, key);
  const { readFile } = await import("fs/promises");
  const { join } = await import("path");
  return readFile(join(process.cwd(), "uploads", bucket, key));
}

async function localDelete(bucket: StorageBucket, key: string): Promise<void> {
  if (env.STORAGE_MODE === "netlify") return blobDelete(bucket, key);
  if (env.STORAGE_MODE === "r2") return r2Delete(bucket, key);
  const { unlink } = await import("fs/promises");
  const { join } = await import("path");
  await unlink(join(process.cwd(), "uploads", bucket, key)).catch(() => {});
}

function localPublicUrl(key: string): string {
  return `/uploads/public/${key}`;
}

function localPresignedGet(bucket: StorageBucket, key: string, expiresIn: number): string {
  if (bucket === "public") return localPublicUrl(key);
  // Private files served via /api/upload/serve with a short-lived HMAC token
  const exp = Math.floor(Date.now() / 1000) + expiresIn;
  const sig = hmacToken(`serve:${bucket}:${key}:${exp}`);
  return `/api/upload/serve?bucket=${bucket}&key=${encodeURIComponent(key)}&exp=${exp}&sig=${sig}`;
}

function localPresignedPut(bucket: StorageBucket, key: string): string {
  const exp = Math.floor(Date.now() / 1000) + 300;
  const sig = hmacToken(`put:${bucket}:${key}:${exp}`);
  return `/api/upload/presigned-put?bucket=${bucket}&key=${encodeURIComponent(key)}&exp=${exp}&sig=${sig}`;
}

function hmacToken(data: string): string {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const crypto = require("crypto") as typeof import("crypto");
  return crypto.createHmac("sha256", env.NEXTAUTH_SECRET).update(data).digest("hex");
}

// ─── S3 implementation ────────────────────────────────────────────────────────

declare global {
  var __s3: import("@aws-sdk/client-s3").S3Client | undefined;
}

function getS3(): import("@aws-sdk/client-s3").S3Client {
  if (!globalThis.__s3) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { S3Client } = require("@aws-sdk/client-s3") as typeof import("@aws-sdk/client-s3");
    globalThis.__s3 = new S3Client({
      endpoint: env.SUPABASE_S3_ENDPOINT!,
      region: env.SUPABASE_S3_REGION,
      credentials: {
        accessKeyId: env.SUPABASE_S3_ACCESS_KEY!,
        secretAccessKey: env.SUPABASE_S3_SECRET_KEY!,
      },
      forcePathStyle: true,
    });
  }
  return globalThis.__s3;
}

function bucketName(bucket: StorageBucket): string {
  return bucket === "public" ? env.SUPABASE_PUBLIC_BUCKET : env.SUPABASE_PRIVATE_BUCKET;
}

async function s3Put(bucket: StorageBucket, key: string, body: Buffer | Uint8Array, contentType: string): Promise<void> {
  const { PutObjectCommand } = await import("@aws-sdk/client-s3");
  await getS3().send(new PutObjectCommand({ Bucket: bucketName(bucket), Key: key, Body: body, ContentType: contentType }));
}

async function s3PresignedPut(bucket: StorageBucket, key: string, contentType: string, expiresIn: number): Promise<string> {
  const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");
  const { PutObjectCommand } = await import("@aws-sdk/client-s3");
  return getSignedUrl(getS3(), new PutObjectCommand({ Bucket: bucketName(bucket), Key: key, ContentType: contentType }), { expiresIn });
}

async function s3PresignedGet(bucket: StorageBucket, key: string, expiresIn: number): Promise<string> {
  const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");
  const { GetObjectCommand } = await import("@aws-sdk/client-s3");
  return getSignedUrl(getS3(), new GetObjectCommand({ Bucket: bucketName(bucket), Key: key }), { expiresIn });
}

async function s3Delete(bucket: StorageBucket, key: string): Promise<void> {
  const { DeleteObjectCommand } = await import("@aws-sdk/client-s3");
  await getS3().send(new DeleteObjectCommand({ Bucket: bucketName(bucket), Key: key }));
}

async function s3Get(bucket: StorageBucket, key: string): Promise<Buffer> {
  const { GetObjectCommand } = await import("@aws-sdk/client-s3");
  const resp = await getS3().send(new GetObjectCommand({ Bucket: bucketName(bucket), Key: key }));
  const chunks: Uint8Array[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for await (const chunk of resp.Body as AsyncIterable<any>) chunks.push(chunk as Uint8Array);
  return Buffer.concat(chunks);
}

// ─── Public API ───────────────────────────────────────────────────────────────

export async function getObject(bucket: StorageBucket, key: string): Promise<Buffer> {
  assertSafeKey(key);
  if (isAppServedStorage()) return localGet(bucket, key);
  return s3Get(bucket, key);
}

export async function putObject(
  bucket: StorageBucket,
  key: string,
  body: Buffer | Uint8Array,
  contentType: string
): Promise<string> {
  assertSafeKey(key);
  if (isAppServedStorage()) {
    await localPut(bucket, key, body);
  } else {
    await s3Put(bucket, key, body, contentType);
  }
  return key;
}

export async function getPresignedPut(
  bucket: StorageBucket,
  key: string,
  contentType: string,
  expiresIn = 300
): Promise<string> {
  assertSafeKey(key);
  if (isAppServedStorage()) return localPresignedPut(bucket, key);
  return s3PresignedPut(bucket, key, contentType, expiresIn);
}

export async function getPresignedGet(
  bucket: StorageBucket,
  key: string,
  expiresIn = 60
): Promise<string> {
  assertSafeKey(key);
  if (isAppServedStorage()) return localPresignedGet(bucket, key, expiresIn);
  return s3PresignedGet(bucket, key, expiresIn);
}

export async function deleteObject(bucket: StorageBucket, key: string): Promise<void> {
  assertSafeKey(key);
  if (isAppServedStorage()) return localDelete(bucket, key);
  return s3Delete(bucket, key);
}

export function getPublicUrl(key: string): string {
  assertSafeKey(key);
  if (isAppServedStorage()) return localPublicUrl(key);
  return `${env.SUPABASE_S3_ENDPOINT!.replace("/storage/v1/s3", "")}/storage/v1/object/public/${env.SUPABASE_PUBLIC_BUCKET}/${key}`;
}

/** Verify an HMAC token for local serve or presigned-put requests. */
export function verifyLocalToken(action: "serve" | "put", bucket: StorageBucket, key: string, exp: number, sig: string): boolean {
  if (Math.floor(Date.now() / 1000) > exp) return false;
  const prefix = action === "put" ? "put" : "serve";
  const expected = hmacToken(`${prefix}:${bucket}:${key}:${exp}`);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const crypto = require("crypto") as typeof import("crypto");
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(sig, "hex"));
  } catch {
    return false;
  }
}
