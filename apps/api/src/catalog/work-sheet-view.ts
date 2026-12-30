import {
  AboutSectionSchema,
  AiFactValueSchema,
  type Citation,
  FACT_KINDS,
  type FactDisplay,
  FormOverviewSectionSchema,
  type Labels,
  LabelsSchema,
  type Locale,
  type Paragraph,
  type SheetSource,
  VerifiedFactValueSchema,
  type ViewAboutSection,
  type ViewFact,
  type ViewMovement,
  type ViewOverviewSection,
  type ViewParagraph,
  type WorkSheetView,
} from "@music/schemas";
import type { Prisma } from "../generated/prisma/client.js";
import { PUBLIC_CONTENT_STATUSES } from "../sheets/sheet-status.js";

/**
 * La ficha de una obra tal como la ve el público (specs/ficha-pagina.md). Solo lee lo guardado:
 * nunca llama a la IA ni a fuentes externas, y nunca devuelve el texto de los fragmentos.
 */
export interface WorkSheetParts {
  facts: ViewFact[];
  movements: ViewMovement[];
  sources: SheetSource[];
  sheet: WorkSheetView | null;
}

/** De un fragmento solo sale su documento y su sección. */
interface FragmentRef {
  documentId: string;
  section: string;
}

export async function loadWorkSheet(
  prisma: Prisma.TransactionClient,
  work: { id: string; sourcesStatus: string },
  locale: Locale,
): Promise<WorkSheetParts> {
  const [factRows, movementRows, contents] = await Promise.all([
    prisma.workFact.findMany({ where: { workId: work.id } }),
    // Los movimientos que se muestran son los verificados: la vista no tiene marca de IA para ellos.
    prisma.movement.findMany({
      where: { workId: work.id, source: { not: "WIKIPEDIA_AI" } },
      orderBy: { position: "asc" },
    }),
    prisma.generatedContent.findMany({
      where: {
        subjectType: "WORK",
        subjectId: work.id,
        section: { in: ["ABOUT", "FORM_OVERVIEW"] },
        status: { in: [...PUBLIC_CONTENT_STATUSES] },
      },
      include: { translations: { where: { locale: "ca" } } },
    }),
  ]);

  // El catalán solo si todas las secciones publicadas lo tienen al día: nunca se mezclan idiomas.
  const sheetLocale: Locale =
    locale === "ca" &&
    contents.length > 0 &&
    contents.every((content) => content.translations.some((row) => !row.isStale))
      ? "ca"
      : "es";
  /** El contenido de una sección en el idioma elegido; sin sección, nada. */
  const body = (section: "ABOUT" | "FORM_OVERVIEW"): unknown => {
    const content = contents.find((row) => row.section === section);
    if (content === undefined) return undefined;
    return sheetLocale === "ca"
      ? content.translations.find((row) => !row.isStale)?.content
      : content.content;
  };
  const about = AboutSectionSchema.safeParse(body("ABOUT"));
  const overview = FormOverviewSectionSchema.safeParse(body("FORM_OVERVIEW"));

  const aiFacts = factRows.filter((row) => row.source === "WIKIPEDIA_AI");
  const fragmentIds = new Set<string>(
    aiFacts.flatMap((row) => (row.fragmentId === null ? [] : [row.fragmentId])),
  );
  const paragraphs = [
    ...(about.success
      ? about.data.parts.flatMap((part) => [...part.paragraphs, ...part.deeper])
      : []),
    ...(overview.success ? [...overview.data.paragraphs, ...overview.data.deeper] : []),
  ];
  for (const paragraph of paragraphs) {
    for (const claim of paragraph.claims) for (const id of claim.fragmentIds) fragmentIds.add(id);
  }
  const fragments = new Map<string, FragmentRef>(
    (
      await prisma.sourceFragment.findMany({
        where: { id: { in: [...fragmentIds] } },
        select: { id: true, documentId: true, section: true },
      })
    ).map((row) => [row.id, { documentId: row.documentId, section: row.section }]),
  );

  // Las fuentes, en el orden en que se citan por primera vez en la página.
  const cited: string[] = [];
  const cite = (fragmentId: string): Citation | null => {
    const fragment = fragments.get(fragmentId);
    if (fragment === undefined) return null;
    if (!cited.includes(fragment.documentId)) cited.push(fragment.documentId);
    return { sourceId: fragment.documentId, section: fragment.section };
  };

  const facts = factRows
    .flatMap((row) => {
      const fact = toViewFact(row, locale, cite);
      return fact === null ? [] : [fact];
    })
    .sort((a, b) => FACT_KINDS.indexOf(a.kind) - FACT_KINDS.indexOf(b.kind));

  const viewParagraphs = (items: Paragraph[]): ViewParagraph[] =>
    items.flatMap((paragraph) => {
      const claims = paragraph.claims.flatMap((claim) => {
        const citations = uniqueCitations(
          claim.fragmentIds.flatMap((id) => {
            const citation = cite(id);
            return citation === null ? [] : [citation];
          }),
        );
        return citations.length === 0 ? [] : [{ text: claim.text, citations }];
      });
      return claims.length === 0 ? [] : [{ claims }];
    });

  let viewAbout: ViewAboutSection | null = null;
  if (about.success) {
    const parts = about.data.parts.flatMap((part) => {
      const kept = viewParagraphs(part.paragraphs);
      return kept.length === 0
        ? []
        : [{ part: part.part, paragraphs: kept, deeper: viewParagraphs(part.deeper) }];
    });
    viewAbout = parts.length === 0 ? null : { parts };
  }
  let viewOverview: ViewOverviewSection | null = null;
  if (overview.success) {
    const kept = viewParagraphs(overview.data.paragraphs);
    viewOverview =
      kept.length === 0 ? null : { paragraphs: kept, deeper: viewParagraphs(overview.data.deeper) };
  }

  const documents = await prisma.sourceDocument.findMany({ where: { id: { in: cited } } });
  const byId = new Map(documents.map((document) => [document.id, document]));
  const sources = cited.flatMap((id) => {
    const document = byId.get(id);
    if (document === undefined) return [];
    return [
      {
        id: document.id,
        type: document.type,
        title: document.title,
        author: document.author,
        year: document.year,
        url: document.url,
        license: document.license,
        language: document.language,
      },
    ];
  });

  return {
    facts,
    movements: movementRows.flatMap((row) => {
      const title = LabelsSchema.safeParse(row.title);
      const text = title.success ? label(title.data, locale) : null;
      return text === null
        ? []
        : [{ position: row.position, title: text, key: row.key, url: row.sourceUrl }];
    }),
    sources,
    sheet:
      viewAbout === null && viewOverview === null
        ? null
        : {
            locale: sheetLocale,
            about: viewAbout,
            overview: viewOverview,
            lowInformation: work.sourcesStatus === "NO_ARTICLE",
          },
  };
}

