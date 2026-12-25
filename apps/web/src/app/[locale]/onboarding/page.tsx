import { toSafeReturnPath } from "@music/schemas";
import { setRequestLocale } from "next-intl/server";
import { OnboardingForm } from "@/components/onboarding-form";
import { privatePageMetadata } from "@/lib/page-metadata";

export const generateMetadata = privatePageMetadata("onboarding");

export default async function OnboardingPage({
  params,
  searchParams,
}: PageProps<"/[locale]/onboarding">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const returnTo = toSafeReturnPath((await searchParams).returnTo) ?? `/${locale}`;
  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-6 py-8">
      <OnboardingForm returnTo={returnTo} />
    </main>
  );
}
