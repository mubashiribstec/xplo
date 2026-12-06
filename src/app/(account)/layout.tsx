import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import EnglishOnly from "@/components/shared/EnglishOnly";

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Navbar />
      <div style={{ paddingTop: 62 }}><EnglishOnly>{children}</EnglishOnly></div>
      <Footer />
    </>
  );
}
