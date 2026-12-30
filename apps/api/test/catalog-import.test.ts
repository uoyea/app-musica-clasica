import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CatalogImportError, CatalogImportService } from "../src/catalog/catalog-import.service.js";
import type {
  CatalogCopy,
  CopyComposer,
  CopyPortrait,
  CopyWork,
  PortraitDecision,
} from "../src/catalog/catalog.schemas.js";
import type { PrismaService } from "../src/prisma/prisma.service.js";
import { type TestApi, startTestApi } from "./support/test-api.ts";

const portrait = (id: string, changes: Partial<CopyPortrait> = {}): CopyPortrait => ({
  file: `${id}.jpg`,
  commonsFile: `${id}.jpg`,
  author: "Autor",
  license: "CC_BY_SA",
  licenseName: "CC BY-SA 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0",
  sourceUrl: `https://commons.wikimedia.org/wiki/File:${id}.jpg`,
  needsReview: false,
  ...changes,
});

const bach: CopyComposer = {
  openOpusId: "87",
  wikidataId: "Q1339",
  name: "Johann Sebastian Bach",
  nameEs: "Johann Sebastian Bach",
  nameCa: "Johann Sebastian Bach",
  birthYear: 1685,
  deathYear: 1750,
  epoch: "BAROQUE",
  portrait: portrait("Q1339"),
};
const sinEnlace: CopyComposer = {
  ...bach,
  openOpusId: "999",
  wikidataId: null,
  name: "Sin Enlace",
  nameEs: "Sin Enlace",
  nameCa: "Sin Enlace",
  portrait: null,
};
const clara: CopyComposer = {
  openOpusId: null,
  wikidataId: "Q7294",
  name: "Clara Schumann",
  nameEs: "Clara Schumann",
  nameCa: "Clara Schumann",
  birthYear: 1819,
  deathYear: 1896,
  epoch: null,
  portrait: null,
};

function work(id: number, changes: Partial<CopyWork> = {}): CopyWork {
  return {
    openOpusId: String(id),
    wikidataId: null,
    composer: { openOpusId: "87" },
    title: `Work ${id}`,
    subtitle: null,
    titleEs: `Obra ${id}`,
    titleEsSource: "RULES",
    titleCa: `Obra ${id}`,
    titleCaSource: "RULES",
    genre: "ORCHESTRAL",
    isFeatured: false,
    instrumentation: [],
    ...changes,
  };
}

const copyOf = (composers: unknown[], works: unknown[]): CatalogCopy => ({
  version: 1,
  downloadedAt: "2026-12-28T10:00:00.000Z",
  composers,
  works,
});

const sample = () =>
  copyOf(
    [bach, sinEnlace, clara],
    [
      work(1, { wikidataId: "Q161778", titleEsSource: "WIKIDATA", isFeatured: true }),
      work(2),
      work(3, { composer: { openOpusId: "999" } }),
      work(4, {
        openOpusId: null,
        wikidataId: "Q5",
        composer: { wikidataId: "Q7294" },
        genre: null,
      }),
    ],
  );

