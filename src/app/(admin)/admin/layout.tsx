import { redirect } from "next/navigation";
import { headers } from "next/headers";
import Link from "next/link";
import type { Metadata } from "next";
import { getSession, getUserId } from "@/core/auth/session";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = { robots: { index: false, follow: false } };

// Admin data must always be current — never prerender admin pages at build time.
export const dynamic = "force-dynamic";

const navLinks = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/support", label: "Support" },
  { href: "/admin/verifications", label: "Verifications" },
  { href: "/admin/partners", label: "Partners" },
  { href: "/admin/listings", label: "Listings" },
  { href: "/admin/jobs", label: "Jobs" },
  { href: "/admin/escrow", label: "Reservations" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/security", label: "Security" },
  { href: "/admin/reports", label: "Reports" },
  { href: "/admin/audit",  label: "Audit Log" },
  { href: "/admin/notifications", label: "Announcements" },
  { href: "/admin/errors", label: "Errors" },
  { href: "/admin/companies", label: "Companies" },
  { href: "/admin/tests", label: "Tests" },
  { href: "/admin/platform", label: "Platform" },
  { href: "/admin/shops", label: "Shops" },
  { href: "/admin/shops/applications", label: "Shop Applications" },
  { href: "/admin/shops/reports", label: "Shop Reports" },
  { href: "/admin/plans", label: "Plans" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/admin/login");
  // An admin who has not passed the second factor finishes it first (the
  // proxy does this too; this holds if the proxy matcher ever changes).
  if ((session.user as { pendingRole?: string | null }).pendingRole === "ADMIN") redirect("/admin/2fa");

  // Always verify role from DB (bypasses stale JWT cache)
  const userId = getUserId(session);
  const dbUser = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (!dbUser || dbUser.role !== "ADMIN") redirect("/admin/login");

  const pathname = (await headers()).get("x-pathname") ?? "/admin";
  const isActive = (href: string) =>
    href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="flex min-h-screen" lang="en" dir="ltr">
      <aside
        className="glass-chrome fixed top-0 left-0 h-full w-[220px] flex flex-col"
        style={{ borderWidth: "0 1px 0 0", zIndex: 40 }}
      >
        <div className="px-5 py-5" style={{ borderBottom: "1px solid var(--glass-border)" }}>
          <span className="text-sm font-semibold tracking-wide uppercase" style={{ color: "var(--ink-faint)" }}>
            Admin
          </span>
        </div>
        <nav className="flex-1 py-3 overflow-y-auto" aria-label="Admin">
          {navLinks.map((link) => {
            const active = isActive(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className="flex items-center mx-2 my-0.5 px-3 py-2 text-sm rounded-lg transition-colors"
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
        </nav>
      </aside>
      <main className="ml-[220px] flex-1 p-8 min-h-screen">{children}</main>
    </div>
  );
}
