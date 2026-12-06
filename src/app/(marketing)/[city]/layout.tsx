import EnglishOnly from "@/components/shared/EnglishOnly";

// Not translated yet: stays English and left-to-right when Urdu is picked.
export default function UntranslatedLayout({ children }: { children: React.ReactNode }) {
  return <EnglishOnly>{children}</EnglishOnly>;
}
