import { auth } from "@/core/auth/auth.edge";
import { redirect } from "next/navigation";
import { safeInternalPath } from "@/lib/safe-redirect";

interface PageProps {
  searchParams: Promise<{ next?: string }>;
}

// Landing page after any sign-in method. Returns the user to where they were
// (`next`, same-site paths only); otherwise picks a role-based home.
export default async function PostLoginPage({ searchParams }: PageProps) {
  const session = await auth();
  if (!session) redirect("/login");

  const next = safeInternalPath((await searchParams).next, "");
  if (next && !next.startsWith("/login") && !next.startsWith("/auth/")) redirect(next);

  const role = (session.user as { role?: string } | undefined)?.role;
  if (role === "ADMIN") redirect("/admin");
  if (role === "PARTNER") redirect("/partner");
  redirect("/me");
}