describe("carga del catálogo", () => {
  let api: TestApi;
  let service: CatalogImportService;
  const load = (copy: CatalogCopy, decisions: PortraitDecision[] = []) =>
    service.importCopy(copy, decisions);

  beforeAll(async () => {
    api = await startTestApi();
    service = new CatalogImportService(api.prisma);
  });
  afterAll(() => api?.close());
  beforeEach(async () => {
    await api.prisma
      .$executeRaw`TRUNCATE notices, content_fragments, work_facts, movements, work_facets, source_fragments, source_documents, search_names, works, composers`;
  });

  it("con la base de datos vacía guarda los compositores y las obras, y da sus cifras", async () => {
    const report = await load(sample());

    expect(report).toMatchObject({
      composers: { added: 3, updated: 0, unchanged: 0 },
      works: { added: 4, updated: 0, unchanged: 0 },
      discarded: [],
    });
    const composers = await api.prisma.composer.findMany({ orderBy: { name: "asc" } });
    expect(composers.map((composer) => composer.name)).toEqual([
      "Clara Schumann",
      "Johann Sebastian Bach",
      "Sin Enlace",
    ]);
    const saved = await api.prisma.work.findUniqueOrThrow({
      where: { openOpusId: "1" },
      include: { composer: true },
    });
    expect(saved).toMatchObject({
      wikidataId: "Q161778",
      title: "Work 1",
      titleEs: "Obra 1",
      titleEsSource: "WIKIDATA",
      genre: "ORCHESTRAL",
      isFeatured: true,
      composer: { openOpusId: "87", epoch: "BAROQUE" },
    });
    const claraWork = await api.prisma.work.findUniqueOrThrow({
      where: { wikidataId: "Q5" },
      include: { composer: true },
    });
    expect(claraWork).toMatchObject({
      openOpusId: null,
      genre: null,
      composer: { wikidataId: "Q7294" },
    });
  });

  it("cada obra y cada compositor recibe un código corto único, que no cambia al repetir", async () => {
    await load(sample());
    const codes = async () =>
      [
        ...(await api.prisma.work.findMany({
          select: { shortCode: true },
          orderBy: { id: "asc" },
        })),
        ...(await api.prisma.composer.findMany({
          select: { shortCode: true },
          orderBy: { id: "asc" },
        })),
      ].map((row) => row.shortCode);
    const first = await codes();
    expect(first.every((code) => /^[a-z0-9]{5}$/.test(code))).toBe(true);
    expect(new Set(first.slice(0, 4)).size).toBe(4);

    await load(sample());
    expect(await codes()).toEqual(first);
  });

  it("guarda los nombres de búsqueda de cada obra y cada compositor", async () => {
    await load(copyOf([bach], [work(1, { title: "Requiem, K.626", titleCa: "Rèquiem" })]));
    const names = await api.prisma.searchName.findMany({
      where: { work: { openOpusId: "1" } },
      select: { locale: true, normalizedName: true, source: true },
    });
    expect(names).toEqual(
      expect.arrayContaining([
        { locale: null, normalizedName: "requiem k 626", source: "ORIGINAL" },
        { locale: "es", normalizedName: "obra 1", source: "RULES" },
        { locale: "ca", normalizedName: "requiem", source: "RULES" },
        { locale: null, normalizedName: "k 626", source: "CATALOG" },
      ]),
    );
    expect(await api.prisma.searchName.count({ where: { composer: { openOpusId: "87" } } })).toBe(
      1,
    );
  });

  it("al cambiar un título se rehacen sus nombres de búsqueda, y al repetir no se tocan", async () => {
    await load(sample());
    const before = await api.prisma.searchName.findMany({ orderBy: { id: "asc" } });
    await load(sample());
    expect(await api.prisma.searchName.findMany({ orderBy: { id: "asc" } })).toEqual(before);

    const copy = sample();
    copy.works[1] = work(2, { titleEs: "Obra dos" });
    await load(copy);
    const names = await api.prisma.searchName.findMany({
      where: { work: { openOpusId: "2" }, locale: "es" },
    });
    expect(names.map((name) => name.normalizedName)).toEqual(["obra dos"]);
  });

  it("un título corregido por un Admin también se busca", async () => {
    await load(sample());
    await api.prisma.work.update({
      where: { openOpusId: "2" },
      data: { titleEs: "Corregido", titleEsSource: "MANUAL" },
    });
    const copy = sample();
    copy.works[1] = work(2, { titleCa: "Obra dos" });
    await load(copy);
    expect(
      await api.prisma.searchName.findFirst({
        where: { work: { openOpusId: "2" }, locale: "es" },
        select: { normalizedName: true, source: true },
      }),
    ).toEqual({ normalizedName: "corregido", source: "MANUAL" });
  });

  it("un compositor sin elemento de Wikidata entra sin retrato y con sus obras sin enlazar", async () => {
    await load(sample());
    const composer = await api.prisma.composer.findUniqueOrThrow({
      where: { openOpusId: "999" },
      include: { works: true },
    });
    expect(composer).toMatchObject({ wikidataId: null, portraitFile: null, name: "Sin Enlace" });
    expect(composer.works.map((saved) => saved.wikidataId)).toEqual([null]);
  });

  it("repetida con la misma copia, no añade ni cambia nada", async () => {
    await load(sample());
    const before = await api.prisma.work.findMany({ orderBy: { id: "asc" } });

    const report = await load(sample());

    expect(report).toMatchObject({
      composers: { added: 0, updated: 0, unchanged: 3 },
      works: { added: 0, updated: 0, unchanged: 4 },
    });
    expect(await api.prisma.work.findMany({ orderBy: { id: "asc" } })).toEqual(before);
  });

  it("con un título cambiado actualiza la obra y conserva su id", async () => {
    await load(sample());
    const { id } = await api.prisma.work.findUniqueOrThrow({ where: { openOpusId: "2" } });
    const copy = sample();
    copy.works[1] = work(2, { titleEs: "Obra dos" });

    const report = await load(copy);

    expect(report.works).toEqual({ added: 0, updated: 1, unchanged: 3 });
    expect(await api.prisma.work.findUniqueOrThrow({ where: { openOpusId: "2" } })).toMatchObject({
      id,
      titleEs: "Obra dos",
    });
  });

  it("respeta un título corregido por un Admin", async () => {
    await load(sample());
    await api.prisma.work.update({
      where: { openOpusId: "2" },
      data: { titleEs: "Corregido", titleEsSource: "MANUAL" },
    });
    const copy = sample();
    copy.works[1] = work(2, { titleEs: "Obra dos", titleCa: "Obra dos" });

    await load(copy);

    expect(await api.prisma.work.findUniqueOrThrow({ where: { openOpusId: "2" } })).toMatchObject({
      titleEs: "Corregido",
      titleEsSource: "MANUAL",
      titleCa: "Obra dos",
      titleCaSource: "RULES",
    });
  });

  it("una obra que ya no está en la copia sigue en la base de datos y se menciona", async () => {
    await load(sample());
    const copy = sample();
    copy.works.splice(1, 1);

    const report = await load(copy);

    expect(report.notInCopy).toEqual({ composers: [], works: ["Work 2 (openopus:2)"] });
    expect(await api.prisma.work.count()).toBe(4);
  });

  it("una obra sin título entre 1.000 válidas se descarta con su motivo y entran las demás", async () => {
    const works = Array.from({ length: 1000 }, (_, index) => work(index + 1));
    const broken = { ...work(5000), title: "" };

    const report = await load(copyOf([bach], [...works, broken]));

    expect(report.works.added).toBe(1000);
    expect(report.discarded).toEqual([
      { item: "Obra 1001", reason: expect.stringContaining("title") },
    ]);
    expect(await api.prisma.work.count()).toBe(1000);
  });

  it("con un 2 % de obras no válidas no guarda nada y termina con error", async () => {
    const works = Array.from({ length: 98 }, (_, index) => work(index + 1));
    const broken = [
      { ...work(500), title: "" },
      { ...work(501), genre: "JAZZ" },
    ];

    await expect(load(copyOf([bach], [...works, ...broken]))).rejects.toBeInstanceOf(
      CatalogImportError,
    );
    expect(await api.prisma.composer.count()).toBe(0);
    expect(await api.prisma.work.count()).toBe(0);
  });

  it("descarta las obras repetidas y las de un compositor que no está en la copia", async () => {
    const report = await load(
      copyOf(
        [bach],
        [
          ...Array.from({ length: 200 }, (_, index) => work(index + 1)),
          work(1),
          work(900, { composer: { openOpusId: "12345" } }),
        ],
      ),
    );
    expect(report.discarded.map((entry) => entry.reason)).toEqual([
      "Está repetida",
      "Su compositor no está en la copia",
    ]);
  });

  it("si la base de datos falla a mitad, no queda nada a medias", async () => {
    await load(sample());
    const copy = sample();
    copy.works[1] = work(2, { titleEs: "Obra dos" });
    copy.works.push(work(10));
    const failing = {
      $transaction: (run: (tx: unknown) => Promise<unknown>, options: object) =>
        api.prisma.$transaction(
          (tx) =>
            run(
              new Proxy(tx, {
                get: (target, property, receiver) =>
                  property === "work"
                    ? {
                        ...target.work,
                        findMany: target.work.findMany.bind(target.work),
                        update: target.work.update.bind(target.work),
                        createMany: () => Promise.reject(new Error("La base de datos se ha caído")),
                      }
                    : Reflect.get(target, property, receiver),
              }),
            ),
          options,
        ),
    } as unknown as PrismaService;

    await expect(new CatalogImportService(failing).importCopy(copy, [])).rejects.toThrow(
      "se ha caído",
    );
    expect(await api.prisma.work.findUniqueOrThrow({ where: { openOpusId: "2" } })).toMatchObject({
      titleEs: "Obra 2",
    });
    expect(await api.prisma.work.count()).toBe(4);
  });

  it("funciona sin internet", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Sin internet"));
    try {
      await expect(load(sample())).resolves.toMatchObject({ works: { added: 4 } });
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      fetch.mockRestore();
    }
  });

  it("un enlace con Wikidata que pasa de una obra a otra se mueve sin chocar", async () => {
    await load(copyOf([bach], [work(1, { wikidataId: "Q9" }), work(2)]));
    await load(copyOf([bach], [work(1), work(2, { wikidataId: "Q9" })]));
    const works = await api.prisma.work.findMany({ orderBy: { openOpusId: "asc" } });
    expect(works.map((saved) => saved.wikidataId)).toEqual([null, "Q9"]);
  });

  it("un enlace con Wikidata también pasa a una obra nueva", async () => {
    await load(copyOf([bach], [work(1, { wikidataId: "Q9" })]));
    const report = await load(copyOf([bach], [work(1), work(2, { wikidataId: "Q9" })]));
    expect(report.works).toEqual({ added: 1, updated: 1, unchanged: 0 });
    const works = await api.prisma.work.findMany({ orderBy: { openOpusId: "asc" } });
    expect(works.map((saved) => saved.wikidataId)).toEqual([null, "Q9"]);
  });

  it("si los dos ids de una obra llevan a filas distintas, no guarda nada", async () => {
    await load(
      copyOf(
        [bach, clara],
        [
          work(1),
          work(2, { openOpusId: null, wikidataId: "Q9", composer: { wikidataId: "Q7294" } }),
        ],
      ),
    );
    const before = await api.prisma.work.findMany({ orderBy: { id: "asc" } });

    await expect(load(copyOf([bach, clara], [work(1, { wikidataId: "Q9" })]))).rejects.toThrow(
      "dos filas distintas",
    );
    expect(await api.prisma.work.findMany({ orderBy: { id: "asc" } })).toEqual(before);
  });

  describe("facetas (specs/facetas.md)", () => {
    const facetsOf = async (openOpusId: string) =>
      (
        await api.prisma.workFacet.findMany({
          where: { work: { openOpusId } },
          select: { kind: true, value: true, source: true },
          orderBy: [{ kind: "asc" }, { value: "asc" }],
        })
      ).map((f) => `${f.kind}:${f.value}:${f.source}`);

    it("cada obra recibe la forma y la plantilla de su título, y la que implica su forma", async () => {
      await load(
        copyOf(
          [bach],
          [
            work(1, { title: "Sonata for violin and piano in A major" }),
            work(2, { title: "Symphony no. 5 in C minor" }),
            work(3, { title: "Brandenburg Concerto no. 1" }),
          ],
        ),
      );
      expect(await facetsOf("1")).toEqual([
        "SCORING:PIANO:RULES",
        "SCORING:VIOLIN:RULES",
        "FORM:SONATA:RULES",
      ]);
      expect(await facetsOf("2")).toEqual(["SCORING:ORCHESTRA:RULES", "FORM:SYMPHONY:RULES"]);
      expect(await facetsOf("3")).toEqual([]);
    });

    it("suma la plantilla del título y la de Wikidata, una vez cada valor y con su fuente", async () => {
      await load(
        copyOf(
          [bach],
          [
            work(1, {
              wikidataId: "Q1",
              title: "Concerto for violin in A minor",
              // violín, orquesta de cuerda, continuo y una mandolina que no está en la lista.
              instrumentation: ["Q8355", "Q1090674", "Q114237252", "Q302497"],
            }),
          ],
        ),
      );
      expect(await facetsOf("1")).toEqual([
        "SCORING:CONTINUO:WIKIDATA",
        "SCORING:STRING_ORCHESTRA:WIKIDATA",
        "SCORING:VIOLIN:RULES",
        "FORM:CONCERTO:RULES",
      ]);
    });

    it("repetida con la misma copia, no toca las facetas", async () => {
      const copy = copyOf([bach], [work(1, { title: "Sonata for violin and piano in A major" })]);
      await load(copy);
      const before = await api.prisma.workFacet.findMany({ orderBy: { id: "asc" } });
      await load(copy);
      expect(await api.prisma.workFacet.findMany({ orderBy: { id: "asc" } })).toEqual(before);
    });

    it("con un título cambiado, rehace sus facetas", async () => {
      await load(copyOf([bach], [work(1, { title: "Sonata for violin and piano in A major" })]));
      await load(copyOf([bach], [work(1, { title: "Sonata for cello and piano in A major" })]));
      expect(await facetsOf("1")).toEqual([
        "SCORING:CELLO:RULES",
        "SCORING:PIANO:RULES",
        "FORM:SONATA:RULES",
      ]);
    });

    it("respeta la plantilla y la forma corregidas por un Admin, y las de la ficha", async () => {
      const copy = copyOf([bach], [work(1, { title: "Sonata for violin and piano in A major" })]);
      await load(copy);
      const { id } = await api.prisma.work.findUniqueOrThrow({ where: { openOpusId: "1" } });
      await api.prisma.workFacet.deleteMany({ where: { workId: id } });
      await api.prisma.workFacet.createMany({
        data: [
          { workId: id, kind: "SCORING", value: "FLUTE", source: "MANUAL" },
          { workId: id, kind: "FORM", value: "SONATINA", source: "MANUAL" },
        ],
      });
      await load(copy);
      expect(await facetsOf("1")).toEqual(["SCORING:FLUTE:MANUAL", "FORM:SONATINA:MANUAL"]);

      await api.prisma.workFacet.deleteMany({ where: { workId: id } });
      await api.prisma.workFacet.create({
        data: { workId: id, kind: "SCORING", value: "HARP", source: "SHEET" },
      });
      await load(copy);
      expect(await facetsOf("1")).toContain("SCORING:HARP:SHEET");
    });
  });

  describe("retratos", () => {
    it("guarda el retrato con su autor, su licencia y sus enlaces", async () => {
      await load(sample());
      expect(
        await api.prisma.composer.findUniqueOrThrow({ where: { openOpusId: "87" } }),
      ).toMatchObject({
        portraitFile: "Q1339.jpg",
        portraitAuthor: "Autor",
        portraitLicense: "CC_BY_SA",
        portraitLicenseUrl: "https://creativecommons.org/licenses/by-sa/4.0",
        portraitSourceUrl: "https://commons.wikimedia.org/wiki/File:Q1339.jpg",
      });
    });

    it("uno de dominio público pendiente de revisar no se usa y se menciona; aprobado, sí", async () => {
      const ravel: CopyComposer = {
        ...bach,
        openOpusId: "200",
        wikidataId: "Q1178",
        name: "Maurice Ravel",
        deathYear: 1937,
        portrait: portrait("Q1178", { license: "PUBLIC_DOMAIN", needsReview: true }),
      };
      const copy = copyOf([ravel], []);

      const pending = await load(copy);
      expect(pending.pendingPortraits).toEqual(["Maurice Ravel (openopus:200, wikidata:Q1178)"]);
      expect(
        (await api.prisma.composer.findUniqueOrThrow({ where: { openOpusId: "200" } }))
          .portraitFile,
      ).toBeNull();

      const approved = await load(copy, [
        { wikidataId: "Q1178", action: "APPROVE", file: "Q1178.jpg" },
      ]);
      expect(approved.pendingPortraits).toEqual([]);
      expect(approved.composers.updated).toBe(1);
      expect(
        (await api.prisma.composer.findUniqueOrThrow({ where: { openOpusId: "200" } }))
          .portraitFile,
      ).toBe("Q1178.jpg");
    });

    it("uno quitado en la lista desaparece del compositor", async () => {
      await load(sample());
      await load(sample(), [{ wikidataId: "Q1339", action: "REMOVE" }]);
      expect(
        await api.prisma.composer.findUniqueOrThrow({ where: { openOpusId: "87" } }),
      ).toMatchObject({
        portraitFile: null,
        portraitAuthor: null,
        portraitLicense: null,
      });
    });
  });
});
