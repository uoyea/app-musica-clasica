import type { Locale } from "@music/schemas";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Logo } from "@/components/logo";
import { APP_NAME } from "@/config/brand";
import { publicAlternates } from "@/lib/page-metadata";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { alternates: publicAlternates("home", (await params).locale as Locale) };
}

export default async function HomePage({ params }: Props) {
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
