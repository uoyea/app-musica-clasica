import { describe, expect, it } from "vitest";
import {
  CATALOG_LIMITS,
  CatalogCopySchema,
  CatalogNetworkEnvSchema,
  ComposerMatchListSchema,
  ComposerMatchSchema,
  CopyComposerSchema,
  CopyWorkSchema,
  ExtraComposerListSchema,
  OpenOpusComposerSchema,
  OpenOpusWorkSchema,
  PortraitDecisionListSchema,
} from "./catalog.schemas.js";

const match = {
  openOpusId: "87",
  name: "Johann Sebastian Bach",
  birthYear: 1685,
  deathYear: 1750,
  status: "MATCHED",
  wikidataId: "Q1339",
  candidates: ["Q1339"],
} as const;

const portrait = {
  file: "Q1339.png",
  commonsFile: "Johann Sebastian Bach.png",
  author: "Elias Gottlob Haussmann",
  license: "PUBLIC_DOMAIN",
  licenseName: "Public domain",
  licenseUrl: null,
  sourceUrl: "https://commons.wikimedia.org/wiki/File:Johann_Sebastian_Bach.png",
  needsReview: false,
} as const;

const composer = {
  openOpusId: "87",
  wikidataId: "Q1339",
  name: "Johann Sebastian Bach",
  nameEs: "Johann Sebastian Bach",
  nameCa: "Johann Sebastian Bach",
  birthYear: 1685,
  deathYear: 1750,
  epoch: "BAROQUE",
  portrait,
} as const;

const work = {
  openOpusId: "9411",
  wikidataId: "Q161778",
  composer: { openOpusId: "87" },
  title: "Brandenburg Concerto no. 1 in F major, BWV.1046",
  subtitle: null,
  titleEs: "Concierto de Brandeburgo n.º 1",
  titleEsSource: "WIKIDATA",
  titleCa: "Concert de Brandenburg núm. 1",
  titleCaSource: "WIKIDATA",
  genre: "ORCHESTRAL",
  isFeatured: true,
} as const;

