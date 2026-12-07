"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";

export type AdminNavLink = { href: string; label: string };

/** The link whose href is the longest prefix of the path is the current page,
 *  so /admin/shops/applications highlights "Shop Applications", not "Shops". */
export function activeHref(pathname: string, links: AdminNavLink[]): string | null {
  let best: string | null = null;
  for (const { href } of links) {
    const match =
      href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);
    if (match && (best === null || href.length > best.length)) best = href;
  }
  return best;
}

function NavLinks({ links, current }: { links: AdminNavLink[]; current: string | null }) {
  return (
    <>
      {links.map((link) => {
        const active = link.href === current;
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className="flex items-center mx-2 my-0.5 px-3 py-2.5 md:py-2 text-sm rounded-lg transition-colors"
            style={{
              color: active ? "var(--clay-text)" : "var(--ink-soft)",
              background: active ? "color-mix(in srgb, var(--clay) 12%, transparent)" : "transparent",
              fontWeight: active ? 700 : 500,
            }}
          >
            {link.label}
          </Link>
        );
      })}
    </>
  );
}

/**
 * Admin navigation. From the `md` breakpoint up it is the fixed left sidebar;
 * below that (phones) it is a sticky top bar with a Menu button that opens the
 * same links as a list, so the page itself keeps the full screen width.
 */
export default function AdminNav({ links }: { links: AdminNavLink[] }) {
  const pathname = usePathname() ?? "/admin";
  const current = activeHref(pathname, links);
  const currentLabel = links.find((l) => l.href === current)?.label ?? "Admin";
  // The phone menu remembers the path it was opened on, so it closes by
  // itself once a link has navigated somewhere else.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const setOpen = (next: boolean | ((was: boolean) => boolean)) => {
    const value = typeof next === "function" ? next(open) : next;
    setOpenOn(value ? pathname : null);
  };

  // Escape closes the phone menu.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenOn(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      {/* md and up: fixed sidebar */}
      <aside
        className="glass-chrome fixed top-0 left-0 h-full w-[220px] hidden md:flex flex-col"
        style={{ borderWidth: "0 1px 0 0", zIndex: 40 }}
      >
        <div className="px-5 py-5" style={{ borderBottom: "1px solid var(--glass-border)" }}>
          <span className="text-sm font-semibold tracking-wide uppercase" style={{ color: "var(--ink-faint)" }}>
            Admin
          </span>
        </div>
        <nav className="flex-1 py-3 overflow-y-auto" aria-label="Admin">
          <NavLinks links={links} current={current} />
        </nav>
      </aside>

      {/* below md: sticky top bar with a menu */}
      <div
        className="glass-chrome md:hidden sticky top-0 w-full"
        style={{ borderWidth: "0 0 1px 0", zIndex: 40 }}
        data-testid="admin-topbar"
      >
        <div className="flex items-center justify-between gap-3 px-4 h-14">
          <span className="text-sm min-w-0 truncate">
            <span className="font-semibold uppercase tracking-wide" style={{ color: "var(--ink-faint)" }}>
              Admin
            </span>
            <span style={{ color: "var(--ink-faint)" }}> · </span>
            <span className="font-semibold" style={{ color: "var(--ink)" }}>
              {currentLabel}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="admin-mobile-nav"
            className="inline-flex items-center gap-2 rounded-lg px-3 min-h-[40px] text-sm font-semibold shrink-0"
            style={{ border: "1px solid var(--glass-border)", color: "var(--ink)" }}
            data-testid="admin-menu-button"
          >
            {open ? <X size={16} aria-hidden /> : <Menu size={16} aria-hidden />}
            {open ? "Close" : "Menu"}
          </button>
        </div>
        {open && (
          <nav
            id="admin-mobile-nav"
            aria-label="Admin"
            className="pb-3 overflow-y-auto"
            style={{ maxHeight: "calc(100dvh - 3.5rem)", borderTop: "1px solid var(--glass-border)" }}
          >
            <NavLinks links={links} current={current} />
          </nav>
        )}
      </div>
    </>
  );
}
