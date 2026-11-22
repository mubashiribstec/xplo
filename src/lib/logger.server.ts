/**
 * Server-side structured logger (Pino).
 *
 * Always writes JSON lines to stdout, which both targets collect: `docker
 * compose logs` on your own server, the Logs tab on Vercel. When LOG_TO_FILE
 * is "true" (docker-compose.yml sets it) it also writes daily-rotated files
 * under LOG_DIR, kept LOG_RETENTION_DAYS and capped at LOG_MAX_DIR_MB. Vercel
 * has no persistent disk, so files are never written there.
 *
 * Only loaded in the Node.js runtime (guarded in instrumentation.ts).
 * Never throws — all failures degrade silently.
 */

import pino from "pino";
import { join, resolve } from "path";
import { mkdirSync, readdirSync, statSync, unlinkSync } from "fs";

const LOG_DIR   = resolve(process.env.LOG_DIR   ?? "./logs");
const MAX_MB    = parseInt(process.env.LOG_MAX_DIR_MB       ?? "500", 10);
const RETAIN    = parseInt(process.env.LOG_RETENTION_DAYS   ?? "14",  10);

let _logger: pino.Logger | null = null;

function ensureLogDir() {
  mkdirSync(LOG_DIR, { recursive: true });
}

function evictOldLogs() {
  try {
    const now = Date.now();
    const cutoff = RETAIN * 24 * 60 * 60 * 1000;
    let totalBytes = 0;
    const files: Array<{ path: string; mtime: number; size: number }> = [];

    for (const name of readdirSync(LOG_DIR)) {
      if (!name.endsWith(".jsonl")) continue;
      const p = join(LOG_DIR, name);
      const st = statSync(p);
      if (now - st.mtimeMs > cutoff) {
        unlinkSync(p);
        continue;
      }
      totalBytes += st.size;
      files.push({ path: p, mtime: st.mtimeMs, size: st.size });
    }

    // Enforce total size cap — delete oldest first
    const maxBytes = MAX_MB * 1024 * 1024;
    if (totalBytes > maxBytes) {
      files.sort((a, b) => a.mtime - b.mtime);
      for (const f of files) {
        if (totalBytes <= maxBytes) break;
        unlinkSync(f.path);
        totalBytes -= f.size;
      }
    }
  } catch {
    // Log rotation errors must never crash the app
  }
}

const LOG_TO_FILE = process.env.LOG_TO_FILE === "true" && !process.env.VERCEL;

export async function initLogger(): Promise<pino.Logger> {
  if (_logger) return _logger;

  const streams: pino.StreamEntry[] = [{ level: "warn", stream: process.stdout }];

  if (LOG_TO_FILE) {
    try {
      ensureLogDir();
      evictOldLogs();
      // Daily eviction while the process is alive.
      setInterval(evictOldLogs, 24 * 60 * 60 * 1000).unref();

      // pino-roll is a CJS module whose module.exports is the roll() function,
      // taking one options object (including `file`).
      type RollFn = (options: {
        file: string;
        frequency?: string;
        mkdir?: boolean;
        size?: string;
      }) => Promise<NodeJS.WritableStream>;
      const pinoRollModule = await import("pino-roll");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const roll = ((pinoRollModule as any).default ?? pinoRollModule) as RollFn;
      const fileStream = await roll({
        file: join(LOG_DIR, "errors-{date}.jsonl"),
        frequency: "daily",
        mkdir: true,
        // 50 MB per file — total dir capped separately
        size: "50m",
      });
      streams.push({ level: "warn", stream: fileStream });
    } catch {
      // A read-only or full disk must not stop logging to stdout.
    }
  }

  _logger = pino(
    {
      level: "warn",
      timestamp: pino.stdTimeFunctions.isoTime,
      base: {
        pid: process.pid,
        hostname: process.env.HOSTNAME ?? "unknown",
      },
    },
    pino.multistream(streams),
  );

  return _logger;
}

export function getLogger(): pino.Logger | null {
  return _logger;
}
