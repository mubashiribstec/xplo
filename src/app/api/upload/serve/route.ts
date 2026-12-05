import { type NextRequest, NextResponse } from "next/server";
import { verifyLocalToken, isAppServedStorage, getObject } from "@/core/adapters/storage";
import { detectMimeType } from "@/core/media/pipeline";
import { requireSession } from "@/core/auth/session";
import { join, normalize, sep } from "path";

export async function GET(req: NextRequest) {
  // Only used when files are served by the app (local disk or Netlify Blobs)
  if (!isAppServedStorage()) {
    return NextResponse.json({ ok: false, error: "Not available in S3 mode" }, { status: 404 });
  }

  const { searchParams } = req.nextUrl;
  const bucket = searchParams.get("bucket") as "public" | "private" | null;
  const key = searchParams.get("key");
  const exp = parseInt(searchParams.get("exp") ?? "0", 10);
  const sig = searchParams.get("sig");

  if (!bucket || !key || !exp || !sig) {
    return NextResponse.json({ ok: false, error: "Missing params" }, { status: 400 });
  }

  if (!verifyLocalToken("serve", bucket, key, exp, sig)) {
    return NextResponse.json({ ok: false, error: "Invalid or expired token" }, { status: 403 });
  }

  // Private files additionally require an authenticated session
  if (bucket === "private") {
    const session = await requireSession().catch(() => null);
    if (!session) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }
  }

  // Containment: keep the resolved path inside the target bucket directory
  const baseDir = join(process.cwd(), "uploads", bucket);
  const filePath = normalize(join(baseDir, key));
  if (filePath !== baseDir && !filePath.startsWith(baseDir + sep)) {
    return NextResponse.json({ ok: false, error: "Invalid path" }, { status: 400 });
  }

  try {
    const data = await getObject(bucket, key);
    // Type from the bytes, not the extension (see serve-public).
    const contentType = detectMimeType(data) ?? "application/octet-stream";
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return NextResponse.json({ ok: false, error: "File not found" }, { status: 404 });
  }
}
