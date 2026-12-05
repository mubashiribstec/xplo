import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { sslForDatabaseUrl } from "@/lib/db-ssl";
import { withVerifiedPoolerHost } from "@/lib/db-host";
import { cloudflareContext } from "@/lib/cloudflare";
import { isCloudflareRuntime } from "@/lib/runtime";

declare global {
  var __prisma: PrismaClient | undefined;
}

const log: ("query" | "error" | "warn")[] =
  process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"];

function createPrismaClient(): PrismaClient {
  const connectionString = withVerifiedPoolerHost(process.env.DATABASE_URL!);
  const adapter = new PrismaPg({ connectionString, ssl: sslForDatabaseUrl(connectionString) });
  return new PrismaClient({ adapter, log });
}

// ─── Cloudflare Workers ──────────────────────────────────────────────────────
// Workers can't reuse a socket across requests, so each request gets its own
// client (keyed by the request's ExecutionContext). Connections go through
// Hyperdrive, which pools them near the database and handles TLS to Supabase;
// the Worker→Hyperdrive hop is internal, so no client-side TLS config here.
const requestClients = new WeakMap<object, PrismaClient>();

function requestClient(): PrismaClient {
  const cf = cloudflareContext();
  if (!cf) throw new Error("Cloudflare context unavailable");
  let client = requestClients.get(cf.ctx);
  if (!client) {
    const hyperdrive = cf.env.HYPERDRIVE?.connectionString;
    const connectionString = hyperdrive ?? withVerifiedPoolerHost(process.env.DATABASE_URL!);
    const adapter = new PrismaPg({
      connectionString,
      ssl: hyperdrive ? undefined : sslForDatabaseUrl(connectionString),
      max: 5,
    });
    client = new PrismaClient({ adapter, log });
    requestClients.set(cf.ctx, client);
  }
  return client;
}

/** Forwards every property access to the current request's client. */
const cloudflarePrisma = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = requestClient();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

export const prisma: PrismaClient = isCloudflareRuntime()
  ? cloudflarePrisma
  : (globalThis.__prisma ??= createPrismaClient());
// Off Cloudflare the client is cached on globalThis across module
// re-evaluations; otherwise repeated module loads construct new
// PrismaClient/pg pools that are never reused, exhausting connections.
