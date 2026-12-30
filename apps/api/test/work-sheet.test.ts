import { FakeEmbeddingProvider } from "@music/ai";
import { type WorkDetail, WorkDetailSchema } from "@music/schemas";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { googleUser, openSession } from "./support/client.ts";
import { type TestApi, startTestApi } from "./support/test-api.ts";

/** La ficha que ve el público en `GET /api/works/{id}` (specs/ficha-pagina.md). */

let api: TestApi;
const http = () => request(api.app.getHttpServer());
const embeddings = new FakeEmbeddingProvider();
let composerId: string;
let counter = 0;

beforeAll(async () => {
  api = await startTestApi();
  const composer = await api.prisma.composer.create({
    data: {
      shortCode: "cmpf1",
      openOpusId: "cmpf1",
      name: "Ludwig van Beethoven",
      nameEs: "Ludwig van Beethoven",
      nameCa: "Ludwig van Beethoven",
    },
  });
  composerId = composer.id;
});
afterAll(async () => {
  if (api === undefined) return;
  await clean();
  await api.close();
});
beforeEach(clean);

async function clean() {
  await api.prisma.$executeRaw`
    TRUNCATE translations, content_fragments, generated_contents, work_facts, movements,
             source_fragments, source_documents`;
  await api.prisma.work.deleteMany();
}

async function createWork(sourcesStatus: "OWN_ARTICLE" | "NO_ARTICLE" = "OWN_ARTICLE") {
  counter++;
  return api.prisma.work.create({
    data: {
      composerId,
      shortCode: `f${String(counter).padStart(4, "0")}`,
      openOpusId: `fo${counter}`,
      wikidataId: `Q8${counter}`,
      title: "Symphony No. 5",
      titleEs: "Sinfonía n.º 5",
      titleEsSource: "ORIGINAL",
      titleCa: "Simfonia núm. 5",
      titleCaSource: "RULES",
      sourcesStatus,
    },
  });
}

/** Un documento con un fragmento por texto, todos en la misma sección. */
async function addDocument(
  workId: string,
  data: { type: "WIKIPEDIA" | "BOOK"; section: string; texts: string[] },
) {
  counter++;
  const book = data.type === "BOOK";
  const document = await api.prisma.sourceDocument.create({
    data: {
      type: data.type,
      language: book ? "en" : "es",
      title: book ? "Stories of Symphonic Music — Beethoven" : "Sinfonía n.º 5 (Beethoven)",
      url: book ? "https://www.gutenberg.org/ebooks/57063" : "https://es.wikipedia.org/wiki/X",
      revisionId: String(counter),
      license: book ? "PUBLIC_DOMAIN" : "CC BY-SA 4.0",
      ...(book ? { author: "Lawrence Gilman", year: 1907 } : {}),
      workId,
    },
  });
  const vector = `[${(await embeddings.embedQuery("x")).join(",")}]`;
  const ids: string[] = [];
  for (const [position, text] of data.texts.entries()) {
    const [row] = await api.prisma.$queryRaw<{ id: string }[]>`
      INSERT INTO source_fragments (document_id, section, position, text, embedding, embedding_model)
      VALUES (${document.id}::uuid, ${data.section}, ${position}, ${text}, ${vector}::vector,
              ${embeddings.model})
      RETURNING id`;
    ids.push(row!.id);
  }
  return { documentId: document.id, ids };
}

const FRAGMENT_TEXT = "Se estrenó el 22 de diciembre de 1808 en el Theater an der Wien.";

