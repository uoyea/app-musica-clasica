import type { ComposerDetail, Locale } from "@music/schemas";
import { useTranslations } from "next-intl";
import { portraitUrl } from "@/lib/catalog";
import { Avatar } from "./avatar";

/** El retrato con su crédito y su licencia, o las iniciales si no hay (F-02 y F-03). */
export function ComposerPortrait({
  composer,
  className,
}: {
  composer: Pick<ComposerDetail, "name" | "portrait">;
  className: string;
}) {
  const t = useTranslations("Composer");
  const tLicenses = useTranslations("Licenses");
  const { portrait } = composer;
  return (
    <figure className="flex flex-col items-center gap-2">
      <Avatar
        name={composer.name}
        url={portrait ? portraitUrl(portrait.file) : null}
        className={className}
      />
      {portrait && (
        <figcaption className="text-soft max-w-48 text-xs">
          <span>{t("credit", { author: portrait.author ?? t("unknownAuthor") })}</span>
          {" · "}
          {portrait.licenseUrl ? (
            <a href={portrait.licenseUrl} className="link" rel="license noreferrer">
              {tLicenses(portrait.license)}
            </a>
          ) : (
            <span>{tLicenses(portrait.license)}</span>
          )}
          {" · "}
          <a href={portrait.sourceUrl} className="link" rel="noreferrer">
            {t("source")}
          </a>
        </figcaption>
      )}
    </figure>
  );
}

/** Los años de vida, sin separador de miles. Sin ninguno, nada. */
export function ComposerYears({
  composer,
  locale,
  className,
}: {
  composer: Pick<ComposerDetail, "birthYear" | "deathYear">;
  locale: Locale;
  className?: string;
}) {
  const t = useTranslations("Composer");
  const year = new Intl.NumberFormat(locale, { useGrouping: false }).format;
  const { birthYear: birth, deathYear: death } = composer;
  const years =
    birth !== null && death !== null
      ? t("years", { birth: year(birth), death: year(death) })
      : birth !== null
        ? t("born", { birth: year(birth) })
        : death !== null
          ? t("died", { death: year(death) })
          : null;
  return years === null ? null : <p className={className}>{years}</p>;
}
