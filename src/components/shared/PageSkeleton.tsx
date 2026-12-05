/**
 * Route-level loading skeletons (used by loading.tsx files). Server component,
 * theme-aware via tokens, and animated with Tailwind's animate-pulse (which
 * respects prefers-reduced-motion in globals.css).
 */
const block = (h: number | string, w: number | string = "100%", r = 8): React.CSSProperties => ({
  height: h,
  width: w,
  borderRadius: r,
  background: "var(--paper-3)",
});

const card: React.CSSProperties = {
  background: "var(--white)",
  border: "1px solid var(--line)",
  borderRadius: 16,
  overflow: "hidden",
};

function Header() {
  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ ...block(12, 120), marginBottom: 10 }} />
      <div style={{ ...block(34, "min(420px, 80%)"), marginBottom: 10 }} />
      <div style={block(14, "min(520px, 95%)")} />
    </div>
  );
}

export function GridSkeleton({ items = 8 }: { items?: number }) {
  return (
    <main aria-busy="true" aria-label="Loading" style={{ minHeight: "100vh", background: "var(--paper)", padding: "clamp(24px,4vw,48px) clamp(16px,4vw,32px)" }}>
      <div className="animate-pulse" style={{ maxWidth: 1280, margin: "0 auto" }}>
        <Header />
        <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
          {Array.from({ length: 6 }).map((_, i) => <div key={i} style={block(36, 90, 999)} />)}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 16 }}>
          {Array.from({ length: items }).map((_, i) => (
            <div key={i} style={card}>
              <div style={{ ...block(0, "100%", 0), aspectRatio: "4 / 3", height: "auto" }} />
              <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={block(14, "85%")} />
                <div style={block(14, "50%")} />
                <div style={block(12, "65%")} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

export function ListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <main aria-busy="true" aria-label="Loading" style={{ minHeight: "100vh", background: "var(--paper)", padding: "clamp(24px,4vw,48px) clamp(16px,4vw,32px)" }}>
      <div className="animate-pulse" style={{ maxWidth: 900, margin: "0 auto" }}>
        <Header />
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {Array.from({ length: rows }).map((_, i) => (
            <div key={i} style={{ ...card, padding: 16, display: "flex", gap: 14, alignItems: "center" }}>
              <div style={{ ...block(48, 48, 12), flexShrink: 0 }} />
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={block(15, "60%")} />
                <div style={block(12, "40%")} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

export function DetailSkeleton() {
  return (
    <main aria-busy="true" aria-label="Loading" style={{ minHeight: "100vh", background: "var(--paper)", padding: "clamp(20px,4vw,40px) clamp(16px,4vw,32px)" }}>
      <div className="animate-pulse" style={{ maxWidth: 1100, margin: "0 auto" }}>
        <div style={{ ...block(12, 160), marginBottom: 18 }} />
        <div className="x-grid-2col" style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 24 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ ...block(0, "100%", 16), aspectRatio: "4 / 3", height: "auto" }} />
            <div style={block(28, "75%")} />
            <div style={block(14)} />
            <div style={block(14, "90%")} />
            <div style={block(14, "70%")} />
          </div>
          <div style={{ ...card, padding: 20, display: "flex", flexDirection: "column", gap: 12, alignSelf: "start" }}>
            <div style={block(30, "55%")} />
            <div style={block(44, "100%", 12)} />
            <div style={block(44, "100%", 12)} />
            <div style={block(14, "60%")} />
          </div>
        </div>
      </div>
    </main>
  );
}
