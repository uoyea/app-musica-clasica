import { type Locale, composerPath, parseSlugAndCode, workPath } from "@music/schemas";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import NextLink from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { SheetTag } from "@/components/sheet-tag";
import { getWork } from "@/lib/catalog";

type Props = PageProps<"/[locale]/work/[slug]">;

/** Una sola petición a la API entre los metadatos y la página. */
const loadWork = cache(async (segment: string, locale: Locale) => {
  const parsed = parseSlugAndCode(segment);
  if (parsed === null) return null;
  const work = await getWork(parsed.code, locale);
  return work === null ? null : { work, slug: parsed.slug };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const found = await loadWork(slug, locale as Locale);
  // Sin ficha (F-03) no se indexa.
  return { title: found?.work.title, robots: { index: false } };
}

export default async function WorkPage({ params }: Props) {
  const { slug: segment, locale: raw } = await params;
  const locale = raw as Locale; // validado en el layout
  setRequestLocale(locale);
  const found = await loadWork(segment, locale);
  if (found === null) notFound();
  const { work } = found;
  // Lo que cuenta es el código: una parte legible antigua o del otro idioma lleva a la buena.
  if (found.slug !== work.slugs[locale])
    permanentRedirect(workPath(locale, work.slugs[locale], work.code));

  const t = await getTranslations("Work");
  const tGenres = await getTranslations("Genres");
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-5 py-10 sm:px-8">
      {work.genre && <p className="eyebrow">{tGenres(work.genre)}</p>}
      <h1 className="font-display text-3xl sm:text-4xl">{work.title}</h1>
      {work.subtitle && <p className="text-lg">{work.subtitle}</p>}
      {work.originalTitle !== null && work.originalTitle !== work.title && (
        <p className="text-soft">{t("originalTitle", { title: work.originalTitle })}</p>
      )}
      <p>
        {t.rich("by", {
          link: (name) => (
            <NextLink
              href={composerPath(locale, work.composer.slug, work.composer.code)}
              className="link"
            >
              {name}
            </NextLink>
          ),
          composer: work.composer.name,
        })}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <SheetTag hasSheet={work.hasSheet} />
        {!work.hasSheet && <p className="text-soft text-sm">{t("noSheet")}</p>}
      </div>
    </main>
  );
}
