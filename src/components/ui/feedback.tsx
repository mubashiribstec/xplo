"use client";

/**
 * In-app confirmations and toasts, replacing the browser's alert() and
 * confirm() — which block the page, can't be styled, show the site's address
 * as their title, and are suppressed by some mobile browsers.
 *
 *   if (!(await confirmAction({ title: "Delete this listing?", danger: true }))) return;
 *   toast("Couldn't delete the listing.", "error");
 *
 * <FeedbackHost /> is mounted once in the root layout. The confirm dialog is a
 * native <dialog> (focus trap, Esc to cancel, backdrop), in the glass style.
 */
import { useEffect, useRef, useState } from "react";

type ToastKind = "info" | "success" | "error";

interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red confirm button for destructive actions. */
  danger?: boolean;
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

interface Toast {
  id: number;
  message: string;
  kind: ToastKind;
}

type Listener = () => void;
const listeners = new Set<Listener>();
let pendingConfirm: PendingConfirm | null = null;
let toasts: Toast[] = [];
let nextId = 1;

function emit() {
  for (const listener of listeners) listener();
}

/** Ask the user to confirm an action. Resolves false if they cancel. */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  if (typeof window === "undefined" || listeners.size === 0) {
    return Promise.resolve(typeof window !== "undefined" && window.confirm(options.title));
  }
  pendingConfirm?.resolve(false);
  return new Promise((resolve) => {
    pendingConfirm = { ...options, resolve };
    emit();
  });
}

/** Show a short message at the bottom of the screen. */
export function toast(message: string, kind: ToastKind = "info"): void {
  const id = nextId++;
  toasts = [...toasts, { id, message, kind }].slice(-3);
  emit();
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    emit();
  }, kind === "error" ? 6000 : 3500);
}

const KIND_COLOR: Record<ToastKind, string> = {
  info: "var(--blue)",
  success: "var(--green)",
  error: "var(--clay)",
};

const buttonBase: React.CSSProperties = {
  minHeight: 42,
  padding: "0 18px",
  borderRadius: 12,
  fontSize: 14,
  fontWeight: 700,
  fontFamily: "var(--body)",
  cursor: "pointer",
};

export function FeedbackHost() {
  const [, force] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const listener = () => force((n) => n + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const current = pendingConfirm;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (current && !dialog.open) dialog.showModal();
    if (!current && dialog.open) dialog.close();
  }, [current]);

  const settle = (ok: boolean) => {
    const pending = pendingConfirm;
    pendingConfirm = null;
    pending?.resolve(ok);
    emit();
  };

  return (
    <>
      <dialog
        ref={dialogRef}
        className="x-dialog"
        aria-labelledby="x-confirm-title"
        onCancel={(e) => {
          e.preventDefault();
          settle(false);
        }}
        onClick={(e) => {
          // A click on the backdrop (the dialog element itself) cancels.
          if (e.target === dialogRef.current) settle(false);
        }}
      >
        {current && (
          <form
            method="dialog"
            onSubmit={(e) => {
              e.preventDefault();
              settle(true);
            }}
            style={{ padding: "24px 24px 20px", display: "flex", flexDirection: "column", gap: 10 }}
          >
            <h2 id="x-confirm-title" style={{ fontFamily: "var(--display)", fontSize: 20, fontWeight: 800, margin: 0, color: "var(--ink)" }}>
              {current.title}
            </h2>
            {current.body && <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: "var(--ink-soft)" }}>{current.body}</p>}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => settle(false)}
                style={{ ...buttonBase, background: "transparent", color: "var(--ink)", border: "1px solid var(--line)" }}
              >
                {current.cancelLabel ?? "Cancel"}
              </button>
              <button
                type="submit"
                autoFocus
                style={{
                  ...buttonBase,
                  border: "none",
                  color: "var(--on-accent)",
                  background: current.danger ? "#B42318" : "var(--clay)",
                }}
              >
                {current.confirmLabel ?? "Confirm"}
              </button>
            </div>
          </form>
        )}
      </dialog>

      <div className="x-toast-stack" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="x-toast glass-solid">
            <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 999, background: KIND_COLOR[t.kind], marginTop: 7, flexShrink: 0 }} />
            <span style={{ color: "var(--ink)" }}>{t.message}</span>
          </div>
        ))}
      </div>
    </>
  );
}
