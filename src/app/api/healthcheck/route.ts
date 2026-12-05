import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

declare global {
  var __healthRecorded: boolean | undefined;
}

export async function GET() {
  const checks: Record<string, "ok" | "fail"> = {};

  // DB check — lazy import to avoid build-time connection
  try {
    const { prisma } = await import("@/lib/prisma");
    await prisma.$queryRaw`SELECT 1`;
    checks.db = "ok";
    // Record one heartbeat per server instance in ops.deploy_check (present on
    // the Supabase deployment) for out-of-band deploy visibility. Optional.
    if (!globalThis.__healthRecorded) {
      globalThis.__healthRecorded = true;
      const { withVerifiedPoolerHost } = await import("@/lib/db-host");
      const host = new URL(withVerifiedPoolerHost(process.env.DATABASE_URL ?? "")).hostname;
      const detail = `runtime healthcheck ${process.env.COMMIT_REF?.slice(0, 7) ?? ""}`.trim();
      await prisma.$executeRaw`insert into ops.deploy_check (host, ok, detail) values (${host}, true, ${detail})`.catch(() => {});
    }
  } catch {
    checks.db = "fail";
  }

  // Redis check (optional — skipped when Redis isn't configured)
  try {
    const { kv } = await import("@/core/adapters/kv");
    if (kv) {
      const pong = await kv.ping();
      checks.redis = pong === "PONG" ? "ok" : "fail";
    }
  } catch {
    checks.redis = "fail";
  }

  const healthy = Object.values(checks).every((v) => v === "ok");
  return NextResponse.json(
    { status: healthy ? "ok" : "degraded", checks, ts: new Date().toISOString() },
    { status: healthy ? 200 : 503 }
  );
}
