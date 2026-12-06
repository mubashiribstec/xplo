/**
 * Marks a part of the site that has no Urdu translation yet. Its text stays
 * English and left-to-right even when the visitor picked Urdu, so Urdu
 * visitors never get English text laid out right-to-left.
 */
export default function EnglishOnly({ children }: { children: React.ReactNode }) {
  return (
    <div lang="en" dir="ltr">
      {children}
    </div>
  );
}
