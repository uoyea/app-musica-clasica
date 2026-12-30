import { FakeEmbeddingProvider } from "@music/ai";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  CatalogEmbeddingService,
  workEmbeddingText,
} from "../src/sources/catalog-embedding.service.js";
import { type TestApi, startTestApi } from "./support/test-api.ts";

/** Un falso que se rompe después de calcular unos cuantos: como cortar el comando a mitad. */
class BreakingEmbeddings extends FakeEmbeddingProvider {
  constructor(private readonly breakAfter: number) {
    super();
  }

  override async embedPassages(texts: readonly string[]): Promise<number[][]> {
    if (this.embedded + texts.length > this.breakAfter) throw new Error("Corte");
    return super.embedPassages(texts);
  }
}

describe("embeddings del catálogo", () => {
  let api: TestApi;
  let composerId: string;

  const embeddedCount = async () =>
    Number(
      (
        await api.prisma.$queryRaw<
          { n: bigint }[]
        >`SELECT count(*) AS n FROM works WHERE embedding IS NOT NULL`
      )[0]!.n,
    );

  beforeAll(async () => {
    api = await startTestApi();
  });
  afterAll(() => api?.close());

  beforeEach(async () => {
    await api.prisma
      .$executeRaw`TRUNCATE content_fragments, work_facts, movements, source_fragments, source_documents`;
    await api.prisma.work.deleteMany();
    await api.prisma.composer.deleteMany();
    composerId = (
      await api.prisma.composer.create({
        data: {
          shortCode: "cmp01",
          openOpusId: "oo-cmp",
          name: "Johann Sebastian Bach",
          nameEs: "Bach",
          nameCa: "Bach",
          epoch: "BAROQUE",
        },
      })
    ).id;
    await api.prisma.work.createMany({
      data: Array.from({ length: 10 }, (_, i) => ({
        composerId,
        shortCode: `wrk${String(i).padStart(2, "0")}`,
        openOpusId: `oo-${i}`,
        title: `Suite No. ${i}`,
        titleEs: `Suite n.º ${i}`,
        titleEsSource: "RULES" as const,
        titleCa: `Suite núm. ${i}`,
        titleCaSource: "RULES" as const,
        genre: "CHAMBER" as const,
      })),
    });
  });

  it("calcula el de cada obra con sus títulos, compositor, género y época", async () => {
    const embeddings = new FakeEmbeddingProvider();
    const report = await new CatalogEmbeddingService(api.prisma, embeddings).embedPending({
      batchSize: 4,
    });

    expect(report).toEqual({ embedded: 10 });
    expect(await embeddedCount()).toBe(10);
    const [row] = await api.prisma.$queryRaw<
      { embedding_model: string; embedding_text_hash: string }[]
    >`
      SELECT embedding_model, embedding_text_hash FROM works WHERE short_code = 'wrk00'`;
    expect(row?.embedding_model).toBe("fake-embedding");
    expect(row?.embedding_text_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("el texto de una obra lleva sus títulos, compositor, género y época", () => {
    expect(
      workEmbeddingText({
        title: "Suite No. 1",
        subtitle: "en sol mayor",
        titleEs: "Suite n.º 1",
        titleCa: "Suite núm. 1",
        genre: "CHAMBER",
        composer: { name: "Johann Sebastian Bach", epoch: "BAROQUE" },
      }),
    ).toBe(
      "Suite n.º 1 | Suite núm. 1 | Suite No. 1 | en sol mayor | Johann Sebastian Bach | CHAMBER | BAROQUE",
    );
  });

  it("si se corta a mitad, al volver a lanzarlo sigue por donde iba", async () => {
    await expect(
      new CatalogEmbeddingService(api.prisma, new BreakingEmbeddings(4)).embedPending({
        batchSize: 4,
      }),
    ).rejects.toThrow("Corte");
    expect(await embeddedCount()).toBe(4);

    const again = new FakeEmbeddingProvider();
    await new CatalogEmbeddingService(api.prisma, again).embedPending({ batchSize: 4 });
    expect(again.embedded).toBe(6);
    expect(await embeddedCount()).toBe(10);
  });

  it("solo recalcula la obra cuyo título cambia", async () => {
    await new CatalogEmbeddingService(api.prisma, new FakeEmbeddingProvider()).embedPending({
      batchSize: 4,
    });
    await api.prisma.work.update({
      where: { shortCode: "wrk03" },
      data: { titleEs: "Suite para violonchelo n.º 3" },
    });

    const again = new FakeEmbeddingProvider();
    expect(
      await new CatalogEmbeddingService(api.prisma, again).embedPending({ batchSize: 4 }),
    ).toEqual({ embedded: 1 });
    expect(again.embedded).toBe(1);
  });

  it("con otro modelo, lo recalcula todo", async () => {
    await new CatalogEmbeddingService(api.prisma, new FakeEmbeddingProvider()).embedPending({
      batchSize: 4,
    });
    const other = new FakeEmbeddingProvider({ model: "otro" });
    expect(
      await new CatalogEmbeddingService(api.prisma, other).embedPending({ batchSize: 4 }),
    ).toEqual({ embedded: 10 });
  });

  it("el índice HNSW de works.embedding existe", async () => {
    const indexes = await api.prisma.$queryRaw<{ indexdef: string }[]>`
      SELECT indexdef FROM pg_indexes WHERE tablename = 'works' AND indexdef ILIKE '%hnsw%'`;
    expect(indexes).toHaveLength(1);
    expect(indexes[0]?.indexdef).toContain("vector_cosine_ops");
  });
});
