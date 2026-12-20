import type { Idioma } from "@musica/esquemas";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { NOMBRE_APP } from "@/config/marca";

export default async function Inicio({ params }: { params: Promise<{ locale: string }> }) {
  const locale = (await params).locale as Idioma; // validado en el layout
  setRequestLocale(locale);
  const t = await getTranslations("Inicio");
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-6 px-6 text-center">
      <h1>
        <picture>
          <source srcSet="/iconos/apilado-oscuro.svg" media="(prefers-color-scheme: dark)" />
          <img src="/iconos/apilado-claro.svg" alt={NOMBRE_APP[locale]} className="w-64 sm:w-80" />
        </picture>
      </h1>
      <p className="text-lg">{t("descripcion")}</p>
      <p className="text-gris dark:text-linea">{t("enConstruccion")}</p>
    </main>
  );
}
