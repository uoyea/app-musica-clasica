import {
  FacetListSchema,
  ComposerDetailSchema,
  ComposerWorksSchema,
  SearchResultSchema,
  WorkDetailSchema,
} from "@music/schemas";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CatalogImportService } from "../src/catalog/catalog-import.service.js";
import type { CatalogCopy, CopyComposer, CopyWork } from "../src/catalog/catalog.schemas.js";
import { LogWriterService } from "../src/logs/log-writer.service.js";
import { SearchService } from "../src/search/search.service.js";
import { newIp } from "./support/client.ts";
import { type TestApi, startTestApi } from "./support/test-api.ts";

const composer = (
  openOpusId: string,
  name: string,
  changes: Partial<CopyComposer> = {},
): CopyComposer => ({
  openOpusId,
  wikidataId: `Q${openOpusId}`,
  name,
  nameEs: name,
  nameCa: name,
  birthYear: 1800,
  deathYear: 1850,
  epoch: "ROMANTIC",
  portrait: null,
  ...changes,
});

let next = 0;
const work = (
  composerId: string,
  title: string,
  es: string,
  ca: string,
  changes: Partial<CopyWork> = {},
): CopyWork => ({
  openOpusId: String(++next),
  wikidataId: null,
  composer: { openOpusId: composerId },
  title,
  subtitle: null,
  titleEs: es,
  titleEsSource: "RULES",
  titleCa: ca,
  titleCaSource: "RULES",
  genre: "ORCHESTRAL",
  isFeatured: false,
  instrumentation: [],
  ...changes,
});

const copy: CatalogCopy = {
  version: 1,
  downloadedAt: "2026-12-28T10:00:00.000Z",
  composers: [
    composer("1", "Gustav Mahler"),
    composer("2", "Ludwig van Beethoven"),
    composer("3", "Wolfgang Amadeus Mozart"),
    composer("4", "Giuseppe Verdi"),
    composer("5", "Johann Sebastian Bach", {
      portrait: {
        // Un retrato real de la copia del repositorio.
        file: "Q1339.png",
        commonsFile: "Johann Sebastian Bach.png",
        author: "Elias Gottlob Haussmann",
        license: "PUBLIC_DOMAIN",
        licenseName: "Public domain",
        licenseUrl: null,
        sourceUrl: "https://commons.wikimedia.org/wiki/File:Johann_Sebastian_Bach.png",
        needsReview: false,
      },
    }),
    composer("7", "Compositor Clásico", { epoch: "CLASSICAL" }),
    composer("6", "Maurice Ravel", {
      portrait: {
        file: "Q1178.jpg",
        commonsFile: "Maurice Ravel 1925.jpg",
        author: null,
        license: "PUBLIC_DOMAIN",
        licenseName: "Public domain",
        licenseUrl: null,
        sourceUrl: "https://commons.wikimedia.org/wiki/File:Maurice_Ravel_1925.jpg",
        needsReview: true,
      },
    }),
  ],
  works: [
    work(
      "1",
      "Symphony no. 1 in D major",
      "Sinfonía n.º 1 en re mayor",
      "Simfonia núm. 1 en re major",
      {
        isFeatured: true,
      },
    ),
    work(
      "1",
      "Symphony no. 5 in C sharp minor",
      "Sinfonía n.º 5 en do sostenido menor",
      "Simfonia núm. 5 en do sostingut menor",
      {
        isFeatured: true,
      },
    ),
    work("1", "Das Lied von der Erde", "La canción de la tierra", "La cançó de la terra", {
      genre: "VOCAL",
    }),
    work(
      "2",
      "Symphony no. 5 in C minor, op. 67",
      "Sinfonía n.º 5 en do menor, op. 67",
      "Simfonia núm. 5 en do menor, op. 67",
      {
        isFeatured: true,
      },
    ),
    work(
      "2",
      "Piano Sonata no. 5 in C minor, op. 10 no. 1",
      "Sonata para piano n.º 5 en do menor, op. 10 n.º 1",
      "Sonata per a piano núm. 5 en do menor, op. 10 núm. 1",
    ),
    work(
      "3",
      "Requiem in D minor, K.626",
      "Réquiem en re menor, K.626",
      "Rèquiem en re menor, K.626",
      {
        genre: "VOCAL",
        isFeatured: true,
      },
    ),
    work(
      "3",
      "Piano Concerto no. 26 in D major, K.537",
      "Concierto para piano n.º 26 en re mayor, K.537",
      "Concert per a piano núm. 26 en re major, K.537",
    ),
    work("4", "Requiem", "Réquiem", "Rèquiem", { genre: "VOCAL", isFeatured: true }),
    work(
      "5",
      "Cello Suite no. 1 in G major, BWV.1007",
      "Suite para violonchelo n.º 1 en sol mayor, BWV.1007",
      "Suite per a violoncel núm. 1 en sol major, BWV.1007",
      {
        genre: "CHAMBER",
      },
    ),
    ...Array.from({ length: 25 }, (_, index) =>
      work("5", `Chorale ${index + 1}`, `Coral ${index + 1}`, `Coral ${index + 1}`, {
        genre: "KEYBOARD",
      }),
    ),
    work("5", "Wikidata only", "Solo de Wikidata", "Només de Wikidata", { genre: null }),
    // Para las facetas (specs/facetas.md).
    work(
      "7",
      "Concertino for piano and wind band",
      "Concertino para piano y banda",
      "Concertino per a piano i banda",
    ),
    work("7", "Partita for wind band", "Partita para banda", "Partita per a banda"),
    work(
      "7",
      "Sonata for piano in F major",
      "Sonata para piano en fa mayor",
      "Sonata per a piano en fa major",
      {
        genre: "KEYBOARD",
      },
    ),
  ],
};

