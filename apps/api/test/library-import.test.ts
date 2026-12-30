import { createHash } from "node:crypto";
import { FakeEmbeddingProvider } from "@music/ai";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  type LibraryPart,
  type LibraryTitle,
  checkLibrary,
} from "../src/sources/library/library-index.js";
import {
  LibraryImportService,
  LibraryRejectedError,
} from "../src/sources/library/library-import.service.js";
import { SourcesService } from "../src/sources/sources.service.js";
import { FakeWikimedia } from "./support/fake-wikimedia.ts";
import { type TestApi, startTestApi } from "./support/test-api.ts";

const DAY = 24 * 60 * 60 * 1000;
const hash = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

const MOZART_LIFE = "Wolfgang Amadeus Mozart was born in Salzburg, Austria.";
const SYMPHONY = [
  "Focus Composition:",
  "Mozart, Symphony No. 41 in C Major, K. 551 (1788)",
  "Mozart's final symphony is one of his greatest compositions.",
  "A long quotation from a program annotator.",
].join("\n\n");
const SYMPHONY_LOADED = SYMPHONY.replace("\n\nA long quotation from a program annotator.", "");

describe("manual y libros (RAG, parte 2)", () => {
  let api: TestApi;
  let embeddings: FakeEmbeddingProvider;
  let service: LibraryImportService;
  let composerId: string;
  let codeCounter = 0;
  const code = () => `l${String(codeCounter++).padStart(4, "0")}`;

  async function createWork(data: { openOpusId: string; title: string }) {
    return (
      await api.prisma.work.create({
        data: {
          composerId,
          shortCode: code(),
          title: data.title,
          titleEs: data.title,
          titleEsSource: "ORIGINAL",
          titleCa: data.title,
          titleCaSource: "ORIGINAL",
          openOpusId: data.openOpusId,
        },
      })
    ).id;
  }

  const part = (data: Partial<LibraryPart> & Pick<LibraryPart, "id" | "start">): LibraryPart => ({
    title: data.id,
    skip: [],
    sha256: "0".repeat(64),
    assignedTo: null,
    ...data,
  });

  function manual(symphony = SYMPHONY): { title: LibraryTitle; texts: Map<string, string> } {
    const loaded = symphony.replace("\n\nA long quotation from a program annotator.", "");
    return {
      title: {
        id: "understanding-music",
        type: "TEXTBOOK",
        title: "Understanding Music: Past and Present",
        authors: [
          { name: "Alan Clark", deathYear: null },
          { name: "Thomas Heflin", deathYear: null },
        ],
        translators: [],
        editionYear: 2015,
        license: "CC BY-SA 4.0",
        language: "en",
        url: "https://human.libretexts.org/Bookshelves/Music/Music_Appreciation/Understanding_Music_-_Past_and_Present_(Clark_et_al.)",
        files: [
          {
            id: "mozart",
            url: "https://human.libretexts.org/Bookshelves/Music/Music_Appreciation/Understanding_Music_-_Past_and_Present_(Clark_et_al.)/05%3A_Music_of_the_Classical_Period/5.04%3A_Music_of_Wolfgang_Amadeus_Mozart_(1756-1791)",
            format: "LIBRETEXTS",
            parts: [
              part({
                id: "mozart-life",
                title: "Music of Wolfgang Amadeus Mozart",
                start: "Wolfgang Amadeus Mozart was born",
                sha256: hash(MOZART_LIFE),
                assignedTo: { composer: { wikidataId: "Q254" } },
              }),
              part({
                id: "symphony-41",
                title: "Symphony No. 41",
                start: "Focus Composition:",
                skip: ["A long quotation"],
                sha256: hash(loaded),
                assignedTo: { work: { openOpusId: "oo-41" } },
              }),
            ],
          },
        ],
      },
      texts: new Map([["texts/understanding-music/mozart.txt", `${MOZART_LIFE}\n\n${symphony}`]]),
    };
  }

  function prepared(source = manual()) {
    const { problems, parts } = checkLibrary({ titles: [source.title] }, source.texts, {
      year: 2026,
    });
    expect(problems).toEqual([]);
    return parts;
  }

  const documents = () =>
    api.prisma.sourceDocument.findMany({
      orderBy: [{ title: "asc" }, { fetchedAt: "asc" }],
      include: { fragments: { orderBy: { position: "asc" } } },
    });

  beforeAll(async () => {
    api = await startTestApi();
  });
  afterAll(async () => {
    if (api === undefined) return;
    await api.prisma
      .$executeRaw`TRUNCATE content_fragments, work_facts, movements, source_fragments, source_documents`;
    await api.close();
  });

  beforeEach(async () => {
    await api.prisma
      .$executeRaw`TRUNCATE content_fragments, work_facts, movements, source_fragments, source_documents`;
    await api.prisma.work.deleteMany();
    await api.prisma.composer.deleteMany();
    composerId = (
      await api.prisma.composer.create({
        data: {
          shortCode: code(),
          name: "Wolfgang Amadeus Mozart",
          nameEs: "Mozart",
          nameCa: "Mozart",
          wikidataId: "Q254",
        },
      })
    ).id;
    embeddings = new FakeEmbeddingProvider();
    service = new LibraryImportService(api.prisma, embeddings);
  });

  describe("importación", () => {
    it("cada parte asignada es un documento con su autor, licencia, dirección y fragmentos", async () => {
      const workId = await createWork({ openOpusId: "oo-41", title: "Symphony No. 41" });

      expect(await service.importParts(prepared())).toEqual({ loaded: 2, unchanged: 0 });

      const [life, symphony] = await documents();
      expect(life).toMatchObject({
        type: "TEXTBOOK",
        language: "en",
        title: "Understanding Music: Past and Present — Music of Wolfgang Amadeus Mozart",
        author: "Alan Clark; Thomas Heflin",
        year: 2015,
        license: "CC BY-SA 4.0",
        revisionId: hash(MOZART_LIFE),
        composerId,
        workId: null,
      });
      expect(life!.url).toContain("5.04%3A_Music_of_Wolfgang_Amadeus_Mozart");
      expect(symphony).toMatchObject({
        workId,
        composerId: null,
        revisionId: hash(SYMPHONY_LOADED),
      });
      // Sin títulos interiores, la sección es el título de la parte.
      expect(symphony!.fragments.map((f) => f.section)).toEqual(
        symphony!.fragments.map(() => "Symphony No. 41"),
      );
      expect(symphony!.fragments.map((f) => f.embeddingModel)).toEqual(
        symphony!.fragments.map(() => embeddings.model),
      );
    });

    it("los párrafos que se saltan no están en ningún fragmento", async () => {
      await createWork({ openOpusId: "oo-41", title: "Symphony No. 41" });
      await service.importParts(prepared());
      const texts = (await documents()).flatMap((d) => d.fragments.map((f) => f.text));
      expect(texts.join(" ")).toContain("final symphony");
      expect(texts.join(" ")).not.toContain("program annotator");
    });

    it("lanzado dos veces, no repite documentos ni fragmentos", async () => {
      await createWork({ openOpusId: "oo-41", title: "Symphony No. 41" });
      await service.importParts(prepared());
      const before = await documents();

      expect(await service.importParts(prepared())).toEqual({ loaded: 0, unchanged: 2 });
      const after = await documents();
      expect(after.map((d) => d.id)).toEqual(before.map((d) => d.id));
      expect(after.flatMap((d) => d.fragments.map((f) => f.id))).toEqual(
        before.flatMap((d) => d.fragments.map((f) => f.id)),
      );
    });

    it("una parte que cambia se guarda como versión nueva y la anterior se conserva", async () => {
      await createWork({ openOpusId: "oo-41", title: "Symphony No. 41" });
      await service.importParts(prepared());
      const changed = SYMPHONY.replace("greatest", "finest");

      expect(await service.importParts(prepared(manual(changed)))).toEqual({
        loaded: 1,
        unchanged: 1,
      });
      const versions = (await documents()).filter((d) => d.workId !== null);
      expect(versions).toHaveLength(2);
      expect(versions.every((d) => d.fragments.length > 0)).toBe(true);
    });

    it("una parte de una obra que no está en el catálogo se rechaza y no se guarda nada", async () => {
      const error = await service.importParts(prepared()).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(LibraryRejectedError);
      expect((error as LibraryRejectedError).problems).toEqual([
        { code: "UNKNOWN_WORK", at: "understanding-music/mozart/symphony-41", detail: "oo-41" },
      ]);
      expect(await documents()).toEqual([]);
    });

    it("una parte de un compositor que no está en el catálogo se rechaza", async () => {
      await createWork({ openOpusId: "oo-41", title: "Symphony No. 41" });
      const source = manual();
      source.title.files[0]!.parts[0]!.assignedTo = { composer: { wikidataId: "Q1339" } };
      const error = await service.importParts(prepared(source)).catch((e: unknown) => e);
      expect((error as LibraryRejectedError).problems).toEqual([
        { code: "UNKNOWN_COMPOSER", at: "understanding-music/mozart/mozart-life", detail: "Q1339" },
      ]);
    });

    it("una obra se encuentra también por su id de Wikidata", async () => {
      const workId = await createWork({ openOpusId: "oo-41", title: "Symphony No. 41" });
      await api.prisma.work.update({ where: { id: workId }, data: { wikidataId: "Q727071" } });
      const source = manual();
      source.title.files[0]!.parts[1]!.assignedTo = { work: { wikidataId: "Q727071" } };
      await service.importParts(prepared(source));
      expect((await documents()).filter((d) => d.workId === workId)).toHaveLength(1);
    });

    it("una obra sin artículo en Wikipedia que recibe una parte queda «con artículo propio»", async () => {
      const workId = await createWork({ openOpusId: "oo-41", title: "Symphony No. 41" });
      const checkedAt = new Date(Date.now() - DAY);
      await api.prisma.work.update({
        where: { id: workId },
        data: { sourcesStatus: "NO_ARTICLE", sourcesCheckedAt: checkedAt },
      });
      await service.importParts(prepared());
      const work = await api.prisma.work.findUniqueOrThrow({ where: { id: workId } });
      expect(work.sourcesStatus).toBe("OWN_ARTICLE");
      // No cambia cuándo se buscó en Wikipedia.
      expect(work.sourcesCheckedAt).toEqual(checkedAt);
    });
  });

  describe("búsqueda y Wikipedia", () => {
    let wiki: FakeWikimedia;
    let sources: SourcesService;

    beforeEach(() => {
      wiki = new FakeWikimedia();
      wiki.addEntity({ id: "Q254", sitelinks: { en: "Wolfgang Amadeus Mozart" } });
      wiki.addArticle("en", "Wolfgang Amadeus Mozart", "Q254", "Austrian composer.");
      wiki.addEntity({
        id: "Q727071",
        labelEn: "Symphony No. 41",
        composers: ["Q254"],
        sitelinks: { en: "Symphony No. 41 (Mozart)" },
      });
      wiki.addArticle(
        "en",
        "Symphony No. 41 (Mozart)",
        "Q727071",
        "The Jupiter Symphony.\n\n== Premiere ==\nIts premiere is not documented.",
      );
      wiki.search.set("Symphony No. 41 Wolfgang Amadeus Mozart", [
        { title: "Symphony No. 41 (Mozart)", wikibaseItem: "Q727071", disambiguation: false },
      ]);
      sources = new SourcesService(api.prisma, wiki, embeddings);
    });

    it("los fragmentos del manual llegan con su tipo, autor, licencia y dirección", async () => {
      const workId = await createWork({ openOpusId: "oo-41", title: "Symphony No. 41" });
      await service.importParts(prepared());

      const found = await sources.findFragments(workId, "forma de la sinfonía", {
        target: "LOCAL",
      });
      const fromWork = found.find((f) => f.owner === "WORK")!;
      expect(fromWork).toMatchObject({
        type: "TEXTBOOK",
        source: {
          title: "Understanding Music: Past and Present — Symphony No. 41",
          author: "Alan Clark; Thomas Heflin",
          license: "CC BY-SA 4.0",
          year: 2015,
        },
      });
      // La parte del compositor llega como texto del compositor, que tiene su tope de 3.
      expect(found.find((f) => f.owner === "COMPOSER")).toMatchObject({ type: "TEXTBOOK" });
    });

    it("una obra con textos del manual cuyas fuentes nunca se buscaron busca su artículo en Wikipedia", async () => {
      const workId = await createWork({ openOpusId: "oo-41", title: "Symphony No. 41" });
      await service.importParts(prepared());

      expect(await sources.ensureSources(workId)).toBe("OWN_ARTICLE");
      expect(wiki.calls).toBeGreaterThan(0);
      const wikipedia = await api.prisma.sourceDocument.findMany({
        where: { workId, type: "WIKIPEDIA" },
      });
      expect(wikipedia.map((d) => d.title)).toEqual(["Symphony No. 41 (Mozart)"]);
    });

    it("un compositor con textos del manual sigue recibiendo su artículo de Wikipedia", async () => {
      const workId = await createWork({ openOpusId: "oo-41", title: "Symphony No. 41" });
      await service.importParts(prepared());

      await sources.ensureSources(workId);
      const wikipedia = await api.prisma.sourceDocument.findMany({
        where: { composerId, type: "WIKIPEDIA" },
      });
      expect(wikipedia.map((d) => d.title)).toEqual(["Wolfgang Amadeus Mozart"]);
    });

    it("si se buscó hace menos de 90 días, no se vuelve a buscar", async () => {
      const workId = await createWork({ openOpusId: "oo-41", title: "Symphony No. 41" });
      await api.prisma.work.update({
        where: { id: workId },
        data: { sourcesStatus: "NO_ARTICLE", sourcesCheckedAt: new Date(Date.now() - DAY) },
      });
      await service.importParts(prepared());

      expect(await sources.ensureSources(workId)).toBe("OWN_ARTICLE");
      expect(wiki.calls).toBe(0);
    });

    it("pasados 90 días, se vuelve a buscar", async () => {
      const workId = await createWork({ openOpusId: "oo-41", title: "Symphony No. 41" });
      await api.prisma.work.update({
        where: { id: workId },
        data: { sourcesStatus: "NO_ARTICLE", sourcesCheckedAt: new Date(Date.now() - 91 * DAY) },
      });
      await service.importParts(prepared());

      expect(await sources.ensureSources(workId)).toBe("OWN_ARTICLE");
      expect(wiki.calls).toBeGreaterThan(0);
    });
  });
});
