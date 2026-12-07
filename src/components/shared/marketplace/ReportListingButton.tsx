"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { SUPPORT_EMAIL } from "@/lib/site";

interface ReportListingButtonProps {
  listingId: string;
  listingTitle?: string;
}

const REASONS = [
  { value: "SPAM", label: "Spam" },
  { value: "FRAUD", label: "Fraud" },
  { value: "MISLEADING", label: "Misleading" },
  { value: "PROHIBITED", label: "Prohibited content" },
  { value: "DUPLICATE", label: "Duplicate listing" },
  { value: "OTHER", label: "Other" },
] as const;

type Reason = (typeof REASONS)[number]["value"];

export default function ReportListingButton({ listingId, listingTitle }: ReportListingButtonProps) {
  const { data: session } = useSession();

  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<Reason>("SPAM");
  const [details, setDetails] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const userId = (session?.user as { id?: string } | undefined)?.id;

  const listingPath = `/m/${listingId}`;
  // Only rendered inside the dialog (after a click), so window is available.
  const mailto = () =>
    `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Report: ${listingTitle ?? listingId}`)}` +
    `&body=${encodeURIComponent(`I'd like to report this listing:\n${window.location.origin}${listingPath}\n\nWhat's wrong:\n`)}`;

  function handleOpen() {
    setOpen(true);
  }

  function handleClose() {
    setOpen(false);
    setError(null);
    setSuccess(false);
    setReason("SPAM");
    setDetails("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/listings/${listingId}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason, details: details || undefined }),
      });

      if (res.status === 409) {
        setError("You have already reported this listing.");
        setLoading(false);
        return;
      }

      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        setError(json.error ?? "Failed to submit report. Please try again.");
        setLoading(false);
        return;
      }

      setSuccess(true);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        data-testid="report-listing"
        aria-haspopup="dialog"
        className="text-xs text-gray-400 hover:text-red-500 flex items-center gap-1 transition-colors"
      >
        <span>⚑</span>
        <span>Report</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-title"
            className="bg-[var(--paper)] rounded-2xl w-full max-w-md p-6 shadow-xl"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 id="report-title" className="text-lg font-semibold text-[var(--ink)]">Report this listing</h2>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close"
                className="text-gray-400 hover:text-gray-600 text-xl leading-none"
              >
                &times;
              </button>
            </div>

            {!userId ? (
              <div data-testid="report-signin" className="space-y-4">
                <p className="text-sm text-[var(--ink-soft)] leading-relaxed">
                  Sign in to send a report from your account, or email us the link and tell us what&apos;s wrong.
                  Either way it goes to the Xplosale team.
                </p>
                <div className="flex flex-col gap-2">
                  <Link
                    href={`/login?callbackUrl=${encodeURIComponent(listingPath)}`}
                    className="w-full text-center px-4 py-2.5 text-sm font-semibold rounded-lg bg-[var(--ink)] text-[var(--white)] hover:opacity-90 transition-opacity"
                  >
                    Sign in to report
                  </Link>
                  <a
                    href={mailto()}
                    className="w-full text-center px-4 py-2.5 text-sm font-semibold rounded-lg border border-[var(--line)] text-[var(--ink)] hover:border-[var(--ink-soft)] transition-colors"
                  >
                    Email {SUPPORT_EMAIL}
                  </a>
                </div>
              </div>
            ) : success ? (
              <div className="py-6 text-center space-y-2">
                <p className="text-green-600 font-medium">Report submitted.</p>
                <p className="text-sm text-gray-500">{"We'll review it shortly."}</p>
                <button
                  type="button"
                  onClick={handleClose}
                  className="mt-3 px-4 py-2 text-sm bg-[var(--clay)] rounded-lg hover:opacity-80 transition-opacity"
                >
                  Close
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void submit(e)} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-[var(--ink)] mb-1">
                    Reason
                  </label>
                  <select
                    value={reason}
                    onChange={(e) => setReason(e.target.value as Reason)}
                    className="w-full px-3 py-2 border border-[var(--line)] rounded-lg text-sm bg-[var(--paper)] text-[var(--body)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]"
                  >
                    {REASONS.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--ink)] mb-1">
                    Details{" "}
                    <span className="font-normal text-gray-400">(optional)</span>
                  </label>
                  <textarea
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    rows={3}
                    maxLength={500}
                    placeholder="Provide any additional context..."
                    className="w-full px-3 py-2 border border-[var(--line)] rounded-lg text-sm bg-[var(--paper)] text-[var(--body)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)] resize-none"
                  />
                  <p className="text-xs text-gray-400 mt-1 text-right">{details.length}/500</p>
                </div>

                {error && <p className="text-sm text-red-500">{error}</p>}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 bg-red-600 text-white font-medium rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors"
                >
                  {loading ? "Submitting…" : "Submit report"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
