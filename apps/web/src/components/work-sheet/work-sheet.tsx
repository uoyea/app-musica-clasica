import type {
  Locale,
  SheetSource,
  ViewAboutSection,
  ViewFact,
  ViewMovement,
  ViewOverviewSection,
  ViewParagraph,
} from "@music/schemas";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { formatFactDate, formatYears } from "@/lib/work-sheet";
import { Deeper } from "./deeper";
import { Cited } from "./source-panel";
import { SourceDetails } from "./source-details";

/**
 * Las secciones de la ficha de una obra (specs/ficha-pagina.md). Lo verificado lleva borde sólido
 * y «Verificado»; lo de la IA, borde discontinuo y su texto: la diferencia nunca va solo en el borde.
 */

const SOLID = "border-line border border-solid";
const DASHED = "border-control border border-dashed";

export function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="font-display text-2xl">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function BasicFacts({
  facts,
  movements,
  locale,
}: {
  facts: ViewFact[];
  movements: ViewMovement[];
  locale: Locale;
}) {
  const t = useTranslations("WorkSheet");
  if (facts.length === 0 && movements.length === 0) return null;
  const movementsUrl = movements.find((movement) => movement.url !== null)?.url ?? null;
  return (
    <Section id="facts" title={t("factsTitle")}>
      {facts.length > 0 && (
        <dl className="grid gap-3 sm:grid-cols-2">
          {facts.map((fact) => (
            <FactItem key={fact.kind} fact={fact} locale={locale} />
          ))}
        </dl>
      )}
      {movements.length > 0 && (
        <div className={`${SOLID} flex flex-col gap-2 rounded-xl px-4 py-3`}>
          <h3 className="text-soft text-xs font-semibold">{t("movements")}</h3>
          <ol className="flex list-decimal flex-col gap-1 pl-5">
            {movements.map((movement) => (
              <li key={movement.position} value={movement.position}>
                {movement.key ? `${movement.title} (${movement.key})` : movement.title}
              </li>
            ))}
          </ol>
          <VerifiedMark source="WIKIDATA" url={movementsUrl} />
        </div>
      )}
    </Section>
  );
}

function FactItem({ fact, locale }: { fact: ViewFact; locale: Locale }) {
  const t = useTranslations("WorkSheet");
  const value = formatFact(fact, locale, (minutes) => t("minutes", { minutes }));
  const origin = fact.origin;
  if (origin.type === "VERIFIED") {
    return (
      <div className={`${SOLID} flex flex-col gap-1 rounded-xl px-4 py-3`}>
        <dt className="text-soft text-xs font-semibold">{t(`facts.${fact.kind}`)}</dt>
        <dd>{value}</dd>
        <dd>
          <VerifiedMark source={origin.source} url={origin.url} />
        </dd>
      </div>
    );
  }
  return (
    <div
      className={`${origin.confirmed ? SOLID : DASHED} flex flex-col gap-1 rounded-xl px-4 py-3`}
    >
      <dt className="text-soft text-xs font-semibold">{t(`facts.${fact.kind}`)}</dt>
      <dd>
        <Cited citations={[origin.citation]}>{value}</Cited>
      </dd>
      <dd className="text-soft text-xs">{t(origin.confirmed ? "verified" : "aiFact")}</dd>
    </div>
  );
}

function VerifiedMark({
  source,
  url,
}: {
  source: "WIKIDATA" | "IMSLP" | "MUSICBRAINZ";
  url: string | null;
}) {
  const t = useTranslations("WorkSheet");
  const name = t(`verifiedSources.${source}`);
  return (
    <p className="text-soft text-xs">
      {url === null
        ? `${t("verified")} · ${name}`
        : t.rich("verifiedIn", {
            source: name,
            link: (text) => (
              <a href={url} target="_blank" rel="noopener noreferrer" className="link">
                {text}
                <span className="sr-only"> ({t("opensOutside")})</span>
              </a>
            ),
          })}
    </p>
  );
}

function formatFact(fact: ViewFact, locale: Locale, minutes: (value: number) => string): string {
  const display = fact.display;
  switch (display.type) {
    case "YEARS":
      return formatYears(display, locale);
    case "DATE":
      return formatFactDate(display.date, locale);
    case "MINUTES":
      return minutes(display.minutes);
    case "LABELS":
      return new Intl.ListFormat(locale, { type: "conjunction" }).format(display.labels);
    case "TEXT":
      return display.text;
  }
}

/** Una sección redactada con IA: borde discontinuo y el texto que lo dice. */
function AiBlock({ lang, children }: { lang?: string; children: ReactNode }) {
  const t = useTranslations("WorkSheet");
  return (
    <div lang={lang} className={`${DASHED} flex flex-col gap-4 rounded-2xl p-4 sm:p-5`}>
      <p className="text-soft text-xs font-semibold">{t("aiText")}</p>
      {children}
    </div>
  );
}

function Paragraphs({ paragraphs }: { paragraphs: ViewParagraph[] }) {
  return paragraphs.map((paragraph, index) => (
    <p key={index} className="leading-relaxed">
      {paragraph.claims.map((claim, position) => (
        <span key={position}>
          {position > 0 && " "}
          <Cited citations={claim.citations} className="inline">
            {claim.text}
          </Cited>
        </span>
      ))}
    </p>
  ));
}

function DeeperBlock({ paragraphs }: { paragraphs: ViewParagraph[] }) {
  const t = useTranslations("WorkSheet");
  if (paragraphs.length === 0) return null;
  return (
    <Deeper label={t("deeper")}>
      <Paragraphs paragraphs={paragraphs} />
    </Deeper>
  );
}

export function AboutBlock({ about, lang }: { about: ViewAboutSection; lang?: string }) {
  const t = useTranslations("WorkSheet");
  return (
    <Section id="about" title={t("aboutTitle")}>
      <AiBlock lang={lang}>
        {about.parts.map((part) => (
          <div key={part.part} className="flex flex-col gap-3">
            <h3 className="font-display text-xl">{t(`parts.${part.part}`)}</h3>
            <Paragraphs paragraphs={part.paragraphs} />
            <DeeperBlock paragraphs={part.deeper} />
          </div>
        ))}
      </AiBlock>
    </Section>
  );
}

export function OverviewBlock({
  overview,
  lang,
}: {
  overview: ViewOverviewSection;
  lang?: string;
}) {
  const t = useTranslations("WorkSheet");
  return (
    <Section id="overview" title={t("overviewTitle")}>
      <AiBlock lang={lang}>
        <Paragraphs paragraphs={overview.paragraphs} />
        <DeeperBlock paragraphs={overview.deeper} />
      </AiBlock>
    </Section>
  );
}

export function SourcesList({ sources }: { sources: SheetSource[] }) {
  const t = useTranslations("WorkSheet");
  if (sources.length === 0) return null;
  return (
    <Section id="sources" title={t("sourcesTitle")}>
      <ul className="flex flex-col gap-4">
        {sources.map((source) => (
          <li key={source.id} className={`${SOLID} rounded-xl px-4 py-3`}>
            <SourceDetails source={source} />
          </li>
        ))}
      </ul>
      <p className="text-soft text-sm">{t("sourcesNote")}</p>
    </Section>
  );
}
