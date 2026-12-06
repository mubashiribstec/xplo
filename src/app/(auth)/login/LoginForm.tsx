"use client";

import { signIn } from "next-auth/react";
import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import type { SignInMethods } from "@/core/auth/sign-in-methods";

interface Props {
  postLogin: string;
  methods: SignInMethods;
  register: boolean;
  /** Auth.js error code from ?error=… */
  error: string | null;
  /** Auth.js sends visitors back with ?sent=1 after mailing a link. */
  sent: boolean;
}

const ERROR_KEYS: Record<string, "errorLinkExpired" | "errorAccountLinked" | "errorGeneric"> = {
  Verification: "errorLinkExpired",
  OAuthAccountNotLinked: "errorAccountLinked",
};

const buttonBase: React.CSSProperties = {
  width: "100%",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 12,
  padding: "14px 0",
  borderRadius: 12,
  fontSize: 15,
  fontWeight: 600,
  fontFamily: "var(--body)",
};

export default function LoginForm({ postLogin, methods, register, error, sent }: Props) {
  const t = useTranslations("auth");
  const [googleLoading, setGoogleLoading] = useState(false);
  const [email, setEmail] = useState("");
  const [emailState, setEmailState] = useState<"idle" | "sending" | "sent" | "failed">(sent ? "sent" : "idle");
  const none = !methods.google && !methods.email;

  async function handleGoogle() {
    setGoogleLoading(true);
    await signIn("google", { redirectTo: postLogin });
  }

  async function handleEmail(e: React.FormEvent) {
    e.preventDefault();
    setEmailState("sending");
    const res = await signIn("resend", { email: email.trim(), redirect: false, redirectTo: postLogin }).catch(() => null);
    setEmailState(res && !res.error ? "sent" : "failed");
  }

  const errorKey = error ? (ERROR_KEYS[error] ?? "errorGeneric") : null;

  return (
    <main
      className="aurora"
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px 16px",
        fontFamily: "var(--body)",
      }}
    >
      <div
        className="glass"
        style={{
          width: "100%",
          maxWidth: 420,
          borderRadius: 24,
          padding: "clamp(32px, 5vw, 48px) clamp(24px, 5vw, 44px)",
          display: "flex",
          flexDirection: "column",
          gap: 24,
        }}
      >
        <div style={{ textAlign: "center" }}>
          <Link
            href="/"
            style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: 22, letterSpacing: "-0.03em", color: "var(--ink)", textDecoration: "none" }}
          >
            Xplosale
          </Link>
        </div>

        <div style={{ textAlign: "center" }}>
          <h1
            style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: 28, letterSpacing: "-0.03em", color: "var(--ink)", margin: "0 0 6px", lineHeight: 1.15 }}
          >
            {register ? t("titleRegister") : t("title")}
          </h1>
          <p style={{ fontSize: 14, color: "var(--ink-soft)", margin: 0 }}>{register ? t("subtitleRegister") : t("subtitle")}</p>
        </div>

        {errorKey && (
          <p role="alert" style={{ margin: 0, padding: "10px 14px", borderRadius: 12, fontSize: 14, background: "var(--clay-soft, #fbeee9)", color: "var(--clay-text)" }}>
            {t(errorKey)}
          </p>
        )}

        {none ? (
          <div role="status" style={{ padding: "16px 18px", borderRadius: 14, border: "1px solid var(--line)", background: "var(--white)", fontSize: 14, lineHeight: 1.55, color: "var(--ink-soft)" }}>
            <strong style={{ display: "block", color: "var(--ink)", marginBottom: 4 }}>{t("unavailableTitle")}</strong>
            {t("unavailableBody")}
            <div style={{ display: "flex", gap: 14, marginTop: 10, flexWrap: "wrap" }}>
              <Link href="/m" style={{ color: "var(--clay-text)", fontWeight: 700 }}>{t("browseMarketplace")}</Link>
              <Link href="/jobs" style={{ color: "var(--clay-text)", fontWeight: 700 }}>{t("browseJobs")}</Link>
              <Link href="/shops" style={{ color: "var(--clay-text)", fontWeight: 700 }}>{t("browseShops")}</Link>
            </div>
          </div>
        ) : (
          <>
            {methods.google ? (
              <button
                type="button"
                onClick={() => void handleGoogle()}
                disabled={googleLoading}
                style={{
                  ...buttonBase,
                  background: "var(--white)",
                  border: "1.5px solid var(--line)",
                  color: "var(--ink)",
                  cursor: googleLoading ? "wait" : "pointer",
                  opacity: googleLoading ? 0.7 : 1,
                }}
              >
                {googleLoading ? (
                  <span style={{ fontSize: 14, color: "var(--ink-soft)" }}>{t("redirecting")}</span>
                ) : (
                  <>
                    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                    </svg>
                    {t("google")}
                  </>
                )}
              </button>
            ) : (
              <p style={{ margin: 0, fontSize: 13, color: "var(--ink-soft)", textAlign: "center" }}>{t("googleUnavailable")}</p>
            )}

            {methods.google && methods.email && (
              <div aria-hidden="true" style={{ display: "flex", alignItems: "center", gap: 10, color: "var(--ink-soft)", fontSize: 12 }}>
                <span style={{ flex: 1, height: 1, background: "var(--line)" }} />
                {t("or")}
                <span style={{ flex: 1, height: 1, background: "var(--line)" }} />
              </div>
            )}

            {methods.email ? (
              emailState === "sent" ? (
                <div role="status" style={{ padding: "14px 16px", borderRadius: 14, border: "1px solid var(--line)", background: "var(--white)", fontSize: 14, lineHeight: 1.55 }}>
                  <strong style={{ display: "block", color: "var(--ink)", marginBottom: 2 }}>{t("checkInbox")}</strong>
                  <span style={{ color: "var(--ink-soft)" }}>{email ? t("linkSentTo", { email }) : t("linkSent")}</span>
                </div>
              ) : (
                <form onSubmit={(e) => void handleEmail(e)} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <label htmlFor="login-email" style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>
                    {t("emailLabel")}
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="email"
                    inputMode="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    style={{ width: "100%", padding: "13px 14px", borderRadius: 12, border: "1.5px solid var(--line)", background: "var(--white)", color: "var(--ink)", fontSize: 15, fontFamily: "var(--body)" }}
                  />
                  <button
                    type="submit"
                    disabled={emailState === "sending"}
                    style={{ ...buttonBase, border: "none", background: "var(--clay)", color: "var(--on-accent)", cursor: emailState === "sending" ? "wait" : "pointer" }}
                  >
                    {emailState === "sending" ? t("sending") : t("emailButton")}
                  </button>
                  {emailState === "failed" && (
                    <p role="alert" style={{ margin: 0, fontSize: 13, color: "var(--clay-text)" }}>{t("emailFailed")}</p>
                  )}
                </form>
              )
            ) : (
              <p style={{ margin: 0, fontSize: 13, color: "var(--ink-soft)", textAlign: "center" }}>{t("emailUnavailable")}</p>
            )}
          </>
        )}

        <p style={{ fontSize: 12, color: "var(--ink-soft)", margin: 0, textAlign: "center" }}>
          {t.rich("agree", {
            terms: (chunks) => <Link href="/terms" style={{ color: "var(--ink)", textDecoration: "underline" }}>{chunks}</Link>,
            privacy: (chunks) => <Link href="/privacy" style={{ color: "var(--ink)", textDecoration: "underline" }}>{chunks}</Link>,
          })}
        </p>
      </div>
    </main>
  );
}
