// Sends queued push notifications (public.push_outbox) through Firebase Cloud
// Messaging (HTTP v1).
//
// Called by the database (pg_net) right after a row is queued, with
// {"id": "<outbox id>"}. The request carries no secret and is not trusted: the
// function only ever sends rows that are already in the outbox and unsent,
// read with its own service-role key. Each call also sweeps up to 20 older
// unsent rows, so a missed call is retried by the next one.
//
// Secrets (Supabase dashboard -> Edge Functions -> Secrets, never in git):
//   FCM_SERVICE_ACCOUNT  the Firebase service-account JSON (whole file)
// Provided by Supabase automatically: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
//
// Deploy with JWT verification off (the database calls it without a user):
//   supabase functions deploy push --no-verify-jwt

import { createClient } from "jsr:@supabase/supabase-js@2";

type OutboxRow = {
  id: string;
  user_id: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  attempts: number;
  created_at: string;
};

type ServiceAccount = { client_email: string; private_key: string; project_id: string };

const MAX_ATTEMPTS = 5;
const MAX_AGE_MS = 24 * 60 * 60 * 1000; // a day-old push is no longer useful

const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

let cachedToken: { value: string; expiresAt: number } | null = null;

function b64url(bytes: Uint8Array | string): string {
  const s = typeof bytes === "string" ? bytes : String.fromCharCode(...bytes);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function accessToken(sa: ServiceAccount): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  }));
  const pem = sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claims}`)),
  );
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${b64url(sig)}`,
    }),
  });
  if (!res.ok) throw new Error(`Google token request failed: ${res.status}`);
  const json = await res.json() as { access_token: string; expires_in: number };
  cachedToken = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
  return json.access_token;
}

// FCM data values must be strings.
function stringData(data: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(data ?? {})) {
    if (v !== null && v !== undefined) out[k] = typeof v === "string" ? v : JSON.stringify(v);
  }
  return out;
}

async function sendOne(sa: ServiceAccount, token: string, row: OutboxRow): Promise<"ok" | "gone" | string> {
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken(sa)}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: row.title, body: row.body },
        data: stringData(row.data),
        android: { priority: "HIGH", notification: { channel_id: "xplosale_default" } },
      },
    }),
  });
  if (res.ok) return "ok";
  const text = await res.text();
  // The app was uninstalled or the token rotated: forget the token.
  if (res.status === 404 || text.includes("UNREGISTERED")) return "gone";
  return `FCM ${res.status}: ${text.slice(0, 200)}`;
}

async function processRow(sa: ServiceAccount, row: OutboxRow): Promise<boolean> {
  // Claim the row: only one caller sends it even if two calls overlap.
  const { data: claimed } = await db.from("push_outbox")
    .update({ attempts: row.attempts + 1 })
    .eq("id", row.id).eq("attempts", row.attempts).is("sent_at", null)
    .select("id");
  if (!claimed?.length) return false;

  if (Date.now() - new Date(row.created_at).getTime() > MAX_AGE_MS) {
    await db.from("push_outbox").update({ last_error: "expired" , attempts: MAX_ATTEMPTS }).eq("id", row.id);
    return false;
  }

  const { data: tokens } = await db.from("push_tokens").select("token").eq("user_id", row.user_id);
  let sent = 0;
  let lastError: string | null = null;
  for (const { token } of tokens ?? []) {
    const result = await sendOne(sa, token, row);
    if (result === "ok") sent++;
    else if (result === "gone") await db.from("push_tokens").delete().eq("token", token);
    else lastError = result;
  }
  if (sent > 0 || !tokens?.length || lastError === null) {
    await db.from("push_outbox").update({ sent_at: new Date().toISOString(), last_error: lastError }).eq("id", row.id);
    return sent > 0;
  }
  await db.from("push_outbox").update({ last_error: lastError }).eq("id", row.id);
  return false;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const raw = Deno.env.get("FCM_SERVICE_ACCOUNT");
  if (!raw) {
    // Not set up yet: leave rows queued; they are sent once the secret exists.
    return Response.json({ sent: 0, reason: "FCM_SERVICE_ACCOUNT is not set" });
  }
  let sa: ServiceAccount;
  try {
    sa = JSON.parse(raw);
  } catch {
    return Response.json({ sent: 0, reason: "FCM_SERVICE_ACCOUNT is not valid JSON" }, { status: 500 });
  }

  let requested: string | null = null;
  try {
    const body = await req.json() as { id?: unknown };
    if (typeof body.id === "string" && body.id.length <= 64) requested = body.id;
  } catch { /* sweep only */ }

  const { data: pending, error } = await db.from("push_outbox")
    .select("id, user_id, title, body, data, attempts, created_at")
    .is("sent_at", null).lt("attempts", MAX_ATTEMPTS)
    .order("created_at", { ascending: true }).limit(20);
  if (error) return Response.json({ sent: 0, reason: "outbox read failed" }, { status: 500 });

  const rows = (pending ?? []) as OutboxRow[];
  if (requested && !rows.some((r) => r.id === requested)) {
    const { data: one } = await db.from("push_outbox")
      .select("id, user_id, title, body, data, attempts, created_at")
      .eq("id", requested).is("sent_at", null).lt("attempts", MAX_ATTEMPTS).maybeSingle();
    if (one) rows.unshift(one as OutboxRow);
  }

  let sent = 0;
  for (const row of rows) {
    try {
      if (await processRow(sa, row)) sent++;
    } catch (e) {
      await db.from("push_outbox").update({ last_error: String(e).slice(0, 300) }).eq("id", row.id);
    }
  }
  return Response.json({ sent, checked: rows.length });
});
