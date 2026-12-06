import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Noto_Sans_Arabic } from "next/font/google";
import localFont from "next/font/local";
import { cookies } from "next/headers";
import { AuthSessionProvider } from "@/components/shared/session-provider";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import ServiceWorkerRegistration from "@/components/shared/ServiceWorkerRegistration";
import SupportChatWidget from "@/components/shared/SupportChatWidget";
import CookieBanner from "@/components/shared/CookieBanner";
import ErrorBoundary from "@/components/shared/ErrorBoundary";
import ClientErrorSetup from "@/components/shared/ClientErrorSetup";
import { FeedbackHost } from "@/components/ui/feedback";
import { RTL_LOCALES } from "@/i18n/request";
import { getSession } from "@/core/auth/session";
import "./globals.css";
import { siteUrl } from "@/lib/site";

const zodiak = localFont({
  src: [
    { path: "../../public/fonts/Zodiak-400.woff2", weight: "400", style: "normal" },
    { path: "../../public/fonts/Zodiak-700.woff2", weight: "700", style: "normal" },
    { path: "../../public/fonts/Zodiak-800.woff2", weight: "800", style: "normal" },
  ],
  variable: "--font-zodiak",
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

// Urdu script font — instantiated at module level, applied only for Urdu via CSS var
const notoArabic = Noto_Sans_Arabic({ variable: "--font-noto-arabic", subsets: ["arabic"], display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: "Xplosale — buy, sell, hire and shop local",
  description:
    "Xplosale is a marketplace, jobs board and local shops directory for Pakistan. Post free listings, apply to jobs and order from shops near you. Sellers can verify their identity.",
  openGraph: {
    title: "Xplosale — buy, sell, hire and shop local",
    description:
      "A marketplace, jobs board and local shops directory for Pakistan. You deal with each other directly.",
    type: "website",
    siteName: "Xplosale",
  },
  twitter: {
    card: "summary_large_image",
    title: "Xplosale — buy, sell, hire and shop local",
    description:
      "A marketplace, jobs board and local shops directory for Pakistan. You deal with each other directly.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Allow pinch-zoom for accessibility; just don't auto-zoom on load
  maximumScale: 5,
  // Android Chrome / installed-PWA address bar follows the active theme
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F4F2EC" },
    { media: "(prefers-color-scheme: dark)", color: "#1A1613" },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [locale, messages, session, cookieStore] = await Promise.all([
    getLocale(),
    getMessages(),
    getSession(),
    cookies(),
  ]);
  const isRTL = RTL_LOCALES.includes(locale);
  const themeCookie = cookieStore.get("xplosale-theme")?.value;
  const theme = themeCookie === "light" || themeCookie === "dark" ? themeCookie : undefined;

  const scriptFontVar = locale === "ur" ? notoArabic.variable : "";

  return (
    <html
      lang={locale}
      dir={isRTL ? "rtl" : "ltr"}
      data-theme={theme}
      className={`${zodiak.variable} ${plusJakartaSans.variable} ${scriptFontVar} h-full antialiased`}
    >
      <head>
        <link rel="manifest" href="/manifest.webmanifest" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="Xplosale" />
      </head>
      <body className="min-h-full flex flex-col" style={{ fontFamily: "var(--body)" }}>
        <NextIntlClientProvider messages={messages}>
          <AuthSessionProvider session={session}>
            <ErrorBoundary>
              {children}
            </ErrorBoundary>
            <CookieBanner />
            <SupportChatWidget />
            <ServiceWorkerRegistration />
            <ClientErrorSetup />
            <FeedbackHost />
          </AuthSessionProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
