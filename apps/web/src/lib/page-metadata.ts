import { DEFAULT_LOCALE, LOCALES, type Locale, PAGE_PATHS } from "@music/schemas";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

type PageProps = { params: Promise<{ locale: string }> };
type PrivatePage =
  | "signIn"
  | "onboarding"
  | "profile"
  | "adminOverview"
  | "adminUsers"
  | "adminLogs"
  | "adminBatches"
  | "search";

/** Título de una página que no se indexa: las de la cuenta y los resultados de búsqueda. */
export function privatePageMetadata(page: PrivatePage) {
  return async ({ params }: PageProps): Promise<Metadata> => {
    const t = await getTranslations({ locale: (await params).locale, namespace: "PageTitles" });
    return { title: t(page), robots: { index: false } };
  };
}

/**
 * La dirección canónica y los `hreflang` de una página pública fija, en sus dos idiomas y con el
 * castellano por defecto (F-19). Se completan con SITE_URL: nunca con el dominio de la petición.
 */
export function publicAlternates(
  page: "home" | "privacy" | "terms",
  locale: Locale,
): NonNullable<Metadata["alternates"]> {
  const path = (lang: Locale) =>
    page === "home" ? `/${lang}` : `/${lang}${PAGE_PATHS[page][lang]}`;
  const languages: Record<string, string> = Object.fromEntries(
    LOCALES.map((lang) => [lang, path(lang)]),
  );
  languages["x-default"] = path(DEFAULT_LOCALE);
  return { canonical: path(locale), languages };
}