/** Una obra con datos de Wikidata, un dato leído por la IA y la ficha publicada. */
async function workWithSheet(
  options: {
    sourcesStatus?: "OWN_ARTICLE" | "NO_ARTICLE";
    translation?: "FRESH" | "STALE" | "NONE";
    overviewStatus?: "UNREVIEWED" | "HIDDEN" | "FAILED";
  } = {},
) {
  const work = await createWork(options.sourcesStatus);
  const wiki = await addDocument(work.id, {
    type: "WIKIPEDIA",
    section: "Estreno",
    texts: [FRAGMENT_TEXT, "Dura unos 33 minutos."],
  });
  const book = await addDocument(work.id, {
    type: "BOOK",
    section: "Symphony in C minor",
    texts: ["Fate knocks at the door."],
  });
  const [premiere, duration] = wiki.ids as [string, string];
  const [fate] = book.ids as [string];

  await api.prisma.workFact.createMany({
    data: [
      {
        workId: work.id,
        kind: "YEAR",
        value: { kind: "YEAR", from: 1804, to: 1808 },
        source: "WIKIDATA",
        sourceUrl: "https://www.wikidata.org/wiki/Q1",
      },
      {
        workId: work.id,
        kind: "KEY",
        value: { kind: "KEY", item: { qid: "Q2", labels: { es: "do menor", en: "C minor" } } },
        source: "WIKIDATA",
        sourceUrl: "https://www.wikidata.org/wiki/Q1",
      },
      {
        workId: work.id,
        kind: "DURATION",
        value: { text: { es: "33 minutos", ca: "33 minuts" }, quote: "Dura unos 33 minutos." },
        source: "WIKIPEDIA_AI",
        fragmentId: duration,
      },
    ],
  });
  await api.prisma.movement.create({
    data: {
      workId: work.id,
      position: 1,
      title: { en: "Allegro con brio" },
      source: "WIKIDATA",
      sourceUrl: "https://www.wikidata.org/wiki/Q1",
    },
  });

  const claim = (text: string, fragmentIds: string[]) => ({ text, fragmentIds });
  const about = (lang: "es" | "ca") => ({
    parts: [
      {
        part: "ORIGIN",
        paragraphs: [
          {
            claims: [
              claim(
                lang === "es" ? "Se estrenó en Viena en 1808." : "Es va estrenar a Viena el 1808.",
                [premiere],
              ),
            ],
          },
        ],
        deeper: [
          {
            claims: [
              claim(lang === "es" ? "Gilman la ve como el destino." : "Gilman hi veu el destí.", [
                fate,
                premiere,
              ]),
            ],
          },
        ],
      },
    ],
  });
  const overview = (lang: "es" | "ca") => ({
    paragraphs: [
      { claims: [claim(lang === "es" ? "Dura 33 minutos." : "Dura 33 minuts.", [duration])] },
    ],
    deeper: [],
  });
  const models = { writer: "gemma4:12b", reviewer: "ministral-3:14b", translator: "gemma4:12b" };
  const save = async (
    section: "ABOUT" | "FORM_OVERVIEW",
    status: string,
    es: object,
    ca: object,
  ) => {
    const content = await api.prisma.generatedContent.create({
      data: {
        subjectType: "WORK",
        subjectId: work.id,
        section,
        content: es,
        status: status as "UNREVIEWED",
        models,
        promptVersion: "2026-12-30.4",
      },
    });
    if ((options.translation ?? "FRESH") !== "NONE") {
      await api.prisma.translation.create({
        data: {
          contentId: content.id,
          locale: "ca",
          content: ca,
          isStale: options.translation === "STALE",
          model: "gemma4:12b",
        },
      });
    }
  };
  await save("ABOUT", "UNREVIEWED", about("es"), about("ca"));
  await save(
    "FORM_OVERVIEW",
    options.overviewStatus ?? "UNREVIEWED",
    overview("es"),
    overview("ca"),
  );
  return { work, wikiId: wiki.documentId, bookId: book.documentId };
}

async function getWork(code: string, locale: "es" | "ca", auth?: Record<string, string>) {
  const call = http().get(`/api/works/${code}?locale=${locale}`);
  const response = await (auth ? call.set(auth) : call).expect(200);
  return {
    body: WorkDetailSchema.parse(response.body) as WorkDetail,
    raw: JSON.stringify(response.body),
  };
}

