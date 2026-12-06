import Link from "next/link";
import { Mail, MessageCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { RTL_LOCALES } from "@/i18n/locales";
import { SUPPORT_EMAIL } from "@/lib/site";

type FooterKey =
  | "marketplace" | "jobs" | "shops" | "verifyIdentity"
  | "partners" | "guide" | "faq"
  | "terms" | "privacy" | "cookies";

const PRODUCT_LINKS: { key: FooterKey; href: string }[] = [
  { key: "marketplace", href: "/m" },
  { key: "jobs", href: "/jobs" },
  { key: "shops", href: "/shops" },
  { key: "verifyIdentity", href: "/me/verify-identity" },
];

const COMPANY_LINKS: { key: FooterKey; href: string }[] = [
  { key: "partners", href: "/partner/register" },
  { key: "guide", href: "/guide" },
  { key: "faq", href: "/faq" },
];

const LEGAL_LINKS: { key: FooterKey; href: string }[] = [
  { key: "terms", href: "/terms" },
  { key: "privacy", href: "/privacy" },
  { key: "cookies", href: "/cookies" },
];

// WhatsApp shows only when a number is configured (digits, international format).
const WHATSAPP = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? "").replace(/\D/g, "");
const SOCIAL_LINKS = [
  { key: "emailUs" as const, href: `mailto:${SUPPORT_EMAIL}`, icon: Mail },
  ...(WHATSAPP ? [{ key: "whatsapp" as const, href: `https://wa.me/${WHATSAPP}`, icon: MessageCircle }] : []),
];

function FooterColumn({ title, links }: { title: string; links: { key: FooterKey; href: string }[] }) {
  const t = useTranslations("footer");
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <p
        className="eyebrow"
        style={{ color: "var(--on-dark-faint)", margin: 0 }}
      >
        {title}
      </p>
      {links.map(({ key, href }) => (
        <Link
          key={key}
          href={href}
          style={{ fontSize: 14, color: "var(--on-dark-soft)", textDecoration: "none" }}
        >
          {t(key)}
        </Link>
      ))}
    </div>
  );
}

export default function Footer() {
  const t = useTranslations("footer");
  const locale = useLocale();
  return (
    <footer
      lang={locale}
      dir={RTL_LOCALES.includes(locale) ? "rtl" : "ltr"}
      style={{
        background: "var(--surface-dark)",
        color: "var(--on-dark-faint)",
        padding: "clamp(48px, 6vw, 72px) clamp(20px, 5vw, 80px) clamp(28px, 4vw, 44px)",
      }}
    >
      <div
        className="x-grid-sidebar"
        style={{
          maxWidth: "var(--maxw)",
          margin: "0 auto",
          display: "grid",
          gridTemplateColumns: "1.4fr 1fr 1fr 1fr",
          gap: "clamp(28px, 4vw, 56px)",
          paddingBottom: "clamp(32px, 4vw, 48px)",
          borderBottom: "1px solid rgba(251,250,245,.1)",
        }}
      >
        {/* Brand column */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 320 }}>
          <span
            style={{
              fontFamily: "var(--display)",
              fontWeight: 800,
              fontSize: 22,
              color: "var(--on-dark)",
            }}
          >
            Xplosale
          </span>
          <p style={{ fontSize: 14, lineHeight: 1.6, color: "var(--on-dark-faint)", margin: 0 }}>
            {t("about")}
          </p>
          <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
            {SOCIAL_LINKS.map(({ key, href, icon: Icon }) => (
              <Link
                key={key}
                href={href}
                aria-label={t(key)}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  display: "grid",
                  placeItems: "center",
                  background: "rgba(251,250,245,.08)",
                  color: "var(--on-dark-soft)",
                }}
              >
                <Icon size={16} strokeWidth={1.8} />
              </Link>
            ))}
          </div>
        </div>

        <FooterColumn title={t("product")} links={PRODUCT_LINKS} />
        <FooterColumn title={t("company")} links={COMPANY_LINKS} />
        <FooterColumn title={t("legal")} links={LEGAL_LINKS} />
      </div>

      <div
        style={{
          maxWidth: "var(--maxw)",
          margin: "0 auto",
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          paddingTop: "clamp(20px, 3vw, 28px)",
        }}
      >
        <p style={{ fontSize: 12, margin: 0, color: "var(--on-dark-faint)" }}>
          {t("rights", { year: new Date().getFullYear() })}
        </p>
        <p style={{ fontSize: 12, margin: 0, color: "var(--on-dark-faint)" }}>
          {t("contact")}{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`} dir="ltr" style={{ color: "var(--on-dark-soft)" }}>
            {SUPPORT_EMAIL}
          </a>
        </p>
      </div>
    </footer>
  );
}
