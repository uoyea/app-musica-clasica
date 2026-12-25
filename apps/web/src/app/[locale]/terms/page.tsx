import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LegalDocument } from "@/components/legal-document";

type Props = PageProps<"/[locale]/terms">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Legal" });
  return { title: t("terms.title"), description: t("terms.description") };
}

export default async function TermsPage({ params }: Props) {
  setRequestLocale((await params).locale);
  return <LegalDocument document="terms" />;
}
