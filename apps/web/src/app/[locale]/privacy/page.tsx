import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LegalDocument } from "@/components/legal-document";

type Props = PageProps<"/[locale]/privacy">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "Legal" });
  return { title: t("privacy.title"), description: t("privacy.description") };
}

export default async function PrivacyPage({ params }: Props) {
  setRequestLocale((await params).locale);
  return <LegalDocument document="privacy" />;
}