/** Un nombre en el idioma pedido o, si falta, en el primero que haya. */
export function label(labels: Labels, locale: Locale): string | null {
  for (const language of [locale, "es", "ca", "en"] as const) {
    const text = labels[language]?.trim();
    if (text) return text;
  }
  return null;
}

function uniqueCitations(citations: Citation[]): Citation[] {
  return citations.filter(
    (citation, index) =>
      citations.findIndex(
        (other) => other.sourceId === citation.sourceId && other.section === citation.section,
      ) === index,
  );
}

/** Un dato guardado, listo para la página. Lo que no cumple su esquema no sale. */
function toViewFact(
  row: {
    kind: ViewFact["kind"];
    value: Prisma.JsonValue;
    source: string;
    sourceUrl: string | null;
    fragmentId: string | null;
    confirmedAt: Date | null;
  },
  locale: Locale,
  cite: (fragmentId: string) => Citation | null,
): ViewFact | null {
  if (row.source === "WIKIPEDIA_AI") {
    const value = AiFactValueSchema.safeParse(row.value);
    if (!value.success || row.fragmentId === null) return null;
    const citation = cite(row.fragmentId);
    if (citation === null) return null;
    const text = (locale === "ca" ? value.data.text.ca : undefined) ?? value.data.text.es;
    return {
      kind: row.kind,
      display: { type: "TEXT", text },
      origin: { type: "AI", citation, confirmed: row.confirmedAt !== null },
    };
  }
  const value = VerifiedFactValueSchema.safeParse(row.value);
  if (!value.success || value.data.kind !== row.kind) return null;
  if (row.source !== "WIKIDATA" && row.source !== "IMSLP" && row.source !== "MUSICBRAINZ") {
    return null;
  }
  let display: FactDisplay | null;
  const data = value.data;
  switch (data.kind) {
    case "YEAR":
      display = { type: "YEARS", from: data.from, to: data.to };
      break;
    case "PREMIERE_DATE":
      display = { type: "DATE", date: data.date };
      break;
    case "DURATION":
      display = { type: "MINUTES", minutes: data.minutes };
      break;
    case "PREMIERE_PLACE":
    case "KEY": {
      const text = label(data.item.labels, locale);
      display = text === null ? null : { type: "LABELS", labels: [text] };
      break;
    }
    case "INSTRUMENTS": {
      const labels = data.items.flatMap((item) => label(item.labels, locale) ?? []);
      display = labels.length === 0 ? null : { type: "LABELS", labels };
      break;
    }
  }
  if (display === null) return null;
  return {
    kind: row.kind,
    display,
    origin: { type: "VERIFIED", source: row.source, url: row.sourceUrl },
  };
}
