import type { Metadata, Viewport } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { RegistroSw } from "@/componentes/registro-sw";
import { COLORES, NOMBRE_APP, NOMBRE_CORTO } from "@/config/marca";
import { rutas } from "@/i18n/rutas";
import "../globals.css";

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export const viewport: Viewport = { themeColor: COLORES.granate, viewportFit: "cover" };

export function generateStaticParams() {
  return rutas.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(rutas.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Inicio" });
  return {
    title: NOMBRE_APP[locale],
    description: t("descripcion"),
    icons: {
      icon: [
        { url: "/favicon.ico", sizes: "any" },
        { url: "/favicon.svg", type: "image/svg+xml" },
      ],
      apple: "/iconos/icono-180.png",
    },
    appleWebApp: { capable: true, title: NOMBRE_CORTO },
  };
}

export default async function LayoutIdioma({ children, params }: Props) {
  const { locale } = await params;
  if (!hasLocale(rutas.locales, locale)) notFound();
  setRequestLocale(locale);
  return (
    <html lang={locale}>
      <body>
        {children}
        <RegistroSw />
      </body>
    </html>
  );
}