describe("ficha de la obra para el público (F-03, parte 2c)", () => {
  it("con la ficha hecha, un visitante ve datos, secciones y fuentes, sin el texto de los fragmentos", async () => {
    const { work, wikiId, bookId } = await workWithSheet();
    const { body, raw } = await getWork(work.shortCode, "es");

    expect(body.sheetStatus).toBe("READY");
    expect(body.facts).toEqual([
      {
        kind: "YEAR",
        display: { type: "YEARS", from: 1804, to: 1808 },
        origin: { type: "VERIFIED", source: "WIKIDATA", url: "https://www.wikidata.org/wiki/Q1" },
      },
      {
        kind: "KEY",
        display: { type: "LABELS", labels: ["do menor"] },
        origin: { type: "VERIFIED", source: "WIKIDATA", url: "https://www.wikidata.org/wiki/Q1" },
      },
      {
        kind: "DURATION",
        display: { type: "TEXT", text: "33 minutos" },
        origin: {
          type: "AI",
          citation: { sourceId: wikiId, section: "Estreno" },
          confirmed: false,
        },
      },
    ]);
    // Sin título en castellano, el de la fuente.
    expect(body.movements).toEqual([
      {
        position: 1,
        title: "Allegro con brio",
        key: null,
        url: "https://www.wikidata.org/wiki/Q1",
      },
    ]);
    expect(body.sheet).toEqual({
      locale: "es",
      lowInformation: false,
      about: {
        parts: [
          {
            part: "ORIGIN",
            paragraphs: [
              {
                claims: [
                  {
                    text: "Se estrenó en Viena en 1808.",
                    citations: [{ sourceId: wikiId, section: "Estreno" }],
                  },
                ],
              },
            ],
            deeper: [
              {
                claims: [
                  {
                    text: "Gilman la ve como el destino.",
                    citations: [
                      { sourceId: bookId, section: "Symphony in C minor" },
                      { sourceId: wikiId, section: "Estreno" },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      overview: {
        paragraphs: [
          {
            claims: [
              { text: "Dura 33 minutos.", citations: [{ sourceId: wikiId, section: "Estreno" }] },
            ],
          },
        ],
        deeper: [],
      },
    });
    // Cada documento, una vez, aunque lo citen varias afirmaciones y el dato de la IA.
    expect(body.sources).toEqual([
      {
        id: wikiId,
        type: "WIKIPEDIA",
        title: "Sinfonía n.º 5 (Beethoven)",
        author: null,
        year: null,
        url: "https://es.wikipedia.org/wiki/X",
        license: "CC BY-SA 4.0",
        language: "es",
      },
      {
        id: bookId,
        type: "BOOK",
        title: "Stories of Symphonic Music — Beethoven",
        author: "Lawrence Gilman",
        year: 1907,
        url: "https://www.gutenberg.org/ebooks/57063",
        license: "PUBLIC_DOMAIN",
        language: "en",
      },
    ]);
    expect(raw).not.toContain(FRAGMENT_TEXT);
    expect(raw).not.toContain("Fate knocks");
    expect(raw).not.toContain("Dura unos 33 minutos.");
  });

  it("con una sesión responde igual que sin ella", async () => {
    const { work } = await workWithSheet();
    const listener = await openSession(api, googleUser());
    const anonymous = await getWork(work.shortCode, "es");
    const signedIn = await getWork(work.shortCode, "es", listener.auth);
    expect(signedIn.body).toEqual(anonymous.body);
  });

  it("en catalán, con traducción, todo sale en catalán", async () => {
    const { work } = await workWithSheet();
    const { body } = await getWork(work.shortCode, "ca");
    expect(body.sheet).toMatchObject({
      locale: "ca",
      about: {
        parts: [{ paragraphs: [{ claims: [{ text: "Es va estrenar a Viena el 1808." }] }] }],
      },
      overview: { paragraphs: [{ claims: [{ text: "Dura 33 minuts." }] }] },
    });
    expect(body.facts.find((fact) => fact.kind === "DURATION")?.display).toEqual({
      type: "TEXT",
      text: "33 minuts",
    });
    // Sin etiqueta en catalán, la de otro idioma antes que nada.
    expect(body.facts.find((fact) => fact.kind === "KEY")?.display).toEqual({
      type: "LABELS",
      labels: ["do menor"],
    });
  });

  it("en catalán, sin traducción o con la traducción desfasada, se ve en castellano", async () => {
    for (const translation of ["NONE", "STALE"] as const) {
      await clean();
      const { work } = await workWithSheet({ translation });
      const { body } = await getWork(work.shortCode, "ca");
      expect(body.sheet, translation).toMatchObject({
        locale: "es",
        about: {
          parts: [{ paragraphs: [{ claims: [{ text: "Se estrenó en Viena en 1808." }] }] }],
        },
        overview: { paragraphs: [{ claims: [{ text: "Dura 33 minutos." }] }] },
      });
    }
  });

  it("una sección oculta o fallida no sale, y sus fuentes tampoco si nadie más las cita", async () => {
    for (const overviewStatus of ["HIDDEN", "FAILED"] as const) {
      await clean();
      const { work } = await workWithSheet({ overviewStatus });
      const { body } = await getWork(work.shortCode, "es");
      expect(body.sheet?.overview, overviewStatus).toBeNull();
      expect(body.sheet?.about).not.toBeNull();
    }
  });

  it("una obra sin artículo propio avisa de que hay poca información", async () => {
    const { work } = await workWithSheet({ sourcesStatus: "NO_ARTICLE" });
    const { body } = await getWork(work.shortCode, "es");
    expect(body.sheet?.lowInformation).toBe(true);
  });

  it("sin ficha, se ven los datos verificados y nada más", async () => {
    const work = await createWork();
    await api.prisma.workFact.create({
      data: {
        workId: work.id,
        kind: "DURATION",
        value: { kind: "DURATION", minutes: 33 },
        source: "WIKIDATA",
        sourceUrl: "https://www.wikidata.org/wiki/Q1",
      },
    });
    const { body } = await getWork(work.shortCode, "es");
    expect(body).toMatchObject({
      sheetStatus: "NONE",
      sheet: null,
      sources: [],
      movements: [],
      facts: [
        {
          kind: "DURATION",
          display: { type: "MINUTES", minutes: 33 },
          origin: { type: "VERIFIED", source: "WIKIDATA" },
        },
      ],
    });
  });

  it("un dato guardado que no cumple su esquema no sale", async () => {
    const work = await createWork();
    await api.prisma.workFact.create({
      data: {
        workId: work.id,
        kind: "YEAR",
        value: { kind: "YEAR", from: "mil" },
        source: "WIKIDATA",
        sourceUrl: "https://www.wikidata.org/wiki/Q1",
      },
    });
    const { body } = await getWork(work.shortCode, "es");
    expect(body.facts).toEqual([]);
  });
});
