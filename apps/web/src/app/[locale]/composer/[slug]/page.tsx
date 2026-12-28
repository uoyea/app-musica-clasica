import { type Locale, composerPath, parseSlugAndCode } from "@music/schemas";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { Avatar } from "@/components/avatar";
import { ComposerWorksList } from "@/components/composer-works";
import { getComposer, getComposerWorks, portraitUrl } from "@/lib/catalog";

type Props = PageProps<"/[locale]/composer/[slug]">;

const loadComposer = cache(async (segment: string, locale: Locale) => {
  const parsed = parseSlugAndCode(segment);
  if (parsed === null) return null;
  const composer = await getComposer(parsed.code, locale);
  return composer === null ? null : { composer, slug: parsed.slug };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const found = await loadComposer(slug, locale as Locale);
  // Sin ficha (F-23) no se indexa.
  return { title: found?.composer.name, robots: { index: false } };
}

export default async function ComposerPage({ params }: Props) {
  const { slug: segment, locale: raw } = await params;
  const locale = raw as Locale; // validado en el layout
  setRequestLocale(locale);
  const found = await loadComposer(segment, locale);
  if (found === null) notFound();
  const { composer } = found;
  if (found.slug !== composer.slugs[locale]) {
    permanentRedirect(composerPath(locale, composer.slugs[locale], composer.code));
  }

  const t = await getTranslations("Composer");
  const tEpochs = await getTranslations("Epochs");
  const tLicenses = await getTranslations("Licenses");
  // Los años, sin separador de miles.
  const year = new Intl.NumberFormat(locale, { useGrouping: false }).format;
  const { birthYear: birth, deathYear: death, portrait } = composer;
  const years =
    birth !== null && death !== null
      ? t("years", { birth: year(birth), death: year(death) })
      : birth !== null
        ? t("born", { birth: year(birth) })
        : death !== null
          ? t("died", { death: year(death) })
          : null;
  // Se abre el género con más obras; si empatan, el primero.
  const firstGroup = composer.groups.reduce<(typeof composer.groups)[number] | undefined>(
    (best, group) => (best === undefined || group.count > best.count ? group : best),
    undefined,
  )?.group;
  const firstPage = firstGroup ? await getComposerWorks(composer.code, locale, firstGroup) : null;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-5 py-10 sm:px-8">
      <header className="flex flex-col items-center gap-4 text-center sm:flex-row sm:items-start sm:text-left">
        <figure className="flex flex-col items-center gap-2">
          <Avatar
            name={composer.name}
            url={portrait ? portraitUrl(portrait.file) : null}
            className="size-32 text-3xl"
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
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-3xl sm:text-4xl">{composer.name}</h1>
          {years && <p className="text-lg">{years}</p>}
          {composer.epoch && <p className="eyebrow">{tEpochs(composer.epoch)}</p>}
        </div>
      </header>
      <section aria-labelledby="works" className="flex flex-col gap-4">
        <h2 id="works" className="font-display text-2xl">
          {t("works")}
        </h2>
        {firstGroup && firstPage ? (
          <ComposerWorksList
            code={composer.code}
            groups={composer.groups}
            initial={{ group: firstGroup, page: firstPage }}
          />
        ) : (
          <p className="text-soft">{t("noWorks")}</p>
        )}
      </section>
    </main>
  );
}
