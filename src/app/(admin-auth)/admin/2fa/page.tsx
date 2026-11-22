"use client";

import { Suspense, useEffect, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { safeInternalPath } from "@/lib/safe-redirect";
import { signOutAndClear } from "@/lib/sw-client";

type Setup = { secret: string; qrSvg: string };

const card: React.CSSProperties = {
  width: "100%",
  maxWidth: 420,
  background: "#1e293b",
  border: "1px solid #334155",
  borderRadius: 18,
  padding: "36px 32px",
  display: "flex",
  flexDirection: "column",
  gap: 20,
};

const input: React.CSSProperties = {
  width: "100%",
  padding: "12px 14px",
  background: "#0f172a",
  border: "1.5px solid #334155",
  borderRadius: 10,
  fontSize: 22,
  letterSpacing: "0.4em",
  textAlign: "center",
  fontFamily: "var(--body)",
  color: "#f1f5f9",
  boxSizing: "border-box",
};

async function api<T>(path: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
  const res = await fetch(path, { ...init, headers: { "Content-Type": "application/json" } });
  const json = (await res.json().catch(() => ({}))) as { data?: T; error?: string };
  return { ok: res.ok, status: res.status, data: json.data, error: json.error };
}

function TwoFactor() {
  const router = useRouter();
  const params = useSearchParams();
  const { update } = useSession();
  const next = safeInternalPath(params.get("callbackUrl"), "/admin");

  const [enrolled, setEnrolled] = useState<boolean | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      const status = await api<{ enrolled: boolean }>("/api/admin/2fa/setup");
      if (!status.ok || !status.data) {
        setError(status.status === 403 ? "This account is not an admin." : "Could not load two-factor settings.");
        setEnrolled(false);
        return;
      }
      setEnrolled(status.data.enrolled);
      if (!status.data.enrolled) {
        const started = await api<Setup>("/api/admin/2fa/setup", { method: "POST" });
        if (started.ok && started.data) setSetup(started.data);
        else setError(started.error ?? "Could not start two-factor setup.");
      }
    })();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const result = await api("/api/admin/2fa/verify", { method: "POST", body: JSON.stringify({ code }) });
    if (!result.ok) {
      setBusy(false);
      setCode("");
      setError(result.error ?? "Verification failed.");
      return;
    }
    // The server recorded the verification for this session; refreshing the
    // session token picks it up (auth.config.ts, trigger "update"). update()
    // with no argument only re-reads the session: the argument makes it a
    // POST, which is what runs the jwt callback with trigger "update". The
    // value itself is ignored — the server decides from its own record.
    await update({});
    router.replace(next);
    router.refresh();
  }

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#0f172a", padding: 20 }}>
      <div style={card}>
        <div style={{ textAlign: "center" }}>
          <h1 style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: 22, color: "#f1f5f9", margin: "0 0 6px" }}>
            Two-factor sign-in
          </h1>
          <p style={{ fontSize: 13, color: "#94a3b8", margin: 0, lineHeight: 1.6 }}>
            {enrolled === null
              ? "Loading…"
              : enrolled
                ? "Enter the 6-digit code from your authenticator app."
                : "Admin accounts need a second factor. Scan this code with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…), then enter the code it shows."}
          </p>
        </div>

        {setup && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
            <div
              aria-label="QR code for your authenticator app"
              role="img"
              style={{ background: "#fff", borderRadius: 12, padding: 8, lineHeight: 0 }}
              dangerouslySetInnerHTML={{ __html: setup.qrSvg.replace("<svg ", '<svg style="display:block;width:200px;height:200px" ') }}
            />
            <p style={{ fontSize: 12, color: "#94a3b8", margin: 0, textAlign: "center" }}>
              Can&apos;t scan? Enter this key:{" "}
              <code style={{ color: "#f1f5f9", wordBreak: "break-all" }}>{setup.secret}</code>
            </p>
          </div>
        )}

        {enrolled !== null && (
          <form onSubmit={(e) => void submit(e)} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <label htmlFor="totp" style={{ fontSize: 12, fontWeight: 600, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Code
            </label>
            <input
              id="totp"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              placeholder="000000"
              style={input}
            />
            {error && <p role="alert" style={{ fontSize: 13, color: "#f87171", margin: 0, textAlign: "center" }}>{error}</p>}
            <button
              type="submit"
              disabled={busy || code.length !== 6}
              style={{
                padding: "12px 0",
                background: "var(--clay)",
                color: "white",
                border: "none",
                borderRadius: 10,
                fontSize: 14,
                fontWeight: 700,
                cursor: busy || code.length !== 6 ? "not-allowed" : "pointer",
                opacity: busy || code.length !== 6 ? 0.5 : 1,
              }}
            >
              {busy ? "Checking…" : "Verify"}
            </button>
          </form>
        )}

        <button
          type="button"
          onClick={() => void signOutAndClear(signOut)}
          style={{ background: "none", border: "none", color: "#64748b", fontSize: 12, cursor: "pointer" }}
        >
          Sign out
        </button>
      </div>
    </main>
  );
}

export default function AdminTwoFactorPage() {
  return (
    <Suspense>
      <TwoFactor />
    </Suspense>
  );
}
