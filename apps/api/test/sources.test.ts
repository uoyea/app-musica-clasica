import { FakeEmbeddingProvider } from "@music/ai";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CatalogHttpError } from "../src/catalog/polite-http.js";
import { SourcesService, SourcesUnavailableError } from "../src/sources/sources.service.js";
import type {
  WikidataEntity,
  WikimediaApi,
  WikipediaArticle,
  WikipediaLanguage,
} from "../src/sources/wikimedia-client.js";
import { type TestApi, startTestApi } from "./support/test-api.ts";

const DAY = 24 * 60 * 60 * 1000;

/** Wikipedia y Wikidata falsas, en memoria. Cuentan las llamadas y pueden caerse. */
class FakeWikimedia implements WikimediaApi {
  entities = new Map<string, WikidataEntity>();
  articles = new Map<string, WikipediaArticle>();
  search = new Map<
    string,
    { title: string; wikibaseItem: string | null; disambiguation: boolean }[]
  >();
  calls = 0;
  down = false;
  /** Para probar peticiones simultáneas: cada respuesta tarda un poco. */
  delayMs = 0;

  async #call(): Promise<void> {
    this.calls++;
    if (this.delayMs > 0) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    if (this.down) throw new CatalogHttpError("es.wikipedia.org respondió 503", 503);
  }

  async getEntities(ids: readonly string[]) {
    await this.#call();
    return new Map(
      ids.flatMap((id) => (this.entities.has(id) ? [[id, this.entities.get(id)!]] : [])),
    );
  }

  async getArticle(language: WikipediaLanguage, title: string) {
    await this.#call();
    return this.articles.get(`${language}:${title}`) ?? null;
  }

  async searchArticles(query: string) {
    await this.#call();
    return this.search.get(query) ?? [];
  }

  /** Un artículo con su entidad, en el idioma indicado. */
  addArticle(
    language: WikipediaLanguage,
    title: string,
    entity: string,
    text: string,
    revision = "100",
  ) {
    this.articles.set(`${language}:${title}`, {
      language,
      title,
      url: `https://${language}.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`,
      revisionId: revision,
      wikibaseItem: entity,
      disambiguation: false,
      text,
    });
  }

  addEntity(entity: Partial<WikidataEntity> & { id: string }) {
    this.entities.set(entity.id, {
      labelEn: null,
      sitelinks: {},
      composers: [],
      codes: new Map(),
      ...entity,
    });
  }
}

