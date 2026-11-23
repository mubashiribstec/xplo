"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { confirmAction, toast } from "@/components/ui/feedback";

interface ListingRowActionsProps {
  listingId: string;
  status: string;
}

export default function ListingRowActions({ listingId, status }: ListingRowActionsProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function patch(body: Record<string, unknown>, confirmMsg?: string) {
    if (confirmMsg && !(await confirmAction({ title: confirmMsg, danger: true }))) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/listings/${listingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) router.refresh();
      else {
        const j = await res.json().catch(() => null) as { error?: string } | null;
        toast(j?.error ?? "Action failed. Please try again.", "error");
      }
    } catch {
      toast("Network error. Please try again.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!(await confirmAction({ title: "Delete this listing? This cannot be undone.", danger: true }))) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/listings/${listingId}`, { method: "DELETE" });
      if (res.ok) router.refresh();
      else {
        const j = await res.json().catch(() => null) as { error?: string } | null;
        toast(j?.error ?? "Delete failed. Please try again.", "error");
      }
    } catch {
      toast("Network error. Please try again.", "error");
    } finally {
      setBusy(false);
    }
  }

  const linkBtn: React.CSSProperties = {
    fontSize: 12, fontWeight: 600, background: "none", border: "none",
    cursor: busy ? "not-allowed" : "pointer", padding: 0, fontFamily: "var(--body)",
    opacity: busy ? 0.5 : 1,
  };

  let statusAction: React.ReactNode = null;
  if (status === "ACTIVE") {
    statusAction = (
      <button type="button" disabled={busy} onClick={() => void patch({ status: "SOLD" }, "Mark this listing as sold?")} style={{ ...linkBtn, color: "var(--green-text)" }}>
        Mark sold
      </button>
    );
  } else if (status === "SOLD") {
    statusAction = (
      <button type="button" disabled={busy} onClick={() => void patch({ status: "ACTIVE" })} style={{ ...linkBtn, color: "var(--clay-text)" }}>
        Relist
      </button>
    );
  } else if (status === "EXPIRED") {
    statusAction = (
      <button type="button" disabled={busy} onClick={() => void patch({ action: "renew" })} style={{ ...linkBtn, color: "var(--clay-text)" }}>
        Renew
      </button>
    );
  }

  return (
    <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
      {statusAction}
      <button type="button" disabled={busy} onClick={() => void handleDelete()} style={{ ...linkBtn, color: "#dc2626" }}>
        Delete
      </button>
    </div>
  );
}
