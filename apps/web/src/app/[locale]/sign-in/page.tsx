import { SignInErrorSchema, toSafeReturnPath } from "@music/schemas";
import type { Locale } from "@music/schemas";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AccountInvitation } from "@/components/account-invitation";
import { Alert } from "@/components/alert";
import { SignedInRedirect } from "@/components/signed-in-redirect";
import { APP_NAME } from "@/config/brand";
import { privatePageMetadata } from "@/lib/page-metadata";

export const generateMetadata = privatePageMetadata("signIn");

export default async function SignInPage({ params, searchParams }: PageProps<"/[locale]/sign-in">) {
  const locale = (await params).locale as Locale;
  setRequestLocale(locale);
  const query = await searchParams;
  const error = SignInErrorSchema.safeParse(query.error);
  const returnTo = toSafeReturnPath(query.returnTo) ?? `/${locale}`;
  const t = await getTranslations("SignIn");
  return (
    <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 px-6 py-8 sm:px-8 lg:grid-cols-2 lg:py-14">
      <div className="bg-ink dark:border-line dark:border text-paper hidden min-h-115 flex-col gap-8 rounded-3xl p-12 shadow-xl lg:flex">
        {/* El panel es oscuro en los dos temas: siempre la versión oscura del logo. */}
        {/* eslint-disable-next-line @next/next/no-img-element -- es un SVG */}
        <img src="/icons/logo-symbol-dark.svg" alt="" className="mx-auto my-auto w-80" />
        <p className="text-gold text-xs font-semibold tracking-[0.14em] uppercase">
          {APP_NAME[locale]}
        </p>
        <p className="font-display -mt-5 text-4xl leading-tight">{t("claim")}</p>
      </div>
      <div className="flex flex-col items-center gap-6 lg:items-start">
        {error.success && (
          <Alert title={t(`errors.${error.data}.title`)}>{t(`errors.${error.data}.text`)}</Alert>
        )}
        <AccountInvitation returnTo={returnTo} headingLevel="h1" />
      </div>
      <SignedInRedirect to={returnTo} />
    </main>
  );
}
