import type { Locale } from "@music/schemas";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LegalDocument } from "@/components/legal-document";
import { publicAlternates } from "@/lib/page-metadata";

type Props = PageProps<"/[locale]/terms">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = (await params).locale as Locale;
  const t = await getTranslations({ locale, namespace: "Legal" });
  return {
    title: t("terms.title"),
    description: t("terms.description"),
    alternates: publicAlternates("terms", locale),
  };
}

export default async function TermsPage({ params }: Props) {
  setRequestLocale((await params).locale);
  return <LegalDocument document="terms" />;
}