let api: TestApi;
const http = () => request(api.app.getHttpServer());

beforeAll(async () => {
  api = await startTestApi();
  await new CatalogImportService(api.prisma).importCopy(copy, []);
});
afterAll(() => api?.close());

describe("búsqueda en el catálogo", () => {
  /** Cada búsqueda desde una IP distinta, para no tropezar con el límite. */
  const search = (query: Record<string, string>) =>
    http()
      .get("/api/search")
      .query({ locale: "es", ...query })
      .set("X-Forwarded-For", newIp());
  const titles = async (q: string, locale = "es") => {
    const { body } = await search({ q, locale }).expect(200);
    return SearchResultSchema.parse(body).works.items.map((item) => item.title);
  };

  it("«la quinta de Mahler» da primero su Sinfonía n.º 5", async () => {
    expect((await titles("la quinta de Mahler"))[0]).toBe("Sinfonía n.º 5 en do sostenido menor");
  });

  it("«Requiem» da todas las obras con ese título", async () => {
    expect(await titles("Requiem")).toEqual(
      expect.arrayContaining(["Réquiem", "Réquiem en re menor, K.626"]),
    );
  });

  it("«bethoven quinta», con la errata, da la Quinta de Beethoven", async () => {
    expect(await titles("bethoven quinta")).toContain("Sinfonía n.º 5 en do menor, op. 67");
  });

  it("«K 626» da primero el Réquiem de Mozart", async () => {
    expect((await titles("K 626"))[0]).toBe("Réquiem en re menor, K.626");
    expect((await titles("bwv1007"))[0]).toBe(
      "Suite para violonchelo n.º 1 en sol mayor, BWV.1007",
    );
  });

  it("«cinquena de Mahler» con la app en castellano da la misma obra, en castellano", async () => {
    expect((await titles("cinquena de Mahler", "es"))[0]).toBe(
      "Sinfonía n.º 5 en do sostenido menor",
    );
    expect((await titles("cinquena de Mahler", "ca"))[0]).toBe(
      "Simfonia núm. 5 en do sostingut menor",
    );
  });

  it("a igualdad, primero las destacadas", async () => {
    const found = await titles("5 do menor beethoven");
    expect(found[0]).toBe("Sinfonía n.º 5 en do menor, op. 67");
  });

  it("cada obra lleva su compositor, su dirección y «Ficha nueva»; los compositores van aparte", async () => {
    const { body } = await search({ q: "Mahler" }).expect(200);
    const result = SearchResultSchema.parse(body);
    expect(result.composers.items).toEqual([
      expect.objectContaining({ name: "Gustav Mahler", slug: "gustav-mahler", portraitFile: null }),
    ]);
    expect(result.works.items[0]).toMatchObject({
      slug: expect.stringMatching(/^mahler-/),
      composer: { name: "Gustav Mahler", slug: "gustav-mahler" },
      hasSheet: false,
    });
    expect(result.works.items.every((item) => item.composer.name === "Gustav Mahler")).toBe(true);
  });

  it("saca 20 y deja pedir más de una lista", async () => {
    const first = SearchResultSchema.parse((await search({ q: "coral" }).expect(200)).body);
    expect(first.works.items).toHaveLength(20);
    expect(first.works.hasMore).toBe(true);
    const more = SearchResultSchema.parse(
      (await search({ q: "coral", type: "works", offset: "20" }).expect(200)).body,
    );
    expect(more.works.items).toHaveLength(5);
    expect(more.works.hasMore).toBe(false);
    expect(more.composers.items).toEqual([]);
    const all = [...first.works.items, ...more.works.items].map((item) => item.code);
    expect(new Set(all).size).toBe(25);
  });

  describe("facetas (specs/facetas.md)", () => {
    const parsed = async (query: Record<string, string | string[]>) => {
      const { body } = await search(query as Record<string, string>).expect(200);
      return SearchResultSchema.parse(body);
    };

    it("«obra para piano y banda del clasicismo»: reconoce las tres y solo salen las que las tienen", async () => {
      const result = await parsed({ q: "obra para piano y banda del clasicismo" });
      expect(result.recognized).toEqual([
        { kind: "scoring", value: "PIANO" },
        { kind: "scoring", value: "WIND_BAND" },
        { kind: "epoch", value: "CLASSICAL" },
      ]);
      expect(result.works.items.map((item) => item.title)).toEqual([
        "Concertino para piano y banda",
      ]);
      expect(result.blockedBy).toBeNull();
    });

    it("«quartets de corda romàntics» se reconoce igual que en castellano", async () => {
      const result = await parsed({ q: "quartets de corda romàntics", locale: "ca" });
      expect(result.recognized).toEqual([
        { kind: "scoring", value: "STRING_QUARTET" },
        { kind: "epoch", value: "ROMANTIC" },
      ]);
    });

    it("con filtros y sin texto, salen las obras que los cumplen y ningún compositor", async () => {
      const result = await parsed({ scoring: "WIND_BAND", epoch: "CLASSICAL" });
      expect(result.works.items.map((item) => item.title).sort()).toEqual([
        "Concertino para piano y banda",
        "Partita para banda",
      ]);
      expect(result.composers.items).toEqual([]);
      expect(result.recognized).toEqual([]);
    });

    it("«sonatas de Beethoven»: la forma y el compositor", async () => {
      const result = await parsed({ q: "sonatas de Beethoven" });
      expect(result.recognized).toEqual([{ kind: "form", value: "SONATA" }]);
      expect(result.works.items.map((item) => item.title)).toEqual([
        "Sonata para piano n.º 5 en do menor, op. 10 n.º 1",
      ]);
    });

    it("sin resultados, dice qué filtro lo impide, y quitado cuenta otra vez como texto", async () => {
      const blocked = await parsed({ q: "lied mahler" });
      expect(blocked.recognized).toEqual([{ kind: "form", value: "SONG" }]);
      expect(blocked.works.items).toEqual([]);
      expect(blocked.blockedBy).toEqual({ kind: "form", value: "SONG" });

      const asText = await parsed({ q: "lied mahler", asText: "form:SONG" });
      expect(asText.recognized).toEqual([]);
      expect(asText.works.items.map((item) => item.title)).toEqual(["La canción de la tierra"]);
    });

    it("un código de faceta inventado, o sin texto ni filtros, da VALIDATION_ERROR", async () => {
      const queries: Array<Record<string, string>> = [
        { scoring: "KAZOO" },
        { q: "bach", asText: "mood:CALM" },
        {},
      ];
      for (const query of queries) {
        const { body } = await search(query).expect(400);
        expect(body.code).toBe("VALIDATION_ERROR");
      }
    });

    it("la lista de facetas da cuántas obras tienen cada valor, sin los que no tiene ninguna", async () => {
      const { body } = await http().get("/api/facets").set("X-Forwarded-For", newIp()).expect(200);
      const list = FacetListSchema.parse(body);
      expect(list.scoring).toEqual(
        expect.arrayContaining([
          { value: "WIND_BAND", count: 2 },
          { value: "PIANO", count: 4 },
        ]),
      );
      expect(list.form).toEqual(expect.arrayContaining([{ value: "REQUIEM", count: 2 }]));
      expect(list.epoch).toEqual(expect.arrayContaining([{ value: "CLASSICAL", count: 3 }]));
      expect(list.scoring.every((entry) => entry.count > 0)).toBe(true);
    });
  });

  it("sin resultados devuelve las listas vacías", async () => {
    const { body } = await search({ q: "zzzzqqq" }).expect(200);
    expect(body).toEqual({
      works: { items: [], hasMore: false },
      composers: { items: [], hasMore: false },
      recognized: [],
      blockedBy: null,
    });
  });

  it("un visitante busca sin cuenta y no se llama a ningún servicio de fuera", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    try {
      await search({ q: "Requiem" }).expect(200);
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      fetch.mockRestore();
    }
  });

  it.each([
    [{ q: "a" }],
    [{ q: "x".repeat(201) }],
    [{ q: "bach", locale: "fr" }],
    [{ q: "bach", offset: "5000" }],
    [{ q: "bach", extra: "1" }],
  ])("rechaza %j", async (query) => {
    await search(query).expect(400, { code: "VALIDATION_ERROR" });
  });

  it("admite 60 búsquedas por minuto desde la misma IP", async () => {
    const ip = newIp();
    for (let i = 0; i < 60; i++) {
      await http()
        .get("/api/search")
        .query({ q: "bach", locale: "es" })
        .set("X-Forwarded-For", ip)
        .expect(200);
    }
    await http()
      .get("/api/search")
      .query({ q: "bach", locale: "es" })
      .set("X-Forwarded-For", ip)
      .expect(429, { code: "RATE_LIMITED" });
  });

  it("el texto buscado no aparece en los logs, ni siquiera si la búsqueda falla", async () => {
    const service = api.app.get(SearchService);
    const failing = vi.spyOn(service, "search").mockRejectedValueOnce(new Error("Fallo de prueba"));
    try {
      await search({ q: "texto-secreto-buscado" }).expect(500);
    } finally {
      failing.mockRestore();
    }
    await api.app.get(LogWriterService).flush();
    const logs = await api.prisma.appLog.findMany({ where: { path: "/api/search" } });
    expect(logs).toHaveLength(1);
    expect(JSON.stringify(await api.prisma.appLog.findMany())).not.toContain("texto-secreto");
  });
});

