import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, getUserId } from "@/core/auth/session";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = { title: "Messages — Xplosale", robots: { index: false, follow: false } };

const CONTEXT_LABEL: Record<string, string> = {
  LISTING: "Marketplace",
  JOB_APPLICATION: "Job application",
  SHOP_INQUIRY: "Shop",
  ADMIN_DM: "Support",
  NETWORK_DM: "Direct message",
};

function timeAgo(d: Date): string {
  const s = Math.max(0, Math.round((Date.now() - d.getTime()) / 1000));
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 604800) return `${Math.floor(s / 86400)}d`;
  return d.toLocaleDateString();
}

export default async function InboxPage() {
  const session = await getSession();
  if (!session) redirect("/login?callbackUrl=/chat");
  const userId = getUserId(session);

  const rooms = await prisma.chatRoom.findMany({
    where: { OR: [{ participantAId: userId }, { participantBId: userId }] },
    include: {
      messages: { orderBy: { createdAt: "desc" }, take: 1, select: { body: true, kind: true, createdAt: true, senderId: true } },
      participantA: { select: { id: true, name: true } },
      participantB: { select: { id: true, name: true } },
    },
    take: 100,
  });

  // Most recent activity first (rooms without messages fall back to creation time).
  const sorted = rooms
    .map((r) => ({ room: r, last: r.messages[0] ?? null, at: r.messages[0]?.createdAt ?? r.createdAt }))
    .sort((a, b) => b.at.getTime() - a.at.getTime());

  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "clamp(20px,4vw,40px) 16px", fontFamily: "var(--body)" }}>
      <h1 style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: "clamp(24px,4vw,32px)", color: "var(--ink)", margin: "0 0 20px" }}>
        Messages
      </h1>

      {sorted.length === 0 ? (
        <div style={{ background: "var(--white)", border: "1.5px dashed var(--line)", borderRadius: 16, padding: "40px 24px", textAlign: "center" }}>
          <p style={{ fontSize: 15, color: "var(--ink-soft)", margin: "0 0 6px" }}>No conversations yet.</p>
          <p style={{ fontSize: 13, color: "var(--ink-faint)", margin: "0 0 18px" }}>
            Message a seller or a shop and the conversation will appear here.
          </p>
          <Link href="/m" style={{ display: "inline-block", padding: "10px 20px", borderRadius: 10, background: "var(--clay)", color: "var(--on-accent)", fontSize: 14, fontWeight: 600, textDecoration: "none" }}>
            Browse the marketplace
          </Link>
        </div>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, background: "var(--white)", border: "1px solid var(--line)", borderRadius: 16, overflow: "hidden" }}>
          {sorted.map(({ room, last, at }, i) => {
            const other = room.participantAId === userId ? room.participantB : room.participantA;
            const name = room.contextType === "ADMIN_DM" ? "Xplosale Support" : other.name ?? "User";
            const preview = last
              ? `${last.senderId === userId ? "You: " : ""}${last.kind === "ATTACHMENT" ? "📎 Attachment" : last.body}`
              : "No messages yet";
            return (
              <li key={room.id} style={{ borderTop: i === 0 ? "none" : "1px solid var(--line)" }}>
                <Link
                  href={`/chat/${room.id}`}
                  style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", textDecoration: "none", color: "var(--ink)", minHeight: 64 }}
                >
                  <span
                    aria-hidden="true"
                    style={{ width: 40, height: 40, borderRadius: "50%", background: "var(--clay)", color: "var(--on-accent)", display: "grid", placeItems: "center", fontWeight: 700, flexShrink: 0 }}
                  >
                    {name.charAt(0).toUpperCase()}
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <span style={{ fontWeight: 700, fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</span>
                      <span style={{ fontSize: 12, color: "var(--ink-faint)", flexShrink: 0 }}>{timeAgo(at)}</span>
                    </span>
                    <span style={{ display: "block", fontSize: 12, color: "var(--clay-text)", fontWeight: 600, margin: "1px 0 2px" }}>
                      {CONTEXT_LABEL[room.contextType] ?? "Conversation"}
                    </span>
                    <span style={{ display: "block", fontSize: 13, color: "var(--ink-faint)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {preview}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
