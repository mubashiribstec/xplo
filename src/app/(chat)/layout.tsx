import Navbar from "@/components/layout/Navbar";

// Chat fills the viewport, so no footer here.
export default function ChatLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Navbar />
      <div style={{ paddingTop: 62 }}>{children}</div>
    </>
  );
}