describe("páginas básicas de obra y compositor", () => {
  const codeOf = async (openOpusId: string) =>
    (await api.prisma.work.findUniqueOrThrow({ where: { openOpusId } })).shortCode;
  const composerCode = async (openOpusId: string) =>
    (await api.prisma.composer.findUniqueOrThrow({ where: { openOpusId } })).shortCode;

  it("una obra da sus datos del catálogo y la parte legible de su dirección en cada idioma", async () => {
    const requiem = await api.prisma.work.findFirstOrThrow({
      where: { title: "Requiem in D minor, K.626" },
    });
    const { body } = await http()
      .get(`/api/works/${requiem.shortCode}`)
      .query({ locale: "ca" })
      .expect(200);
    expect(WorkDetailSchema.parse(body)).toEqual({
      code: requiem.shortCode,
      slugs: { es: "mozart-requiem-en-re-menor-k-626", ca: "mozart-requiem-en-re-menor-k-626" },
      title: "Rèquiem en re menor, K.626",
      originalTitle: "Requiem in D minor, K.626",
      subtitle: null,
      composer: {
        code: await composerCode("3"),
        slug: "wolfgang-amadeus-mozart",
        name: "Wolfgang Amadeus Mozart",
      },
      genre: "VOCAL",
      isFeatured: true,
      hasSheet: false,
      sheetStatus: "NONE",
      facts: [],
      movements: [],
      sources: [],
      sheet: null,
    });
  });

  it("un código que no existe da WORK_NOT_FOUND o COMPOSER_NOT_FOUND, y uno mal formado, VALIDATION_ERROR", async () => {
    await http()
      .get("/api/works/zzzzz")
      .query({ locale: "es" })
      .expect(404, { code: "WORK_NOT_FOUND" });
    await http()
      .get("/api/composers/zzzzz")
      .query({ locale: "es" })
      .expect(404, { code: "COMPOSER_NOT_FOUND" });
    await http()
      .get("/api/works/ABC")
      .query({ locale: "es" })
      .expect(400, { code: "VALIDATION_ERROR" });
    await http()
      .get(`/api/works/${await codeOf("1")}`)
      .expect(400, { code: "VALIDATION_ERROR" });
  });

  it("un compositor da sus datos, su retrato con el crédito y cuántas obras tiene de cada género", async () => {
    const code = await composerCode("5");
    const { body } = await http().get(`/api/composers/${code}`).query({ locale: "es" }).expect(200);
    expect(ComposerDetailSchema.parse(body)).toEqual({
      code,
      slugs: { es: "johann-sebastian-bach", ca: "johann-sebastian-bach" },
      name: "Johann Sebastian Bach",
      birthYear: 1800,
      deathYear: 1850,
      epoch: "ROMANTIC",
      portrait: {
        file: "Q1339.png",
        author: "Elias Gottlob Haussmann",
        license: "PUBLIC_DOMAIN",
        licenseUrl: null,
        sourceUrl: "https://commons.wikimedia.org/wiki/File:Johann_Sebastian_Bach.png",
      },
      groups: [
        { group: "CHAMBER", count: 1 },
        { group: "KEYBOARD", count: 25 },
        { group: "OTHER", count: 1 },
      ],
    });
  });

  it("un compositor con el retrato pendiente de aprobar sale sin él", async () => {
    const { body } = await http()
      .get(`/api/composers/${await composerCode("6")}`)
      .query({ locale: "es" })
      .expect(200);
    expect(body.portrait).toBeNull();
  });

  it("sus obras van por género, primero las destacadas, de 20 en 20", async () => {
    const code = await composerCode("5");
    const page = (query: Record<string, string>) =>
      http()
        .get(`/api/composers/${code}/works`)
        .query({ locale: "es", ...query })
        .expect(200);
    const first = ComposerWorksSchema.parse((await page({ group: "KEYBOARD" })).body);
    expect(first.items).toHaveLength(20);
    expect(first.hasMore).toBe(true);
    const second = ComposerWorksSchema.parse(
      (await page({ group: "KEYBOARD", offset: "20" })).body,
    );
    expect(second).toMatchObject({ hasMore: false });
    expect(second.items).toHaveLength(5);
    const other = ComposerWorksSchema.parse((await page({ group: "OTHER" })).body);
    expect(other.items.map((item) => item.title)).toEqual(["Solo de Wikidata"]);

    const mahler = ComposerWorksSchema.parse(
      (
        await http()
          .get(`/api/composers/${await composerCode("1")}/works`)
          .query({ locale: "es", group: "ORCHESTRAL" })
          .expect(200)
      ).body,
    );
    expect(mahler.items.map((item) => item.title)).toEqual([
      "Sinfonía n.º 1 en re mayor",
      "Sinfonía n.º 5 en do sostenido menor",
    ]);
  });

  describe("retratos", () => {
    it("sirve el de un compositor desde la copia, con su tipo y una caché larga", async () => {
      const response = await http().get("/api/portraits/Q1339.png").expect(200);
      expect(response.headers["content-type"]).toBe("image/png");
      expect(response.headers["cache-control"]).toBe("public, max-age=604800");
      expect(response.headers["x-content-type-options"]).toBe("nosniff");
      expect((response.body as Buffer).subarray(0, 4)).toEqual(
        Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      );
    });

    it.each(["..%2F.env", "Q1339.gif", "Q1178.jpg", "Q999999.png"])(
      "%s da PORTRAIT_NOT_FOUND",
      async (file) => {
        await http().get(`/api/portraits/${file}`).expect(404, { code: "PORTRAIT_NOT_FOUND" });
      },
    );
  });
});
