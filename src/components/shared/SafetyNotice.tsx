import { getTranslations } from "next-intl/server";

/**
 * The buyer-safety disclaimer shown on every listing page, shop page and the
 * Terms page. Xplosale is a listings + contact platform: it takes no payment and
 * holds no money, so buyers must protect themselves when they meet and pay.
 */
export default async function SafetyNotice({ style }: { style?: React.CSSProperties }) {
  const t = await getTranslations("safety");
  return (
    <aside
      role="note"
      aria-label={t("title")}
      style={{
        background: "rgba(217,119,6,.06)",
        border: "1px solid rgba(217,119,6,.28)",
        borderRadius: 12,
        padding: "12px 14px",
        fontFamily: "var(--body)",
        fontSize: 13,
        lineHeight: 1.55,
        color: "var(--ink-soft)",
        ...style,
      }}
    >
      <strong style={{ display: "block", color: "var(--ink)", marginBottom: 4 }}>{t("title")}</strong>
      {t("body")}
    </aside>
  );
}
