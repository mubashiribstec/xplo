import { type NextRequest, NextResponse } from "next/server";
import { join, normalize, sep } from "path";
import { getObject } from "@/core/adapters/storage";
import { detectMimeType } from "@/core/media/pipeline";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path } = await params;
  const key = path.join("/");

  // Containment: resolve the path and ensure it stays inside uploads/public.
  // (Also guards blob keys so "../private/..." can't address the private store.)
  // Prevents traversal (e.g. ../../private/cnic/<user>/front.jpg or ../../../etc/passwd).
  const baseDir = join(process.cwd(), "uploads", "public");
  const filePath = normalize(join(baseDir, key));
  if (filePath !== baseDir && !filePath.startsWith(baseDir + sep)) {
    return NextResponse.json({ ok: false, error: "Invalid path" }, { status: 400 });
  }

  try {
    const data = await getObject("public", key);
    // Type from the bytes, not the extension: hosts without sharp store the
    // original JPEG/PNG under a .webp key.
    const sniffed = detectMimeType(data);
    if (!sniffed || sniffed === "application/pdf") {
      return NextResponse.json({ ok: false, error: "File not found" }, { status: 404 });
    }
    const contentType = sniffed;
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=31536000, immutable",
        // Never let the browser sniff a different type from the bytes.
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
      },
    });
  } catch {
    return NextResponse.json({ ok: false, error: "File not found" }, { status: 404 });
  }
}
