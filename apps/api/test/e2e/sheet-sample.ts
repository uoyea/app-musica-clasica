import type { PrismaClient } from "../../src/generated/prisma/client.ts";

/**
 * Dos fichas publicadas para los tests E2E de la ficha (specs/ficha-pagina.md), sobre obras del
 * catálogo de muestra:
 * - La suite de Bach: completa, con traducción, un libro, datos de Wikidata y uno leído por la IA.
 * - «La canción de la tierra»: sin traducción y sin artículo propio.
 * Los fragmentos llevan un vector vacío: aquí no se busca nada.
 */
export const SHEET_SAMPLE = {
  suite: "Suite para violonchelo n.º 1, BWV 1007",
  lied: "La canción de la tierra",
} as const;

const VECTOR = `[${Array.from({ length: 384 }, () => 0).join(",")}]`;

export async function seedSheets(prisma: PrismaClient): Promise<void> {
  const suite = await prisma.work.findFirstOrThrow({ where: { titleEs: SHEET_SAMPLE.suite } });
  const lied = await prisma.work.findFirstOrThrow({ where: { titleEs: SHEET_SAMPLE.lied } });

  const wiki = await documentWith(prisma, suite.id, {
    type: "WIKIPEDIA",
    language: "es",
    title: "Suites para violonchelo solo (Bach)",
    url: "https://es.wikipedia.org/wiki/Suites_para_violonchelo_solo_(Bach)",
    license: "CC BY-SA 4.0",
    section: "Historia",
    texts: ["Fragmento de la historia.", "Fragmento de la duración."],
  });
  const book = await documentWith(prisma, suite.id, {
    type: "BOOK",
    language: "en",
    title: "The Art of the Violoncello (Bach)",
    url: "https://www.gutenberg.org/ebooks/1",
    license: "PUBLIC_DOMAIN",
    author: "Autor de muestra",
    year: 1907,
    section: "The suites",
    texts: ["Fragmento del libro."],
  });
  const [history, duration] = wiki;
  const [opinion] = book;

  const wikidataUrl = "https://www.wikidata.org/wiki/Q1";
  await prisma.workFact.createMany({
    data: [
      {
        workId: suite.id,
        kind: "YEAR",
        value: { kind: "YEAR", from: 1717, to: 1723 },
        source: "WIKIDATA",
        sourceUrl: wikidataUrl,
      },
      {
        workId: suite.id,
        kind: "KEY",
        value: { kind: "KEY", item: { qid: "Q2", labels: { es: "sol mayor", ca: "sol major" } } },
        source: "WIKIDATA",
        sourceUrl: wikidataUrl,
      },
      {
        workId: suite.id,
        kind: "DURATION",
        value: { text: { es: "unos 20 minutos", ca: "uns 20 minuts" }, quote: "dura 20 minutos" },
        source: "WIKIPEDIA_AI",
        fragmentId: duration!,
      },
    ],
  });
  await prisma.movement.createMany({
    data: ["Prélude", "Allemande"].map((title, index) => ({
      workId: suite.id,
      position: index + 1,
      title: { en: title },
      source: "WIKIDATA" as const,
      sourceUrl: wikidataUrl,
    })),
  });

  const claim = (text: string, fragmentIds: string[]) => ({ text, fragmentIds });
  // Sin «Legado»: la ficha no deja hueco.
  const about = (es: boolean) => ({
    parts: [
      {
        part: "ORIGIN",
        paragraphs: [
          {
            claims: [
              claim(es ? "Bach la escribió en Köthen." : "Bach la va escriure a Köthen.", [
                history!,
              ]),
            ],
          },
        ],
        deeper: [
          {
            claims: [
              claim(
                es
                  ? "Un crítico la vio como un ejercicio."
                  : "Un crític la va veure com un exercici.",
                [opinion!],
              ),
            ],
          },
        ],
      },
      {
        part: "PREMIERE",
        paragraphs: [
          {
            claims: [
              claim(
                es ? "Se difundió en copias manuscritas." : "Es va difondre en còpies manuscrites.",
                [history!],
              ),
            ],
          },
        ],
        deeper: [],
      },
    ],
  });
  const overview = (es: boolean) => ({
    paragraphs: [
      {
        claims: [
          claim(es ? "Tiene seis movimientos de danza." : "Té sis moviments de dansa.", [history!]),
        ],
      },
    ],
    deeper: [],
  });
  await publish(prisma, suite.id, "ABOUT", about(true), about(false));
  await publish(prisma, suite.id, "FORM_OVERVIEW", overview(true), overview(false));

  // «La canción de la tierra»: sin artículo propio y sin traducir.
  await prisma.work.update({ where: { id: lied.id }, data: { sourcesStatus: "NO_ARTICLE" } });
  const [composerText] = await documentWith(prisma, lied.id, {
    type: "WIKIPEDIA",
    language: "es",
    title: "Gustav Mahler",
    url: "https://es.wikipedia.org/wiki/Gustav_Mahler",
    license: "CC BY-SA 4.0",
    section: "Obra",
    texts: ["Fragmento sobre Mahler."],
  });
  await publish(
    prisma,
    lied.id,
    "ABOUT",
    {
      parts: [
        {
          part: "ORIGIN",
          paragraphs: [{ claims: [claim("Mahler la compuso tras 1907.", [composerText!])] }],
          deeper: [],
        },
      ],
    },
    null,
  );
}

async function documentWith(
  prisma: PrismaClient,
  workId: string,
  data: {
    type: "WIKIPEDIA" | "BOOK";
    language: string;
    title: string;
    url: string;
    license: string;
    author?: string;
    year?: number;
    section: string;
    texts: string[];
  },
): Promise<string[]> {
  const { section, texts, ...document } = data;
  const created = await prisma.sourceDocument.create({
    data: { ...document, revisionId: "e2e", workId },
  });
  const ids: string[] = [];
  for (const [position, text] of texts.entries()) {
    const [row] = await prisma.$queryRaw<{ id: string }[]>`
      INSERT INTO source_fragments (document_id, section, position, text, embedding, embedding_model)
      VALUES (${created.id}::uuid, ${section}, ${position}, ${text}, ${VECTOR}::vector, 'e2e')
      RETURNING id`;
    ids.push(row!.id);
  }
  return ids;
}

async function publish(
  prisma: PrismaClient,
  workId: string,
  section: "ABOUT" | "FORM_OVERVIEW",
  es: object,
  ca: object | null,
): Promise<void> {
  const content = await prisma.generatedContent.create({
    data: {
      subjectType: "WORK",
      subjectId: workId,
      section,
      content: es,
      status: "UNREVIEWED",
      models: { writer: "e2e", reviewer: "e2e", translator: "e2e" },
      promptVersion: "e2e",
    },
  });
  if (ca !== null) {
    await prisma.translation.create({
      data: { contentId: content.id, locale: "ca", content: ca, model: "e2e" },
    });
  }
}
