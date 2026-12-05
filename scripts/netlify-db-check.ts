/**
 * Pre-build database check for Netlify production deploys.
 *
 * 1. Connects with the same verified-TLS settings the app uses at runtime.
 * 2. Supabase regions run several pooler clusters (aws-0-*, aws-1-*, …) and a
 *    project lives on exactly one; the host can't be derived from the region.
 *    If DATABASE_URL names the wrong cluster ("Tenant or user not found"), the
 *    region's other clusters are probed.
 * 3. The working host is written to src/generated/db-host.json, which the app
 *    bundles (src/lib/db-host.ts) — so a wrong cluster in DATABASE_URL is
 *    corrected at build time with no runtime cost.
 * 4. The outcome is recorded in ops.deploy_check for out-of-band visibility.
 *
 * Connection problems are reported loudly but don't fail the build: a
 * transient network blip at build time shouldn't block a deploy. A missing
 * DATABASE_URL does fail it (the app can't run without one).
 *
 * Run: tsx scripts/netlify-db-check.ts
 */
import { writeFileSync } from "fs";
import { resolve } from "path";
import { Client } from "pg";
import { sslForDatabaseUrl } from "../src/lib/db-ssl";
import { poolerCandidates } from "../src/lib/db-host";

type Attempt = { ok: true; client: Client } | { ok: false; error: string; wrongCluster: boolean };

async function tryConnect(url: string): Promise<Attempt> {
  const client = new Client({
    connectionString: url,
    ssl: sslForDatabaseUrl(url),
    connectionTimeoutMillis: 10_000,
  });
  try {
    await client.connect();
    await client.query("select 1");
    return { ok: true, client };
  } catch (e) {
    await client.end().catch(() => {});
    const error = e instanceof Error ? e.message : String(e);
    return { ok: false, error, wrongCluster: /tenant or user not found/i.test(error) };
  }
}

async function record(client: Client, host: string, detail: string): Promise<void> {
  await client
    .query("insert into ops.deploy_check (host, ok, detail) values ($1, true, $2)", [host, detail])
    .catch((e: unknown) => console.warn("[db-check] could not record result:", e instanceof Error ? e.message : e));
}

function writeVerifiedHost(host: string | null): void {
  const file = resolve(process.cwd(), "src/generated/db-host.json");
  writeFileSync(file, JSON.stringify({ poolerHost: host }, null, 2) + "\n");
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("[db-check] DATABASE_URL is not set in the Netlify environment (needs the 'Builds' and 'Functions' scopes).");
    process.exit(1);
  }
  const configured = new URL(url).hostname;
  const commit = process.env.COMMIT_REF?.slice(0, 7) ?? "local";
  const failures: string[] = [];

  for (const host of poolerCandidates(configured)) {
    const candidate = new URL(url);
    candidate.hostname = host;
    const attempt = await tryConnect(candidate.toString());
    if (attempt.ok) {
      const note = host === configured ? "" : ` (DATABASE_URL names ${configured}; using ${host})`;
      await record(attempt.client, host, `build ${commit}: connected with verified TLS${note}`);
      await attempt.client.end();
      writeVerifiedHost(host);
      console.log(`[db-check] OK — ${host} (verified TLS)${note}`);
      return;
    }
    failures.push(`${host}: ${attempt.error}`);
    // Only a wrong-cluster answer means another cluster might work; DNS
    // failures for nonexistent cluster indexes are expected and skipped.
    if (!attempt.wrongCluster && !/ENOTFOUND|EAI_AGAIN/.test(attempt.error) && host === configured) {
      break;
    }
  }

  writeVerifiedHost(null);
  console.warn("[db-check] WARNING — could not connect to the database. The site will deploy, but pages that need the database will fail until this is fixed:");
  for (const f of failures) console.warn(`[db-check]   ${f}`);
}

void main();
