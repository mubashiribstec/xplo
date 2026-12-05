"use client";

import Link from "next/link";

export default function Error({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  return (
    <main style={{ minHeight: "100vh", background: "var(--paper)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "var(--body)" }}>
      <div style={{ textAlign: "center", padding: "40px 24px", maxWidth: 440 }}>
        <p style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: 64, color: "var(--clay)", margin: 0, lineHeight: 1 }}>Oops</p>
        <h1 style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: 28, color: "var(--ink)", margin: "16px 0 8px" }}>
          Something went wrong
        </h1>
        {/* Raw error messages can leak internals — keep the copy generic. */}
        <p style={{ fontSize: 14, color: "var(--ink-soft)", margin: "0 0 24px" }}>
          This page couldn&apos;t load. It&apos;s usually temporary — try again, or head back home.
        </p>
        <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
          <button
            onClick={() => unstable_retry()}
            style={{ minHeight: 46, padding: "0 28px", background: "var(--clay)", color: "var(--on-accent)", border: "none", borderRadius: 12, fontWeight: 600, fontSize: 15, cursor: "pointer", fontFamily: "var(--body)" }}
          >
            Try again
          </button>
          <Link
            href="/"
            style={{ display: "inline-flex", alignItems: "center", minHeight: 46, padding: "0 24px", border: "1.5px solid var(--line)", borderRadius: 12, color: "var(--ink)", fontWeight: 600, fontSize: 15, textDecoration: "none" }}
          >
            Go home
          </Link>
        </div>
        {error.digest && (
          <p style={{ fontSize: 12, color: "var(--ink-faint)", marginTop: 20 }}>Reference: {error.digest}</p>
        )}
      </div>
    </main>
  );
}
