"use client";

import React, { useRef, useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { RTL_LOCALES } from "@/i18n/locales";
import { useSession, signOut } from "next-auth/react";
import { signOutAndClear } from "@/lib/sw-client";
import { NotificationBell } from "@/components/shared/NotificationBell";
import LanguageSwitcher from "@/components/shared/LanguageSwitcher";
import ThemeToggle from "@/components/shared/ThemeToggle";

/* ─── Logo ───────────────────────────────────────────────────────────────── */
function Logo() {
  const t = useTranslations("nav");
  return (
    <Link href="/" aria-label={t("home")} style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none", color: "inherit" }}>
      <div style={{ width: 36, height: 36, borderRadius: 10, background: "var(--clay)", display: "grid", placeItems: "center", flexShrink: 0 }}>
        <span style={{ fontFamily: "var(--display)", fontSize: 20, fontWeight: 800, color: "var(--white)", lineHeight: 1 }}>X</span>
      </div>
      <span style={{ fontFamily: "var(--display)", fontSize: 19, fontWeight: 800, letterSpacing: "-.02em", color: "var(--ink)" }}>
        Xplosale
      </span>
    </Link>
  );
}

/* ─── Nav links ──────────────────────────────────────────────────────────── */
const NAV_LINKS = [
  { href: "/m",     key: "marketplace" },
  { href: "/jobs",  key: "jobs" },
  { href: "/shops", key: "shops" },
] as const;

/** Anyone can start posting a job: visitors sign in first, then land on the form. */
function postJobHref(signedIn: boolean) {
  return signedIn ? "/me/employer/jobs/new" : "/login?callbackUrl=/me/employer/jobs/new";
}

function MessagesLink() {
  const t = useTranslations("nav");
  return (
    <Link
      href="/chat"
      aria-label={t("messages")}
      title={t("messages")}
      style={{ display: "grid", placeItems: "center", width: 40, height: 40, borderRadius: 999, color: "var(--ink-soft)", textDecoration: "none" }}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    </Link>
  );
}

const drawerLink: React.CSSProperties = {
  display: "flex", alignItems: "center", minHeight: 44, padding: "0 14px", borderRadius: 8,
  fontSize: 15, fontWeight: 600, color: "var(--ink-soft)", textDecoration: "none",
};

/* ─── User dropdown ─────────────────────────────────────────────────────── */
function UserDropdown({ name, image, role }: { name: string; image?: string | null; role: string }) {
  const t = useTranslations("nav");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function close(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="true"
        aria-expanded={open}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "6px 14px",
          borderRadius: 999,
          border: "1.5px solid var(--line)",
          background: "var(--white)",
          cursor: "pointer",
          color: "var(--ink)",
          fontSize: 14,
          fontWeight: 500,
          fontFamily: "var(--body)",
        }}
      >
        {image ? (
          <Image src={image} alt={name} width={26} height={26} style={{ borderRadius: "50%", objectFit: "cover" }} />
        ) : (
          <span style={{ width: 26, height: 26, borderRadius: "50%", background: "var(--clay)", display: "grid", placeItems: "center", color: "var(--on-accent)", fontSize: 12, fontWeight: 700 }}>
            {(name ?? "U")[0].toUpperCase()}
          </span>
        )}
        {name.split(" ")[0]}
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 8px)",
            insetInlineEnd: 0,
            minWidth: 180,
            background: "var(--white)",
            border: "1px solid var(--line)",
            borderRadius: 14,
            boxShadow: "var(--shadow-lg)",
            overflow: "hidden",
            zIndex: 200,
          }}
        >
          <Link
            href="/me"
            onClick={() => setOpen(false)}
            style={{ display: "block", padding: "11px 16px", fontSize: 14, color: "var(--ink)", textDecoration: "none", fontFamily: "var(--body)", fontWeight: 500 }}
          >
            {t("myProfile")}
          </Link>
          <Link
            href="/shops/manage"
            onClick={() => setOpen(false)}
            style={{ display: "block", padding: "11px 16px", fontSize: 14, color: "var(--ink-soft)", textDecoration: "none", fontFamily: "var(--body)", fontWeight: 500, borderTop: "1px solid var(--line)" }}
          >
            {t("myShops")}
          </Link>
          <Link
            href="/me/settings"
            onClick={() => setOpen(false)}
            style={{ display: "block", padding: "11px 16px", fontSize: 14, color: "var(--ink-soft)", textDecoration: "none", fontFamily: "var(--body)", fontWeight: 500, borderTop: "1px solid var(--line)" }}
          >
            {t("settings")}
          </Link>
          {role === "PARTNER" && (
            <Link
              href="/partner"
              onClick={() => setOpen(false)}
              style={{ display: "block", padding: "11px 16px", fontSize: 14, color: "var(--clay-text)", textDecoration: "none", fontFamily: "var(--body)", fontWeight: 600, borderTop: "1px solid var(--line)" }}
            >
              {t("partnerDashboard")}
            </Link>
          )}
          {role === "ADMIN" && (
            <Link
              href="/admin"
              onClick={() => setOpen(false)}
              style={{ display: "block", padding: "11px 16px", fontSize: 14, color: "var(--clay-text)", textDecoration: "none", fontFamily: "var(--body)", fontWeight: 600, borderTop: "1px solid var(--line)" }}
            >
              {t("adminPanel")}
            </Link>
          )}
          <button
            type="button"
            onClick={() => { setOpen(false); void signOutAndClear(signOut); }}
            style={{
              display: "block",
              width: "100%",
              padding: "11px 16px",
              fontSize: 14,
              color: "var(--ink-soft)",
              background: "none",
              border: "none",
              borderTop: "1px solid var(--line)",
              textAlign: "start",
              cursor: "pointer",
              fontFamily: "var(--body)",
              fontWeight: 500,
            }}
          >
            {t("signOut")}
          </button>
        </div>
      )}
    </div>
  );
}

