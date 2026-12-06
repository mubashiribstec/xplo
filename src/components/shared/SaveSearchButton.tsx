"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import { Bookmark, BookmarkCheck } from "lucide-react";

type Props = {
  vertical: string;
  queryJson: object;
  defaultName?: string;
};

const popover: React.CSSProperties = {
  position: "absolute",
  top: "calc(100% + 8px)",
  insetInlineStart: 0,
  zIndex: 50,
  width: "min(18rem, calc(100vw - 32px))",
  background: "var(--white)",
  border: "1px solid var(--line)",
  borderRadius: 16,
  boxShadow: "var(--shadow-lg)",
  padding: 16,
  display: "flex",
  flexDirection: "column",
  gap: 12,
  fontFamily: "var(--body)",
};

const field: React.CSSProperties = {
  width: "100%",
  border: "1px solid var(--line)",
  borderRadius: 10,
  padding: "8px 10px",
  fontSize: 14,
  background: "var(--paper)",
  color: "var(--ink)",
  fontFamily: "var(--body)",
};

const triggerStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  background: "none",
  border: "none",
  padding: "4px 0",
  fontSize: 14,
  fontWeight: 600,
  color: "var(--ink-soft)",
  cursor: "pointer",
  fontFamily: "var(--body)",
};

export default function SaveSearchButton({ vertical, queryJson, defaultName = "" }: Props) {
  const t = useTranslations("saveSearch");
  const { status } = useSession();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [saved, setSaved] = useState(false);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(defaultName);
  const [frequency, setFrequency] = useState("OFF");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const signedIn = status === "authenticated";
  const qs = searchParams.toString();
  const back = encodeURIComponent(qs ? `${pathname}?${qs}` : pathname);

  async function handleSave() {
    if (!name.trim()) { setError(t("needName")); return; }
    setSaving(true);
    setError("");
    const res = await fetch("/api/search/saved", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vertical, name: name.trim(), queryJson, frequency }),
    }).catch(() => null);
    setSaving(false);
    if (res?.ok) {
      setSaved(true);
      setOpen(false);
    } else {
      setError(t("failed"));
    }
  }

  if (saved) {
    return (
      <span role="status" style={{ ...triggerStyle, color: "var(--green-text)", cursor: "default" }}>
        <BookmarkCheck size={16} aria-hidden="true" />
        {t("saved")}
      </span>
    );
  }

  return (
    <div style={{ position: "relative" }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        style={triggerStyle}
      >
        <Bookmark size={16} aria-hidden="true" />
        {t("button")}
      </button>

      {open && !signedIn && (
        // Visitors are asked to sign in first; the link brings them back to this exact search.
        <div role="dialog" aria-label={t("signInTitle")} data-testid="save-search-signin" style={popover}>
          <p style={{ margin: 0, fontWeight: 700, fontSize: 14, color: "var(--ink)" }}>{t("signInTitle")}</p>
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: "var(--ink-soft)" }}>{t("signInBody")}</p>
          <div style={{ display: "flex", gap: 8 }}>
            <Link
              href={`/login?callbackUrl=${back}`}
              style={{ flex: 1, textAlign: "center", padding: "8px 0", borderRadius: 10, background: "var(--clay)", color: "var(--on-accent)", fontSize: 14, fontWeight: 700, textDecoration: "none" }}
            >
              {t("signIn")}
            </Link>
            <button
              type="button"
              onClick={() => setOpen(false)}
              style={{ flex: 1, padding: "8px 0", borderRadius: 10, border: "1px solid var(--line)", background: "transparent", color: "var(--ink-soft)", fontSize: 14, cursor: "pointer", fontFamily: "var(--body)" }}
            >
              {t("notNow")}
            </button>
          </div>
        </div>
      )}

      {open && signedIn && (
        <div role="dialog" aria-label={t("title")} style={popover}>
          <p style={{ margin: 0, fontWeight: 700, fontSize: 14, color: "var(--ink)" }}>{t("title")}</p>
          <input
            type="text"
            aria-label={t("nameLabel")}
            placeholder={t("namePlaceholder")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={field}
          />
          <select aria-label={t("alerts")} value={frequency} onChange={(e) => setFrequency(e.target.value)} style={field}>
            <option value="OFF">{t("off")}</option>
            <option value="DAILY">{t("daily")}</option>
            <option value="WEEKLY">{t("weekly")}</option>
          </select>
          {error && <p role="alert" style={{ margin: 0, fontSize: 12, color: "var(--clay-text)" }}>{error}</p>}
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              style={{ flex: 1, padding: "8px 0", borderRadius: 10, border: "none", background: "var(--ink)", color: "var(--paper)", fontSize: 14, fontWeight: 600, cursor: saving ? "wait" : "pointer", fontFamily: "var(--body)" }}
            >
              {saving ? t("saving") : t("save")}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              style={{ flex: 1, padding: "8px 0", borderRadius: 10, border: "1px solid var(--line)", background: "transparent", color: "var(--ink-soft)", fontSize: 14, cursor: "pointer", fontFamily: "var(--body)" }}
            >
              {t("cancel")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
