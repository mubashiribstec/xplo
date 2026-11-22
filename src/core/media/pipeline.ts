import { isCloudflareRuntime } from '@/lib/runtime';

const MAGIC: Record<string, number[][]> = {
  'image/jpeg': [[0xFF, 0xD8, 0xFF]],
  'image/png':  [[0x89, 0x50, 0x4E, 0x47]],
  'image/webp': [[0x52, 0x49, 0x46, 0x46]],
  'application/pdf': [[0x25, 0x50, 0x44, 0x46]],
};

export const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
export const MAX_PDF_SIZE   =  5 * 1024 * 1024;

export function detectMimeType(buf: Buffer): string | null {
  for (const [mime, patterns] of Object.entries(MAGIC)) {
    for (const pattern of patterns) {
      if (pattern.every((b, i) => buf[i] === b)) {
        if (mime === 'image/webp') {
          const marker = buf.slice(8, 12).toString('ascii');
          if (marker !== 'WEBP') continue;
        }
        return mime;
      }
    }
  }
  return null;
}

export interface ProcessedImage {
  data: Buffer;
  width: number;
  height: number;
  contentType: 'image/webp' | 'image/jpeg' | 'image/png';
}

/**
 * Resize + re-encode to WebP with sharp (also strips EXIF). Where sharp can't
 * run (Cloudflare Workers), fall back to storing the original image with its
 * metadata (EXIF GPS etc.) stripped and dimensions read from the header.
 */
export async function processImage(
  buf: Buffer,
  opts: { maxWidth: number; maxHeight: number }
): Promise<ProcessedImage> {
  if (!isCloudflareRuntime()) {
    try {
      // Non-literal specifier: bundlers (Cloudflare's included) must not try to
      // bundle the native module; Node resolves it from node_modules at runtime.
      const sharpModule = 'sharp';
      const sharp = ((await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ sharpModule)) as { default: typeof import('sharp').default }).default;
      const { data, info } = await sharp(buf)
        .resize(opts.maxWidth, opts.maxHeight, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 85 })
        .toBuffer({ resolveWithObject: true });
      return { data, width: info.width, height: info.height, contentType: 'image/webp' };
    } catch (e) {
      // sharp unavailable on this host — use the passthrough below.
      if (!(e instanceof Error) || !/sharp|Cannot find module|Could not load/i.test(e.message)) throw e;
    }
  }
  return passthroughImage(buf);
}

export function passthroughImage(buf: Buffer): ProcessedImage {
  const mime = detectMimeType(buf);
  if (mime !== 'image/jpeg' && mime !== 'image/png' && mime !== 'image/webp') {
    throw new Error('Unsupported image type');
  }
  const data = stripImageMetadata(buf, mime);
  const dims = imageDimensions(data, mime);
  if (!dims) throw new Error('Could not read image dimensions');
  return { data, width: dims.width, height: dims.height, contentType: mime };
}

/** Width/height from the image header (JPEG SOF, PNG IHDR, WebP VP8/VP8L/VP8X). */
export function imageDimensions(buf: Buffer, mime: string): { width: number; height: number } | null {
  try {
    if (mime === 'image/png') {
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    }
    if (mime === 'image/jpeg') {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const marker = buf[i + 1];
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
        const len = buf.readUInt16BE(i + 2);
        // SOF0..SOF15 except DHT (C4), JPG (C8), DAC (CC)
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
          return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
        }
        i += 2 + len;
      }
      return null;
    }
    if (mime === 'image/webp') {
      const chunk = buf.toString('ascii', 12, 16);
      if (chunk === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
      if (chunk === 'VP8L') {
        const b = buf.readUInt32LE(21);
        return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
      }
      if (chunk === 'VP8X') return { width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 };
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Removes metadata that can identify people/places (EXIF incl. GPS, XMP,
 * comments) without decoding pixels: JPEG APP1/APP13/COM segments, PNG
 * eXIf/tEXt/iTXt/zTXt chunks, WebP EXIF/XMP chunks.
 */
export function stripImageMetadata(buf: Buffer, mime: string): Buffer {
  if (mime === 'image/jpeg') {
    const parts: Buffer[] = [buf.subarray(0, 2)];
    let i = 2;
    while (i + 4 <= buf.length && buf[i] === 0xff) {
      const marker = buf[i + 1];
      if (marker === 0xda) break; // start of scan: rest is image data
      const len = buf.readUInt16BE(i + 2);
      const isMeta = marker === 0xe1 || marker === 0xed || marker === 0xfe;
      if (!isMeta) parts.push(buf.subarray(i, i + 2 + len));
      i += 2 + len;
    }
    parts.push(buf.subarray(i));
    return Buffer.concat(parts);
  }
  if (mime === 'image/png') {
    const parts: Buffer[] = [buf.subarray(0, 8)];
    let i = 8;
    while (i + 12 <= buf.length) {
      const len = buf.readUInt32BE(i);
      const type = buf.toString('ascii', i + 4, i + 8);
      const end = i + 12 + len;
      if (!['eXIf', 'tEXt', 'iTXt', 'zTXt'].includes(type)) parts.push(buf.subarray(i, end));
      i = end;
      if (type === 'IEND') break;
    }
    return Buffer.concat(parts);
  }
  if (mime === 'image/webp' && buf.toString('ascii', 12, 16) === 'VP8X') {
    const parts: Buffer[] = [];
    let i = 12;
    while (i + 8 <= buf.length) {
      const type = buf.toString('ascii', i, i + 4);
      const len = buf.readUInt32LE(i + 4);
      const end = i + 8 + len + (len % 2);
      if (type === 'VP8X') {
        // Clear the EXIF (0x08) and XMP (0x04) flags since those chunks are dropped.
        const chunk = Buffer.from(buf.subarray(i, end));
        chunk[8] = chunk[8] & ~0x0c;
        parts.push(chunk);
      } else if (type !== 'EXIF' && type !== 'XMP ') {
        parts.push(buf.subarray(i, end));
      }
      i = end;
    }
    const body = Buffer.concat(parts);
    const header = Buffer.alloc(12);
    header.write('RIFF', 0, 'ascii');
    header.writeUInt32LE(body.length + 4, 4);
    header.write('WEBP', 8, 'ascii');
    return Buffer.concat([header, body]);
  }
  return buf;
}
