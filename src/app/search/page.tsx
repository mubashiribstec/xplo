import { permanentRedirect } from "next/navigation";

/**
 * There is one search page: /m (marketplace, with every filter). Jobs have
 * their own at /jobs, and /m links to matching jobs and shops. Old /search
 * links keep working.
 */
interface SearchPageProps {
  searchParams: Promise<{ q?: string; type?: string }>;
}

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  if (sp.type === "jobs") permanentRedirect(q ? `/jobs?keyword=${encodeURIComponent(q)}` : "/jobs");
  permanentRedirect(q ? `/m?q=${encodeURIComponent(q)}` : "/m");
}
