/**
 * Storage adapter. Three modes, chosen by STORAGE_MODE:
 *
 *  - "local": files on the server's disk under ./uploads — Docker on your own
 *    server (mount it as a volume).
 *  - "blob":  Vercel Blob, in one PRIVATE store — Vercel without Supabase.
 *  - "s3":    any S3-compatible service; Supabase Storage is the default
 *    endpoint — Vercel (or anywhere) with Supabase.
 *
 * "local" and "blob" are app-served: public files go through /uploads/public
 * (long-cached) and private ones through /api/upload/serve with a short-lived
 * HMAC token, so ID documents and CVs are never reachable by URL alone.
 * All feature code calls this module; never the underlying SDK directly.
 */
import "server-only";

import { createHmac, hkdfSync, timingSafeEqual } from "crypto";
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
  if (/[\u0000-\u001f\u007f]/.test(key)) return false;
  return key.split("/").every((seg) => seg !== "" && seg !== "." && seg !== "..");
}

function assertSafeKey(key: string): void {
  if (!isSafeStorageKey(key)) throw new Error("Invalid storage key");
}

/** True when files are served through the app's own /uploads + /api/upload routes. */
export function isAppServedStorage(): boolean {
  return env.STORAGE_MODE === "local" || env.STORAGE_MODE === "blob";
}

// ─── Vercel Blob implementation (one private store) ──────────────────────────

const blobPath = (bucket: StorageBucket, key: string) => `${bucket}/${key}`;

async function blobPut(bucket: StorageBucket, key: string, body: Buffer | Uint8Array, contentType: string): Promise<void> {
  const { put } = await import("@vercel/blob");
  await put(blobPath(bucket, key), Buffer.from(body), {
    access: "private",
    contentType,
    addRandomSuffix: false,
    allowOverwrite: true,
  });
}

async function blobGet(bucket: StorageBucket, key: string): Promise<Buffer> {
  const { get } = await import("@vercel/blob");
  const result = await get(blobPath(bucket, key), { access: "private" });
  if (!result || result.statusCode !== 200) throw new Error(`Blob not found: ${bucket}/${key}`);
  return Buffer.from(await new Response(result.stream).arrayBuffer());
}

async function blobDelete(bucket: StorageBucket, key: string): Promise<void> {
  const { del } = await import("@vercel/blob");
  await del(blobPath(bucket, key)).catch(() => {});
}

// ─── Local filesystem implementation ─────────────────────────────────────────

async function localPut(bucket: StorageBucket, key: string, body: Buffer | Uint8Array, contentType: string): Promise<void> {
  if (env.STORAGE_MODE === "blob") return blobPut(bucket, key, body, contentType);
  const { writeFile, mkdir } = await import("fs/promises");
  const { join, dirname } = await import("path");
  const base = join(process.cwd(), "uploads", bucket);
  await mkdir(join(base, dirname(key)), { recursive: true });
  await writeFile(join(base, key), body);
}

async function localGet(bucket: StorageBucket, key: string): Promise<Buffer> {
  if (env.STORAGE_MODE === "blob") return blobGet(bucket, key);
  const { readFile } = await import("fs/promises");
  const { join } = await import("path");
  return readFile(join(process.cwd(), "uploads", bucket, key));
}

async function localDelete(bucket: StorageBucket, key: string): Promise<void> {
  if (env.STORAGE_MODE === "blob") return blobDelete(bucket, key);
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

/**
 * The key that signs file links. Its own secret (STORAGE_SIGNING_SECRET) so a
 * leaked session secret does not also open every private file; derived from
 * NEXTAUTH_SECRET under a separate label when it is not set.
 */
function signingKey(): Buffer {
  const own = process.env.STORAGE_SIGNING_SECRET?.trim();
  if (own) return Buffer.from(own);
  return Buffer.from(hkdfSync("sha256", env.NEXTAUTH_SECRET, "xplosale", "storage-signing", 32));
}

function hmacToken(data: string): string {
  return createHmac("sha256", signingKey()).update(data).digest("hex");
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
    await localPut(bucket, key, body, contentType);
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
  try {
    return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(sig, "hex"));
  } catch {
    return false;
  }
}

/**
 * Delete every object under a folder, e.g. "resumes/<userId>". Used when an
 * account is erased, so its identity documents, CVs and photos do not outlive
 * it. The folder must be a safe relative key, like any other key.
 */
export async function deletePrefix(bucket: StorageBucket, folder: string): Promise<number> {
  assertSafeKey(folder);
  const prefix = `${folder}/`;

  if (env.STORAGE_MODE === "local") {
    const { rm } = await import("fs/promises");
    const { join } = await import("path");
    await rm(join(process.cwd(), "uploads", bucket, folder), { recursive: true, force: true });
    return 0;
  }

  if (env.STORAGE_MODE === "blob") {
    const { list, del } = await import("@vercel/blob");
    let removed = 0;
    let cursor: string | undefined;
    do {
      const page = await list({ prefix: blobPath(bucket, prefix), cursor, limit: 1000 });
      if (page.blobs.length) {
        await del(page.blobs.map((b) => b.url));
        removed += page.blobs.length;
      }
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return removed;
  }

  const { ListObjectsV2Command, DeleteObjectsCommand } = await import("@aws-sdk/client-s3");
  let removed = 0;
  let token: string | undefined;
  do {
    const page = await getS3().send(
      new ListObjectsV2Command({ Bucket: bucketName(bucket), Prefix: prefix, ContinuationToken: token }),
    );
    const keys = (page.Contents ?? []).flatMap((o) => (o.Key ? [{ Key: o.Key }] : []));
    if (keys.length) {
      await getS3().send(new DeleteObjectsCommand({ Bucket: bucketName(bucket), Delete: { Objects: keys } }));
      removed += keys.length;
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return removed;
}

