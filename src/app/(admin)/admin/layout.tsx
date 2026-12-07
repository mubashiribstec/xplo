import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getSession, getUserId } from "@/core/auth/session";
import { prisma } from "@/lib/prisma";
import AdminNav, { type AdminNavLink } from "@/components/admin/AdminNav";

export const metadata: Metadata = { robots: { index: false, follow: false } };

// Admin data must always be current — never prerender admin pages at build time.
export const dynamic = "force-dynamic";

const navLinks: AdminNavLink[] = [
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

  return (
    <div className="min-h-screen md:flex" lang="en" dir="ltr">
      <AdminNav links={navLinks} />
      <main className="flex-1 min-w-0 min-h-screen p-4 md:p-8 md:ml-[220px]">{children}</main>
    </div>
  );
}