describe("fuentes (RAG)", () => {
  let api: TestApi;
  let wiki: FakeWikimedia;
  let embeddings: FakeEmbeddingProvider;
  let service: SourcesService;
  let composerId: string;
  let codeCounter = 0;

  const code = () => `t${String(codeCounter++).padStart(4, "0")}`;

  async function createWork(data: { title: string; wikidataId?: string; composer?: string }) {
    const work = await api.prisma.work.create({
      data: {
        composerId: data.composer ?? composerId,
        shortCode: code(),
        title: data.title,
        titleEs: data.title,
        titleEsSource: "ORIGINAL",
        titleCa: data.title,
        titleCaSource: "ORIGINAL",
        wikidataId: data.wikidataId ?? null,
        // Una obra sin Wikidata viene de Open Opus (restricción de works).
        openOpusId: data.wikidataId === undefined ? `oo-${codeCounter}` : null,
      },
    });
    return work.id;
  }

  const documents = (where: object = {}) =>
    api.prisma.sourceDocument.findMany({ where, orderBy: [{ language: "asc" }] });
  const fragmentCount = () =>
    api.prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM source_fragments`;

  beforeAll(async () => {
    api = await startTestApi();
  });
  afterAll(async () => {
    // Los documentos impiden borrar obras: los demás tests no deben encontrarlos.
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
          name: "Ludwig van Beethoven",
          nameEs: "Beethoven",
          nameCa: "Beethoven",
          wikidataId: "Q255",
        },
      })
    ).id;

    wiki = new FakeWikimedia();
    wiki.addEntity({
      id: "Q255",
      sitelinks: { es: "Ludwig van Beethoven", en: "Ludwig van Beethoven" },
    });
    wiki.addArticle(
      "es",
      "Ludwig van Beethoven",
      "Q255",
      "Compositor alemán.\n\n== Vida ==\nNació en Bonn.",
    );
    wiki.addArticle(
      "en",
      "Ludwig van Beethoven",
      "Q255",
      "German composer.\n\n== Life ==\nBorn in Bonn.",
    );

    wiki.addEntity({
      id: "Q188709",
      labelEn: "Symphony No. 5",
      composers: ["Q255"],
      sitelinks: {
        es: "Sinfonía n.º 5 (Beethoven)",
        ca: "Simfonia núm. 5 (Beethoven)",
        en: "Symphony No. 5 (Beethoven)",
        de: "5. Sinfonie (Beethoven)",
      },
    });
    wiki.addArticle(
      "es",
      "Sinfonía n.º 5 (Beethoven)",
      "Q188709",
      "La quinta sinfonía.\n\n== Forma ==\nEl primer movimiento tiene forma sonata.\n\n== Estreno ==\nSe estrenó en Viena en 1808.\n\n== Referencias ==\nUna cita.",
    );
    wiki.addArticle("ca", "Simfonia núm. 5 (Beethoven)", "Q188709", "La cinquena simfonia.");
    wiki.addArticle(
      "en",
      "Symphony No. 5 (Beethoven)",
      "Q188709",
      "The fifth symphony.\n\n== Form ==\nThe first movement is in sonata form.",
    );
    wiki.addArticle(
      "de",
      "5. Sinfonie (Beethoven)",
      "Q188709",
      "Die fünfte Sinfonie.\n\n== Form ==\nDer erste Satz steht in Sonatenhauptsatzform.",
    );

    embeddings = new FakeEmbeddingProvider();
    service = new SourcesService(api.prisma, wiki, embeddings);
  });

  describe("fuentes", () => {
    it("una obra enlazada guarda sus artículos en los cuatro idiomas y los del compositor, con dirección, versión y licencia", async () => {
      const workId = await createWork({ title: "Symphony No. 5", wikidataId: "Q188709" });

      expect(await service.ensureSources(workId)).toBe("OWN_ARTICLE");

      const own = await documents({ workId });
      expect(own.map((d) => d.language)).toEqual(["ca", "de", "en", "es"]);
      expect(own.find((d) => d.language === "es")).toMatchObject({
        type: "WIKIPEDIA",
        title: "Sinfonía n.º 5 (Beethoven)",
        url: "https://es.wikipedia.org/wiki/Sinfon%C3%ADa_n.%C2%BA_5_(Beethoven)",
        revisionId: "100",
        license: "CC BY-SA 4.0",
        composerId: null,
      });
      expect((await documents({ composerId })).map((d) => d.language)).toEqual(["en", "es"]);

      const work = await api.prisma.work.findUniqueOrThrow({ where: { id: workId } });
      expect(work.sourcesStatus).toBe("OWN_ARTICLE");
      expect(work.sourcesCheckedAt).not.toBeNull();

      const fragments = await api.prisma.$queryRaw<
        { section: string; text: string; embedding_model: string }[]
      >`
        SELECT f.section, f.text, f.embedding_model FROM source_fragments f
        JOIN source_documents d ON d.id = f.document_id WHERE d.work_id = ${workId}::uuid AND d.language = 'es'
        ORDER BY f.position`;
      expect(fragments).toEqual([
        { section: "", text: "La quinta sinfonía.", embedding_model: "fake-embedding" },
        {
          section: "Forma",
          text: "El primer movimiento tiene forma sonata.",
          embedding_model: "fake-embedding",
        },
        {
          section: "Estreno",
          text: "Se estrenó en Viena en 1808.",
          embedding_model: "fake-embedding",
        },
      ]);
    });

    it("si ya tiene fuentes, no vuelve a llamar a Wikipedia", async () => {
      const workId = await createWork({ title: "Symphony No. 5", wikidataId: "Q188709" });
      await service.ensureSources(workId);
      const calls = wiki.calls;

      expect(await service.ensureSources(workId)).toBe("OWN_ARTICLE");
      expect(wiki.calls).toBe(calls);
    });

    it("los artículos del compositor se guardan una vez para todas sus obras", async () => {
      wiki.addEntity({ id: "Q1", composers: ["Q255"], sitelinks: {} });
      const fifth = await createWork({ title: "Symphony No. 5", wikidataId: "Q188709" });
      const other = await createWork({ title: "Otra", wikidataId: "Q1" });
      await service.ensureSources(fifth);
      await service.ensureSources(other);

      expect(await documents({ composerId })).toHaveLength(2);
    });

    it("sin enlazar, descarta un artículo de otro compositor con el mismo título", async () => {
      const workId = await createWork({ title: "Symphony No. 5" });
      wiki.search.set("Symphony No. 5 Ludwig van Beethoven", [
        { title: "Symphony No. 5 (Mahler)", wikibaseItem: "Q7", disambiguation: false },
      ]);
      wiki.addEntity({
        id: "Q7",
        labelEn: "Symphony No. 5",
        composers: ["Q7304"],
        sitelinks: { en: "Symphony No. 5 (Mahler)" },
      });
      wiki.addArticle("en", "Symphony No. 5 (Mahler)", "Q7", "Mahler.");

      expect(await service.ensureSources(workId)).toBe("NO_ARTICLE");
      expect(await documents({ workId })).toEqual([]);
      expect(
        (await api.prisma.work.findUniqueOrThrow({ where: { id: workId } })).wikidataId,
      ).toBeNull();
    });

    it("sin enlazar, si la búsqueda da una sola obra del mismo compositor con el mismo título, la enlaza", async () => {
      const workId = await createWork({ title: "Symphony No. 5" });
      wiki.search.set("Symphony No. 5 Ludwig van Beethoven", [
        { title: "Symphony No. 5 (disambiguation)", wikibaseItem: "Q9", disambiguation: true },
        { title: "Symphony No. 5 (Beethoven)", wikibaseItem: "Q188709", disambiguation: false },
      ]);

      expect(await service.ensureSources(workId)).toBe("OWN_ARTICLE");
      expect((await api.prisma.work.findUniqueOrThrow({ where: { id: workId } })).wikidataId).toBe(
        "Q188709",
      );
      expect(await documents({ workId })).toHaveLength(4);
    });

    it("no enlaza una entidad que ya es de otra obra", async () => {
      await createWork({ title: "Quinta", wikidataId: "Q188709" });
      const workId = await createWork({ title: "Symphony No. 5" });
      wiki.search.set("Symphony No. 5 Ludwig van Beethoven", [
        { title: "Symphony No. 5 (Beethoven)", wikibaseItem: "Q188709", disambiguation: false },
      ]);

      expect(await service.ensureSources(workId)).toBe("NO_ARTICLE");
      expect(await documents({ workId })).toEqual([]);
    });

    it("una obra sin artículo propio guarda los del compositor y queda «sin artículo propio»", async () => {
      wiki.addEntity({ id: "Q1", composers: ["Q255"], sitelinks: {} });
      const workId = await createWork({ title: "Bagatela", wikidataId: "Q1" });

      expect(await service.ensureSources(workId)).toBe("NO_ARTICLE");
      expect(await documents({ workId })).toEqual([]);
      expect(await documents({ composerId })).toHaveLength(2);
      expect(
        (await api.prisma.work.findUniqueOrThrow({ where: { id: workId } })).sourcesStatus,
      ).toBe("NO_ARTICLE");
    });

    it("no usa un artículo al que se llega por redirección si es de otra entidad, ni una desambiguación", async () => {
      wiki.addEntity({
        id: "Q2",
        composers: ["Q255"],
        sitelinks: { en: "Suites", es: "Desambiguación" },
      });
      wiki.addArticle("en", "Suites", "Q756843", "Las seis suites.");
      wiki.articles.set("es:Desambiguación", {
        language: "es",
        title: "Desambiguación",
        url: "https://es.wikipedia.org/wiki/Desambiguaci%C3%B3n",
        revisionId: "1",
        wikibaseItem: "Q2",
        disambiguation: true,
        text: "Puede referirse a…",
      });
      const workId = await createWork({ title: "Suite", wikidataId: "Q2" });

      expect(await service.ensureSources(workId)).toBe("NO_ARTICLE");
      expect(await documents({ workId })).toEqual([]);
    });

    it("sin artículo propio, vuelve a buscar pasados 90 días, y no antes", async () => {
      wiki.addEntity({ id: "Q1", composers: ["Q255"], sitelinks: {} });
      const workId = await createWork({ title: "Bagatela", wikidataId: "Q1" });
      await service.ensureSources(workId);

      let calls = wiki.calls;
      await service.ensureSources(workId);
      expect(wiki.calls).toBe(calls);

      await api.prisma.work.update({
        where: { id: workId },
        data: { sourcesCheckedAt: new Date(Date.now() - 91 * DAY) },
      });
      wiki.addEntity({ id: "Q1", composers: ["Q255"], sitelinks: { en: "Bagatelle" } });
      wiki.addArticle("en", "Bagatelle", "Q1", "Una bagatela.");
      calls = wiki.calls;
      expect(await service.ensureSources(workId)).toBe("OWN_ARTICLE");
      expect(wiki.calls).toBeGreaterThan(calls);
    });

    it("con Wikipedia caída, son «no disponibles», no se guarda nada y el siguiente intento vuelve a probar", async () => {
      const workId = await createWork({ title: "Symphony No. 5", wikidataId: "Q188709" });
      wiki.down = true;

      await expect(service.ensureSources(workId)).rejects.toThrow(SourcesUnavailableError);
      expect(await documents()).toEqual([]);
      expect((await fragmentCount())[0]?.n).toBe(0n);
      expect(
        (await api.prisma.work.findUniqueOrThrow({ where: { id: workId } })).sourcesStatus,
      ).toBe("PENDING");

      wiki.down = false;
      expect(await service.ensureSources(workId)).toBe("OWN_ARTICLE");
    });

    it("sin el modelo de embeddings, son «no disponibles» y no se guarda nada", async () => {
      const workId = await createWork({ title: "Symphony No. 5", wikidataId: "Q188709" });
      const broken = new FakeEmbeddingProvider({ unavailable: true });

      await expect(
        new SourcesService(api.prisma, wiki, broken).ensureSources(workId),
      ).rejects.toThrow(SourcesUnavailableError);
      expect(await documents()).toEqual([]);
    });

    it("dos peticiones a la vez para la misma obra guardan cada artículo una sola vez", async () => {
      const workId = await createWork({ title: "Symphony No. 5", wikidataId: "Q188709" });
      wiki.delayMs = 20;
      const other = new SourcesService(api.prisma, wiki, embeddings);

      await Promise.all([
        service.ensureSources(workId),
        service.ensureSources(workId),
        other.ensureSources(workId),
      ]);

      expect(await documents({ workId })).toHaveLength(4);
      expect(await documents({ composerId })).toHaveLength(2);
    });

    it("al regenerar, guarda la versión nueva de un artículo cambiado y conserva la anterior con sus fragmentos", async () => {
      const workId = await createWork({ title: "Symphony No. 5", wikidataId: "Q188709" });
      await service.ensureSources(workId);
      const before = await fragmentCount();
      wiki.addArticle(
        "ca",
        "Simfonia núm. 5 (Beethoven)",
        "Q188709",
        "La cinquena simfonia, revisada.",
        "200",
      );

      await service.ensureSources(workId, { refresh: true });

      const catalan = await documents({ workId, language: "ca" });
      expect(catalan.map((d) => d.revisionId).sort()).toEqual(["100", "200"]);
      expect((await fragmentCount())[0]!.n).toBe(before[0]!.n + 1n);
      expect(await documents({ workId })).toHaveLength(5);
    });

    it("una obra que no existe es un error claro", async () => {
      await expect(service.ensureSources("0194b7a0-0000-7000-8000-00000000dead")).rejects.toThrow(
        "WORK_NOT_FOUND",
      );
    });
  });

  describe("búsqueda de fragmentos", () => {
    let fifth: string;

    beforeEach(async () => {
      fifth = await createWork({ title: "Symphony No. 5", wikidataId: "Q188709" });
      await service.ensureSources(fifth);
    });

    it("devuelve los más cercanos al tema, con su fuente, y nunca de otra obra", async () => {
      wiki.addEntity({ id: "Q3", composers: ["Q255"], sitelinks: { es: "Otra obra" } });
      wiki.addArticle(
        "es",
        "Otra obra",
        "Q3",
        "Otra obra también tiene forma sonata en el primer movimiento.",
      );
      const other = await createWork({ title: "Otra", wikidataId: "Q3" });
      await service.ensureSources(other);

      const fragments = await service.findFragments(fifth, "forma sonata del primer movimiento", {
        target: "EXTERNAL",
      });

      expect(fragments[0]).toMatchObject({
        text: "El primer movimiento tiene forma sonata.",
        section: "Forma",
        type: "WIKIPEDIA",
        source: {
          title: "Sinfonía n.º 5 (Beethoven)",
          language: "es",
          url: "https://es.wikipedia.org/wiki/Sinfon%C3%ADa_n.%C2%BA_5_(Beethoven)",
          revisionId: "100",
          license: "CC BY-SA 4.0",
        },
      });
      expect(fragments.some((f) => f.text.startsWith("Otra obra"))).toBe(false);
      const otherIds = await api.prisma.sourceFragment.findMany({
        where: { document: { workId: other } },
        select: { id: true },
      });
      expect(fragments.map((f) => f.id)).not.toEqual(
        expect.arrayContaining(otherIds.map((f) => f.id)),
      );
    });

    it("llegan 12 como máximo para el PC y 8 para la IA externa, y no más de 3 del compositor", async () => {
      const many = Array.from(
        { length: 20 },
        (_, i) => `== Parte ${i} ==\nTexto ${i} sobre la obra.`,
      ).join("\n\n");
      wiki.addArticle("en", "Symphony No. 5 (Beethoven)", "Q188709", `Intro.\n\n${many}`, "300");
      const composerMany = Array.from(
        { length: 10 },
        (_, i) => `== Vida ${i} ==\nTexto ${i} sobre la obra.`,
      ).join("\n\n");
      wiki.addArticle("es", "Ludwig van Beethoven", "Q255", `Bio.\n\n${composerMany}`, "300");
      await service.ensureSources(fifth, { refresh: true });

      const local = await service.findFragments(fifth, "texto sobre la obra", { target: "LOCAL" });
      const external = await service.findFragments(fifth, "texto sobre la obra", {
        target: "EXTERNAL",
      });

      expect(local).toHaveLength(12);
      expect(external).toHaveLength(8);
      expect(local.filter((f) => f.owner === "COMPOSER").length).toBeLessThanOrEqual(3);
    });

    it("no compara con embeddings de otro modelo", async () => {
      const otherModel = new SourcesService(
        api.prisma,
        wiki,
        new FakeEmbeddingProvider({ model: "otro" }),
      );
      expect(await otherModel.findFragments(fifth, "forma sonata", { target: "LOCAL" })).toEqual(
        [],
      );
    });
  });
});
