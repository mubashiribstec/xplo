/**
 * Languages the site is offered in. Only languages whose public pages are
 * really translated belong here: the switcher lists them and the server only
 * accepts them. (ar/hi/fr/es/zh message files are kept in messages/ but are
 * not offered until they are translated.)
 */
export const LOCALES = ["en", "ur"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const RTL_LOCALES: readonly string[] = ["ur"];

export function isLocale(value: string | undefined | null): value is Locale {
  return !!value && (LOCALES as readonly string[]).includes(value);
}
