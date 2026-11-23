"use client";

/**
 * Error and loading screens for one section of the app (admin, employer,
 * shop management, chat). An error here keeps the rest of the shell — the
 * navbar, the admin sidebar — on screen, unlike the root error page.
 */
import Link from "next/link";

export function SegmentError({
  error,
  retry,
  homeHref,
  homeLabel,
}: {
  error: Error & { digest?: string };
  retry: () => void;
  homeHref: string;
  homeLabel: string;
}) {
  return (
    <div style={{ display: "flex", justifyContent: "center", padding: "clamp(40px, 8vw, 96px) 16px" }}>
      <div className="glass" role="alert" style={{ maxWidth: 460, width: "100%", borderRadius: 22, padding: "32px 28px", textAlign: "center" }}>
        <h1 style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: 24, color: "var(--ink)", margin: "0 0 8px" }}>
          This section couldn&apos;t load
        </h1>
        {/* Raw error messages can leak internals — keep the copy generic. */}
        <p style={{ fontSize: 14, color: "var(--ink-soft)", margin: "0 0 22px", lineHeight: 1.55 }}>
          It&apos;s usually temporary. Try again, or go back and pick up where you were.
        </p>
        <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={retry}
            style={{ minHeight: 44, padding: "0 24px", background: "var(--clay)", color: "var(--on-accent)", border: "none", borderRadius: 12, fontWeight: 700, fontSize: 14, cursor: "pointer", fontFamily: "var(--body)" }}
          >
            Try again
          </button>
          <Link
            href={homeHref}
            style={{ display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 20px", border: "1.5px solid var(--line)", borderRadius: 12, color: "var(--ink)", fontWeight: 600, fontSize: 14, textDecoration: "none" }}
          >
            {homeLabel}
          </Link>
        </div>
        {error.digest && <p style={{ fontSize: 12, color: "var(--ink-faint)", marginTop: 18 }}>Reference: {error.digest}</p>}
      </div>
    </div>
  );
}

export function SegmentLoading({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" aria-label={label} style={{ maxWidth: 1100, margin: "0 auto", padding: "clamp(24px, 4vw, 48px) 16px" }} className="animate-pulse">
      <div style={{ height: 12, width: 140, borderRadius: 6, background: "var(--paper-3)", marginBottom: 14 }} />
      <div style={{ height: 34, width: "60%", maxWidth: 420, borderRadius: 10, background: "var(--paper-3)", marginBottom: 28 }} />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 16 }}>
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="glass" style={{ height: 140, borderRadius: 18 }} />
        ))}
      </div>
    </div>
  );
}
