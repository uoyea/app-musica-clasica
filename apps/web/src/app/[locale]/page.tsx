import type { Locale } from "@music/schemas";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { APP_NAME } from "@/config/brand";

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = (await params).locale as Locale; // validado en el layout
  setRequestLocale(locale);
  const t = await getTranslations("Home");
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-6 px-6 text-center">
      <h1>
        <picture>
          <source srcSet="/icons/logo-stacked-dark.svg" media="(prefers-color-scheme: dark)" />
          <img
            src="/icons/logo-stacked-light.svg"
            alt={APP_NAME[locale]}
            className="w-64 sm:w-80"
          />
        </picture>
      </h1>
      <p className="text-lg">{t("description")}</p>
      <p className="text-muted dark:text-line">{t("underConstruction")}</p>
    </main>
  );
}
