import { type Locale, composerPath, parseSlugAndCode, workPath } from "@music/schemas";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import NextLink from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { ComposerPortrait, ComposerYears } from "@/components/composer-portrait";
import { SheetRequest } from "@/components/sheet-request";
import { SourcePanelProvider } from "@/components/work-sheet/source-panel";
import {
  AboutBlock,
  BasicFacts,
  OverviewBlock,
  Section,
  SourcesList,
} from "@/components/work-sheet/work-sheet";
import { getComposer, getWork } from "@/lib/catalog";
import { sheetDescription, sheetIndexing } from "@/lib/work-sheet";

type Props = PageProps<"/[locale]/work/[slug]">;

/** Una sola petición a la API por idioma entre los metadatos y la página. */
const loadWork = cache(async (segment: string, locale: Locale) => {
  const parsed = parseSlugAndCode(segment);
  if (parsed === null) return null;
  const work = await getWork(parsed.code, locale);
  return work === null ? null : { work, slug: parsed.slug };
});
const loadOther = cache((code: string, locale: Locale) => getWork(code, locale));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: raw, slug } = await params;
  const locale = raw as Locale;
  const found = await loadWork(slug, locale);
  if (found === null) return { robots: { index: false } };
  const { work } = found;
  // Sin ficha no se indexa: no hace falta mirar el otro idioma.
  if (work.sheet === null) return { title: work.title, robots: { index: false } };
  const otherLocale: Locale = locale === "es" ? "ca" : "es";
  const other = await loadOther(work.code, otherLocale);
  if (other === null) return { title: work.title, robots: { index: false } };
  const indexing = sheetIndexing(
    locale === "es" ? { es: work, ca: other } : { es: other, ca: work },
  );
  const t = await getTranslations({ locale, namespace: "WorkSheet" });
  const description = sheetDescription(work, t("metaBy"));
  if (!indexing[locale]) return { title: work.title, description, robots: { index: false } };
  return {
    title: work.title,
    description,
    alternates: { canonical: indexing.languages[locale], languages: indexing.languages },
  };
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
  const tSheet = await getTranslations("WorkSheet");
  const tGenres = await getTranslations("Genres");
  const { sheet } = work;
  // El compositor sale en la ficha hasta que tenga la suya (F-23).
  const composer = sheet === null ? null : await getComposer(work.composer.code, locale);
  // Sin traducción, la ficha se ve en castellano: se marca para los lectores de pantalla.
  const contentLang = sheet !== null && sheet.locale !== locale ? sheet.locale : undefined;
  const composerHref = composerPath(locale, work.composer.slug, work.composer.code);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-5 py-10 sm:px-8">
      <header className="flex flex-col gap-4">
        {work.genre && <p className="eyebrow">{tGenres(work.genre)}</p>}
        <h1 className="font-display text-3xl sm:text-4xl">{work.title}</h1>
        {work.subtitle && <p className="text-lg">{work.subtitle}</p>}
        {work.originalTitle !== null && work.originalTitle !== work.title && (
          <p className="text-soft">{t("originalTitle", { title: work.originalTitle })}</p>
        )}
        <p>
          {t.rich("by", {
            link: (name) => (
              <NextLink href={composerHref} className="link">
                {name}
              </NextLink>
            ),
            composer: work.composer.name,
          })}
        </p>
      </header>
      {contentLang && <Note>{tSheet("notTranslated")}</Note>}
      {sheet?.lowInformation && <Note>{tSheet("lowInformation")}</Note>}
      <SourcePanelProvider sources={work.sources}>
        <BasicFacts facts={work.facts} movements={work.movements} locale={locale} />
        {sheet?.about && <AboutBlock about={sheet.about} lang={contentLang} />}
        {composer && (
          <Section id="composer" title={tSheet("composerTitle")}>
            <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:items-start sm:text-left">
              <ComposerPortrait composer={composer} className="size-24 text-2xl" />
              <div className="flex flex-col gap-2">
                <p className="font-display text-xl">{composer.name}</p>
                <ComposerYears composer={composer} locale={locale} />
                <NextLink href={composerHref} className="link">
                  {tSheet("composerLink", { name: composer.name })}
                </NextLink>
              </div>
            </div>
          </Section>
        )}
        {sheet?.overview && <OverviewBlock overview={sheet.overview} lang={contentLang} />}
        <SheetRequest code={work.code} status={work.sheetStatus} />
        <SourcesList sources={work.sources} />
      </SourcePanelProvider>
    </main>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <p className="border-alert-line bg-alert rounded-xl border px-3.5 py-3 text-sm">{children}</p>
  );
}
