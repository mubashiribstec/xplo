import { type NextRequest, NextResponse } from "next/server";
import { verifyLocalToken, isAppServedStorage, putObject } from "@/core/adapters/storage";
import { join, normalize, sep } from "path";
import { detectMimeType } from "@/core/media/pipeline";

// Identity documents are images only. The key ends in .jpg whatever was sent,
// so the type is decided from the bytes, here, before anything is stored.
const ID_DOCUMENT_PREFIXES = ["cnic/", "passport/"];
const ID_DOCUMENT_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const ALLOWED_BUCKETS = new Set(["public", "private"]);

export async function PUT(req: NextRequest) {
  if (!isAppServedStorage()) {
    return NextResponse.json({ ok: false, error: "Not available in S3 mode" }, { status: 404 });
  }

  const { searchParams } = req.nextUrl;
  const bucket = searchParams.get("bucket");
  const key = searchParams.get("key");
  const exp = parseInt(searchParams.get("exp") ?? "0", 10);
  const sig = searchParams.get("sig");

  if (!bucket || !ALLOWED_BUCKETS.has(bucket) || !key || !exp || !sig) {
    return NextResponse.json({ ok: false, error: "Missing or invalid params" }, { status: 400 });
  }

  if (!verifyLocalToken("put", bucket as "public" | "private", key, exp, sig)) {
    return NextResponse.json({ ok: false, error: "Invalid or expired token" }, { status: 403 });
  }

  const body = await req.arrayBuffer();
  if (body.byteLength > 10 * 1024 * 1024) {
    return NextResponse.json({ ok: false, error: "File too large (max 10MB)" }, { status: 413 });
  }

  // Path traversal protection: resolve and verify the path stays inside the uploads directory
  const baseDir = join(process.cwd(), "uploads", bucket);
  const filePath = normalize(join(baseDir, key));
  if (filePath !== baseDir && !filePath.startsWith(baseDir + sep)) {
    return NextResponse.json({ ok: false, error: "Invalid path" }, { status: 400 });
  }

  const bytes = Buffer.from(body);
  const sniffed = detectMimeType(bytes);
  if (ID_DOCUMENT_PREFIXES.some((p) => key.startsWith(p)) && (!sniffed || !ID_DOCUMENT_TYPES.has(sniffed))) {
    return NextResponse.json({ ok: false, error: "Unsupported file type. Must be JPEG, PNG, or WebP" }, { status: 415 });
  }

  // Store the type the bytes say, not the one the client claimed.
  await putObject(bucket as "public" | "private", key, bytes, sniffed ?? "application/octet-stream");

  return new NextResponse(null, { status: 200 });
}
