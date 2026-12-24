import { LOCALE_COOKIE, type Locale } from "@music/schemas";

const YEAR_SECONDS = 365 * 24 * 60 * 60;

/** Recuerda el idioma elegido en este navegador. */
export function rememberLocale(locale: Locale): void {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${YEAR_SECONDS}; samesite=lax`;
}
