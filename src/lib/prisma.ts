import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { sslForDatabaseUrl } from "@/lib/db-ssl";

declare global {
  var __prisma: PrismaClient | undefined;
}

const log: ("query" | "error" | "warn")[] =
  process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"];

/**
 * One client per server process (Docker) or per warm function instance
 * (Vercel). On Vercel with Supabase, DATABASE_URL should be the transaction
 * pooler URL (port 6543) so many short-lived instances share few connections;
 * `max` keeps each instance's pool small for the same reason.
 */
function createPrismaClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL!;
  const adapter = new PrismaPg({
    connectionString,
    ssl: sslForDatabaseUrl(connectionString),
    max: process.env.VERCEL ? 5 : 10,
  });
  return new PrismaClient({ adapter, log });
}

// Cached on globalThis so module re-evaluation (dev reloads) reuses the pool
// instead of opening new connections that are never closed.
export const prisma: PrismaClient = (globalThis.__prisma ??= createPrismaClient());
