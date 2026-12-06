import { auth } from "@/core/auth/auth.edge";
import { redirect } from "next/navigation";
import { safeInternalPath } from "@/lib/safe-redirect";
import { signInMethods } from "@/core/auth/sign-in-methods";
import LoginForm from "./LoginForm";

interface PageProps {
  searchParams: Promise<{ callbackUrl?: string; redirect?: string; tab?: string; error?: string; sent?: string }>;
}

export default async function LoginPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  // Both param names are used across the app; only same-site paths are honoured.
  const next = safeInternalPath(sp.callbackUrl, "") || safeInternalPath(sp.redirect, "");
  const postLogin = next ? `/auth/post-login?next=${encodeURIComponent(next)}` : "/auth/post-login";

  const session = await auth();
  if (session) redirect(postLogin);

  return (
    <LoginForm
      postLogin={postLogin}
      methods={signInMethods()}
      register={sp.tab === "register"}
      error={sp.error ?? null}
      sent={sp.sent === "1"}
    />
  );
}
