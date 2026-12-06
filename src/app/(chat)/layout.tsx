import Navbar from "@/components/layout/Navbar";
import EnglishOnly from "@/components/shared/EnglishOnly";

// Chat fills the viewport, so no footer here.
export default function ChatLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Navbar />
      <div style={{ paddingTop: 62 }}><EnglishOnly>{children}</EnglishOnly></div>
    </>
  );
}