/* ─── Navbar ─────────────────────────────────────────────────────────────── */
export default function Navbar() {
  const t = useTranslations("nav");
  // The bar is translated, so it follows the visitor's language even inside
  // a page that is still English-only.
  const locale = useLocale();
  const pathname = usePathname();
  const { data: session } = useSession();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    function onScroll() {
      setScrolled(window.scrollY > 40);
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const user = session?.user as { name?: string; image?: string; role?: string } | undefined;

  return (
    <nav
      lang={locale}
      dir={RTL_LOCALES.includes(locale) ? "rtl" : "ltr"}
      style={{
        position: "fixed",
        top: 0, left: 0, right: 0,
        zIndex: 100,
        height: 62,
        // Warm glass chrome (src/app/glass.css): content frosts as it scrolls
        // under the bar; solid paper where backdrop-filter is unavailable.
        background: scrolled ? "var(--glass-1)" : "color-mix(in srgb, var(--paper) 70%, transparent)",
        borderBottom: scrolled ? "1px solid var(--glass-border)" : "1px solid transparent",
        backdropFilter: "blur(20px) saturate(160%)",
        WebkitBackdropFilter: "blur(20px) saturate(160%)",
        boxShadow: scrolled ? "0 8px 30px rgb(28 24 21 / 0.08), var(--glass-highlight)" : "none",
        transition: "background 0.25s ease, box-shadow 0.25s ease, border-color 0.25s ease",
      }}
    >
      <div
        style={{
          maxWidth: "var(--maxw)",
          margin: "0 auto",
          padding: "0 clamp(14px, 4vw, 40px)",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 24,
        }}
      >
        {/* Left — logo */}
        <Logo />

        {/* Center — desktop nav */}
        <div style={{ alignItems: "center", gap: 4 }} className="hidden md:flex">
          {NAV_LINKS.map(({ href, key }) => {
            const active = pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                style={{
                  padding: "7px 14px",
                  borderRadius: 8,
                  fontSize: 14.5,
                  fontWeight: 500,
                  color: active ? "var(--clay-text)" : "var(--ink-soft)",
                  background: active ? "rgba(160,78,55,.08)" : "transparent",
                  textDecoration: "none",
                  transition: "all .2s",
                }}
              >
                {t(key)}
              </Link>
            );
          })}
          <Link
            href={postJobHref(!!user)}
            style={{ padding: "7px 14px", borderRadius: 8, fontSize: 14.5, fontWeight: 500, color: "var(--ink-soft)", textDecoration: "none", whiteSpace: "nowrap" }}
          >
            {t("postJob")}
          </Link>
        </div>

        {/* Right — language + auth */}
        <div style={{ alignItems: "center", gap: 10 }} className="hidden md:flex">
          <ThemeToggle />
          <LanguageSwitcher />
          <Link
            href={user ? "/me/listings/new" : "/login?callbackUrl=/me/listings/new"}
            style={{ padding: "8px 16px", borderRadius: 999, background: "var(--clay)", color: "var(--on-accent)", fontSize: 14, fontWeight: 700, textDecoration: "none" }}
          >
            {t("sell")}
          </Link>
          {user ? (
            <>
              <MessagesLink />
              <NotificationBell />
              <UserDropdown name={user.name ?? "User"} image={user.image} role={user.role ?? "USER"} />
            </>
          ) : (
            <>
              <Link href="/login" style={{ padding: "8px 18px", borderRadius: 999, border: "1.5px solid var(--line)", fontSize: 14, fontWeight: 600, color: "var(--ink)", textDecoration: "none", whiteSpace: "nowrap" }}>
                {t("logIn")}
              </Link>
              <Link href="/login?tab=register" style={{ padding: "8px 18px", borderRadius: 999, background: "var(--ink)", fontSize: 14, fontWeight: 600, color: "var(--paper)", textDecoration: "none", whiteSpace: "nowrap" }}>
                {t("signUp")}
              </Link>
            </>
          )}
        </div>

        {/* Mobile quick actions */}
        {user && (
          <div className="flex md:hidden" style={{ alignItems: "center", gap: 2, marginLeft: "auto" }}>
            <MessagesLink />
            <NotificationBell />
          </div>
        )}

        {/* Mobile hamburger */}
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label={t("toggleMenu")}
          aria-expanded={mobileOpen}
          className="flex md:hidden"
          style={{ background: "none", border: "none", cursor: "pointer", padding: 8, color: "var(--ink)" }}
        >
          {mobileOpen ? (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          ) : (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          )}
        </button>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div
          style={{ position: "absolute", top: 62, left: 0, right: 0, background: "var(--white)", borderBottom: "1px solid var(--line)", padding: "12px 20px 20px", gap: 4 }}
          className="flex flex-col md:hidden"
        >
          {NAV_LINKS.map(({ href, key }) => (
            <Link key={href} href={href} onClick={() => setMobileOpen(false)}
              style={{ ...drawerLink, fontWeight: 500 }}>
              {t(key)}
            </Link>
          ))}
          <Link href={postJobHref(!!user)} onClick={() => setMobileOpen(false)} style={{ ...drawerLink, fontWeight: 500 }}>
            {t("postJob")}
          </Link>
          <div style={{ borderTop: "1px solid var(--line)", marginTop: 8, paddingTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <ThemeToggle />
              <LanguageSwitcher />
            </div>
            {user ? (
              <>
                <Link href="/me" onClick={() => setMobileOpen(false)} style={{ ...drawerLink, color: "var(--ink)" }}>{t("myProfile")}</Link>
                <Link href="/chat" onClick={() => setMobileOpen(false)} style={drawerLink}>{t("messages")}</Link>
                <Link href="/me/listings/new" onClick={() => setMobileOpen(false)} style={drawerLink}>{t("sellSomething")}</Link>
                <Link href="/me/orders" onClick={() => setMobileOpen(false)} style={drawerLink}>{t("myOrders")}</Link>
                <Link href="/shops/manage" onClick={() => setMobileOpen(false)} style={drawerLink}>{t("myShops")}</Link>
                <Link href="/me/settings" onClick={() => setMobileOpen(false)} style={drawerLink}>{t("settings")}</Link>
                {user.role === "PARTNER" && (
                  <Link href="/partner" onClick={() => setMobileOpen(false)} style={{ ...drawerLink, color: "var(--clay-text)" }}>{t("partnerDashboard")}</Link>
                )}
                {user.role === "ADMIN" && (
                  <Link href="/admin" onClick={() => setMobileOpen(false)} style={{ ...drawerLink, color: "var(--clay-text)" }}>{t("adminPanel")}</Link>
                )}
                <button type="button" onClick={() => { setMobileOpen(false); void signOutAndClear(signOut); }}
                  style={{ ...drawerLink, background: "none", border: "none", textAlign: "start", cursor: "pointer", fontFamily: "var(--body)", width: "100%" }}>
                  {t("signOut")}
                </button>
              </>
            ) : (
              <Link href="/login" onClick={() => setMobileOpen(false)} style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 44, borderRadius: 999, background: "var(--ink)", fontSize: 15, fontWeight: 600, color: "var(--paper)", textDecoration: "none" }}>
                {t("logInOrSignUp")}
              </Link>
            )}
          </div>
        </div>
      )}
    </nav>
  );
}
