import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ErrorReporter } from "@/components/error-reporter";
import { NoticeBar } from "@/components/notice-bar";
import { OnboardingGate } from "@/components/onboarding-gate";
import { RegisterSw } from "@/components/register-sw";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { COLORS, APP_NAME, APP_SHORT_NAME } from "@/config/brand";
import { readSiteUrl } from "@/config/server-env";
import { routing } from "@/i18n/routing";
import { THEME_SCRIPT } from "@/lib/theme";
import "../globals.css";

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export const viewport: Viewport = { themeColor: COLORS.burgundy, viewportFit: "cover" };

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Home" });
  return {
    // Las direcciones canónicas y los hreflang se completan con la dirección pública.
    metadataBase: new URL(readSiteUrl()),
    title: { default: APP_NAME[locale], template: `%s · ${APP_NAME[locale]}` },
    description: t("description"),
    icons: {
      icon: [
        { url: "/favicon.ico", sizes: "any" },
        { url: "/favicon.svg", type: "image/svg+xml" },
      ],
      apple: "/icons/icon-180.png",
    },
    appleWebApp: { capable: true, title: APP_SHORT_NAME },
  };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  // Los textos legales son largos y solo se montan en el servidor.
  const messages = { ...(await getMessages()), Legal: undefined };
  return (
    // El script del tema puede añadir data-theme antes de que React se active.
    <html lang={locale} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <NextIntlClientProvider messages={messages}>
          <SiteHeader locale={locale} />
          <NoticeBar />
          {children}
          <SiteFooter />
          <OnboardingGate />
        </NextIntlClientProvider>
        <RegisterSw />
        <ErrorReporter />
      </body>
    </html>
  );
}
