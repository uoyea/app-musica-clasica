import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

type PageProps = { params: Promise<{ locale: string }> };
type PrivatePage =
  "signIn" | "onboarding" | "profile" | "adminOverview" | "adminUsers" | "adminLogs";

/** Título de una página de la cuenta. Ninguna se indexa. */
export function privatePageMetadata(page: PrivatePage) {
  return async ({ params }: PageProps): Promise<Metadata> => {
    const t = await getTranslations({ locale: (await params).locale, namespace: "PageTitles" });
    return { title: t(page), robots: { index: false } };
  };
}
