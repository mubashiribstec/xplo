import Link from "next/link";
import { useTranslations } from "next-intl";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";

// Any unknown URL keeps the site's header and footer, so there is always a way back.
export default function NotFound() {
  const t = useTranslations("notFound");
  const links = [
    { href: "/m", label: t("marketplace") },
    { href: "/jobs", label: t("jobs") },
    { href: "/shops", label: t("shops") },
    { href: "/faq", label: t("help") },
  ];
  return (
    <>
      <Navbar />
      <main style={{ minHeight: "70vh", display: "flex", alignItems: "center", justifyContent: "center", paddingTop: 62 }}>
        <div style={{ textAlign: "center", padding: "48px 24px" }}>
          <p style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: 96, color: "var(--clay-text)", margin: 0, lineHeight: 1 }}>404</p>
          <h1 style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: 32, color: "var(--ink)", margin: "16px 0 8px" }}>
            {t("title")}
          </h1>
          <p style={{ fontFamily: "var(--body)", fontSize: 15, color: "var(--ink-soft)", marginBottom: 20 }}>{t("body")}</p>
          <nav style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginBottom: 24 }}>
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                style={{ padding: "8px 16px", borderRadius: 999, border: "1.5px solid var(--line)", color: "var(--ink)", fontFamily: "var(--body)", fontSize: 14, fontWeight: 600, textDecoration: "none" }}
              >
                {l.label}
              </Link>
            ))}
          </nav>
          <Link href="/" style={{ display: "inline-block", padding: "12px 28px", background: "var(--clay)", color: "var(--on-accent)", borderRadius: 12, fontFamily: "var(--body)", fontWeight: 600, fontSize: 15, textDecoration: "none" }}>
            {t("home")}
          </Link>
        </div>
      </main>
      <Footer />
    </>
  );
}
