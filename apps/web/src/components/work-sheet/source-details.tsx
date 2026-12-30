import type { SheetSource } from "@music/schemas";
import { useLocale, useTranslations } from "next-intl";

/**
 * Un documento citado: título, tipo, licencia y enlace, que abre fuera de la app. En un libro,
 * también el autor y el año: es una opinión de su época (RAG parte 2). Nunca el texto citado.
 */
export function SourceDetails({ source, section }: { source: SheetSource; section?: string }) {
  const t = useTranslations("WorkSheet");
  const tLicenses = useTranslations("Licenses");
  const locale = useLocale();
  const year = new Intl.NumberFormat(locale, { useGrouping: false }).format;
  const license = tLicenses.has(source.license) ? tLicenses(source.license) : source.license;
  const book = source.type !== "WIKIPEDIA" && source.author !== null;
  return (
    <div className="flex flex-col gap-1 text-sm">
      <p className="eyebrow">{t(`sourceTypes.${source.type}`)}</p>
      <a
        href={source.url}
        target="_blank"
        rel="noopener noreferrer"
        lang={source.language}
        className="link font-semibold"
      >
        {source.title}
        <span className="sr-only"> ({t("opensOutside")})</span>
      </a>
      {book && (
        <p>
          {source.year === null
            ? source.author
            : t("bookBy", { author: source.author!, year: year(source.year) })}
        </p>
      )}
      {section && <p className="text-soft">{t("section", { section })}</p>}
      <p className="text-soft">{t("license", { license })}</p>
    </div>
  );
}
