'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { RTL_LOCALES } from '@/i18n/locales';

// If the server's re-render has not arrived by then (a cold server can be
// slow), load the page again so the new language still shows.
const RELOAD_FALLBACK_MS = 4000;

// Only languages the public pages are actually translated into. The other
// message files stay in messages/ for later; offering them here showed
// English text under a foreign label.
const LANGUAGE_OPTIONS = [
  { locale: 'en', label: 'English' },
  { locale: 'ur', label: 'اردو' },
] as const;

export default function LanguageSwitcher() {
  // The server already knows the language (NEXT_LOCALE cookie), so the
  // select starts on it — no flash of "English" and nothing for the browser
  // to restore from its form cache.
  const serverLocale = useLocale();
  const [currentLocale, setCurrentLocale] = useState<string>(serverLocale);
  const [isPending, startTransition] = useTransition();
  // The language the server last rendered, read by the reload fallback.
  const serverLocaleRef = useRef(serverLocale);
  useEffect(() => {
    serverLocaleRef.current = serverLocale;
  }, [serverLocale]);
  const router = useRouter();
  const { data: session } = useSession();
  const t = useTranslations('nav');

  function setLocale(locale: string) {
    document.cookie = `NEXT_LOCALE=${locale};path=/;max-age=31536000;SameSite=Lax`;
    setCurrentLocale(locale);
    // Switch the page direction and language straight away; the translated
    // text follows when the server's re-render arrives.
    const root = document.documentElement;
    root.lang = locale;
    root.dir = RTL_LOCALES.includes(locale) ? 'rtl' : 'ltr';
    // Persist preference to DB so it survives across devices for logged-in users
    if (session) {
      void fetch('/api/account/language', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locale }),
      }).catch(() => null);
    }
    startTransition(() => router.refresh());
    window.setTimeout(() => {
      if (serverLocaleRef.current !== locale) window.location.reload();
    }, RELOAD_FALLBACK_MS);
  }

  return (
    <div style={{ position: 'relative', display: 'inline-block' }} aria-busy={isPending || undefined}>
      <select
        value={currentLocale}
        onChange={(e) => setLocale(e.target.value)}
        aria-label={t('language')}
        autoComplete="off"
        style={{
          appearance: 'none',
          background: 'transparent',
          border: '1.5px solid var(--line)',
          borderRadius: 8,
          paddingBlock: 5, paddingInlineStart: 10, paddingInlineEnd: 24,
          fontSize: 13,
          fontFamily: 'var(--body)',
          color: 'var(--ink-soft)',
          cursor: isPending ? 'progress' : 'pointer',
          opacity: isPending ? 0.6 : 1,
          transition: 'opacity 120ms',
          outline: 'none',
        }}
      >
        {LANGUAGE_OPTIONS.map(({ locale, label }) => (
          <option key={locale} value={locale}>{label}</option>
        ))}
      </select>
      <svg
        style={{ position: 'absolute', insetInlineEnd: 6, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
        width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
      >
        <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    </div>
  );
}
