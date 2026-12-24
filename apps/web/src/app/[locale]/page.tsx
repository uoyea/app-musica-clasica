import type { Locale } from "@music/schemas";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Logo } from "@/components/logo";
import { APP_NAME } from "@/config/brand";

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = (await params).locale as Locale; // validado en el layout
  setRequestLocale(locale);
  const t = await getTranslations("Home");
  return (
    <main className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center gap-6 px-6 py-12 text-center">
      <h1>
        <span className="sr-only">{APP_NAME[locale]}</span>
        <Logo version="stacked" className="block w-64 sm:w-80" />
      </h1>
      <p className="text-lg">{t("description")}</p>
      <p className="text-soft">{t("underConstruction")}</p>
    </main>
  );
}
