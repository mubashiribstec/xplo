import { describe, it, expect } from "vitest";
import sharp from "sharp";
import { imageDimensions, stripImageMetadata, passthroughImage, detectMimeType } from "@/core/media/pipeline";

const EXIF = { IFD0: { Copyright: "secret-owner" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "31/1 30/1 0/1" } };

async function make(format: "jpeg" | "png" | "webp", w = 37, h = 23) {
  const img = sharp({ create: { width: w, height: h, channels: 3, background: { r: 200, g: 80, b: 50 } } });
  return img.withExif(EXIF)[format]().toBuffer();
}

describe("image passthrough (no sharp at runtime)", () => {
  for (const format of ["jpeg", "png", "webp"] as const) {
    it(`reads ${format} dimensions and strips EXIF`, async () => {
      const buf = await make(format);
      const mime = detectMimeType(buf)!;
      expect(mime).toBe(`image/${format}`);
      expect(imageDimensions(buf, mime)).toEqual({ width: 37, height: 23 });

      const before = await sharp(buf).metadata();
      if (format !== "png") expect(before.exif).toBeDefined();

      const out = stripImageMetadata(buf, mime);
      const after = await sharp(out).metadata(); // still a valid image
      expect(after.width).toBe(37);
      expect(after.height).toBe(23);
      expect(after.exif).toBeUndefined();
      expect(out.includes(Buffer.from("secret-owner"))).toBe(false);
    });
  }

  it("passthroughImage returns the original type and size", async () => {
    const buf = await make("jpeg", 120, 80);
    const r = passthroughImage(buf);
    expect(r).toMatchObject({ width: 120, height: 80, contentType: "image/jpeg" });
  });

  it("rejects non-images", () => {
    expect(() => passthroughImage(Buffer.from("%PDF-1.4 hello"))).toThrow();
  });
});
