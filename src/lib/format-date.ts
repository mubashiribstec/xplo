/**
 * Date and number formatting that gives the same text on the server and in the
 * browser.
 *
 * Client components are rendered twice: once on the server (whose clock is UTC)
 * and again in the browser (usually Pakistan time, UTC+5). A bare
 * `toLocaleDateString()` uses each machine's own time zone and language, so a
 * date near midnight, or a browser set to another language, renders different
 * text on each side and React throws a hydration error (#418). Fixing the
 * locale and the time zone makes both sides agree.
 */

export const APP_LOCALE = "en-PK";
export const APP_TIME_ZONE = "Asia/Karachi";

type DateInput = Date | string | number;

/** A calendar date, e.g. "06/12/2026", in Pakistan time. */
export function formatDate(value: DateInput, options: Intl.DateTimeFormatOptions = {}): string {
  return new Date(value).toLocaleDateString(APP_LOCALE, { timeZone: APP_TIME_ZONE, ...options });
}

/** A date and time, e.g. "6 Dec 2026, 3:05 pm", in Pakistan time. */
export function formatDateTime(
  value: DateInput,
  options: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" },
): string {
  return new Date(value).toLocaleString(APP_LOCALE, { timeZone: APP_TIME_ZONE, ...options });
}