describe("esquemas de la precarga del catálogo", () => {
  describe("Open Opus", () => {
    it("de las fechas de un compositor guarda solo el año", () => {
      const parsed = OpenOpusComposerSchema.parse({
        id: "87",
        name: "Bach",
        complete_name: "Johann Sebastian Bach",
        birth: "1685-01-01",
        death: "1750-01-01",
        epoch: "Baroque",
        portrait: "https://assets.openopus.org/portraits/x.jpg",
      });
      expect(parsed).toEqual({
        id: "87",
        complete_name: "Johann Sebastian Bach",
        birth: 1685,
        death: 1750,
        epoch: "Baroque",
      });
    });

    it("un compositor vivo no tiene año de muerte", () => {
      const parsed = OpenOpusComposerSchema.parse({
        id: "149",
        complete_name: "John Adams",
        birth: "1947-01-01",
        death: null,
        epoch: "21st Century",
      });
      expect(parsed.death).toBeNull();
    });

    it("convierte las marcas de popular y recomendada en booleanos", () => {
      const parsed = OpenOpusWorkSchema.parse({
        id: "9411",
        title: "Brandenburg Concerto no. 1",
        subtitle: "",
        searchterms: "",
        genre: "Orchestral",
        popular: "0",
        recommended: "1",
      });
      expect(parsed).toMatchObject({ popular: false, recommended: true, subtitle: "" });
    });

    it.each([
      ["sin título", { title: "  " }],
      ["con un título demasiado largo", { title: "x".repeat(CATALOG_LIMITS.title + 1) }],
      ["con un id que no es un número", { id: "abc" }],
      ["con una marca desconocida", { popular: "si" }],
    ])("rechaza una obra %s", (_case, change) => {
      const base = {
        id: "1",
        title: "Obra",
        subtitle: "",
        genre: "Chamber",
        popular: "0",
        recommended: "0",
      };
      expect(OpenOpusWorkSchema.safeParse({ ...base, ...change }).success).toBe(false);
    });
  });

  describe("lista revisada de compositores", () => {
    it("acepta un compositor enlazado y uno pendiente sin enlazar", () => {
      const pending = {
        ...match,
        openOpusId: "1",
        status: "PENDING",
        wikidataId: null,
        candidates: ["Q1", "Q2"],
      };
      expect(ComposerMatchListSchema.safeParse([match, pending]).success).toBe(true);
    });

    it("un compositor revisado puede quedar sin enlazar a propósito", () => {
      const reviewed = { ...match, status: "REVIEWED", wikidataId: null, candidates: [] };
      expect(ComposerMatchSchema.safeParse(reviewed).success).toBe(true);
    });

    it("rechaza un enlace automático sin id de Wikidata", () => {
      expect(ComposerMatchSchema.safeParse({ ...match, wikidataId: null }).success).toBe(false);
    });

    it("rechaza un pendiente que ya está enlazado", () => {
      expect(ComposerMatchSchema.safeParse({ ...match, status: "PENDING" }).success).toBe(false);
    });

    it("rechaza campos desconocidos", () => {
      expect(ComposerMatchSchema.safeParse({ ...match, nota: "x" }).success).toBe(false);
    });

    it.each([
      ["el mismo id de Open Opus", { wikidataId: "Q2", candidates: ["Q2"] }],
      ["el mismo id de Wikidata", { openOpusId: "2" }],
    ])("rechaza dos compositores con %s", (_case, change) => {
      const result = ComposerMatchListSchema.safeParse([match, { ...match, ...change }]);
      expect(result.success).toBe(false);
    });
  });

  describe("lista propia", () => {
    it("acepta compositores identificados por Wikidata y rechaza los repetidos", () => {
      const clara = { wikidataId: "Q7294", name: "Clara Schumann" };
      expect(ExtraComposerListSchema.safeParse([clara]).success).toBe(true);
      expect(ExtraComposerListSchema.safeParse([clara, clara]).success).toBe(false);
      expect(ExtraComposerListSchema.safeParse([{ ...clara, wikidataId: "7294" }]).success).toBe(
        false,
      );
    });
  });

  describe("lista de retratos", () => {
    it("acepta aprobar, cambiar y quitar", () => {
      const result = PortraitDecisionListSchema.safeParse([
        { wikidataId: "Q1", action: "APPROVE", file: "Retrato.jpg" },
        { wikidataId: "Q2", action: "REPLACE", file: "Otro retrato.png" },
        { wikidataId: "Q3", action: "REMOVE" },
      ]);
      expect(result.success).toBe(true);
    });

    it.each([
      ["aprobar sin archivo", [{ wikidataId: "Q1", action: "APPROVE" }]],
      ["un archivo que no es una imagen", [{ wikidataId: "Q1", action: "REPLACE", file: "a.pdf" }]],
      ["un archivo con una ruta", [{ wikidataId: "Q1", action: "REPLACE", file: "../a.jpg" }]],
      [
        "dos decisiones para el mismo compositor",
        [
          { wikidataId: "Q1", action: "REMOVE" },
          { wikidataId: "Q1", action: "APPROVE", file: "a.jpg" },
        ],
      ],
    ])("rechaza %s", (_case, list) => {
      expect(PortraitDecisionListSchema.safeParse(list).success).toBe(false);
    });
  });

  describe("copia", () => {
    it("acepta un compositor y una obra completos", () => {
      expect(CopyComposerSchema.safeParse(composer).success).toBe(true);
      expect(CopyWorkSchema.safeParse(work).success).toBe(true);
    });

    it("una obra que solo viene de Wikidata puede no tener género", () => {
      const fromWikidata = {
        ...work,
        openOpusId: null,
        composer: { wikidataId: "Q7294" },
        genre: null,
      };
      expect(CopyWorkSchema.safeParse(fromWikidata).success).toBe(true);
    });

    it("una copia anterior, sin instrumentación, se lee con la lista vacía", () => {
      expect(CopyWorkSchema.parse(work).instrumentation).toEqual([]);
      expect(CopyWorkSchema.parse({ ...work, instrumentation: ["Q5994"] }).instrumentation).toEqual(
        ["Q5994"],
      );
    });

    it("rechaza una instrumentación con ids que no son de Wikidata o demasiado larga", () => {
      expect(CopyWorkSchema.safeParse({ ...work, instrumentation: ["piano"] }).success).toBe(false);
      expect(
        CopyWorkSchema.safeParse({ ...work, instrumentation: Array(51).fill("Q5994") }).success,
      ).toBe(false);
    });

    it("rechaza una obra sin ningún id", () => {
      expect(
        CopyWorkSchema.safeParse({ ...work, openOpusId: null, wikidataId: null }).success,
      ).toBe(false);
    });

    it("la copia nunca trae títulos corregidos a mano", () => {
      expect(CopyWorkSchema.safeParse({ ...work, titleEsSource: "MANUAL" }).success).toBe(false);
    });

    it("rechaza un compositor sin ningún id", () => {
      const result = CopyComposerSchema.safeParse({
        ...composer,
        openOpusId: null,
        wikidataId: null,
        portrait: null,
      });
      expect(result.success).toBe(false);
    });

    it("rechaza un retrato sin id de Wikidata", () => {
      expect(CopyComposerSchema.safeParse({ ...composer, wikidataId: null }).success).toBe(false);
    });

    it.each([
      ["con una licencia no comercial", { license: "CC_BY_NC" }],
      ["con un nombre de archivo que no es el del compositor", { file: "../../etc/passwd" }],
      ["con un origen que no es https", { sourceUrl: "http://commons.wikimedia.org/x" }],
    ])("rechaza un retrato %s", (_case, change) => {
      const result = CopyComposerSchema.safeParse({
        ...composer,
        portrait: { ...portrait, ...change },
      });
      expect(result.success).toBe(false);
    });

    it("por fuera, exige versión y fecha de descarga, y no admite campos desconocidos", () => {
      const copy = { version: 1, downloadedAt: "2026-12-28T10:00:00Z", composers: [], works: [] };
      expect(CatalogCopySchema.safeParse(copy).success).toBe(true);
      expect(CatalogCopySchema.safeParse({ ...copy, version: 2 }).success).toBe(false);
      expect(CatalogCopySchema.safeParse({ ...copy, extra: true }).success).toBe(false);
    });
  });

  describe("EXTERNAL_API_CONTACT", () => {
    it.each(["https://github.com/uoyea/app-musica-clasica", "contacto@example.test"])(
      "acepta %s",
      (value) => {
        expect(CatalogNetworkEnvSchema.safeParse({ EXTERNAL_API_CONTACT: value }).success).toBe(
          true,
        );
      },
    );

    it.each([undefined, "", "http://example.test", "no es un contacto"])("rechaza %s", (value) => {
      expect(CatalogNetworkEnvSchema.safeParse({ EXTERNAL_API_CONTACT: value }).success).toBe(
        false,
      );
    });
  });
});
