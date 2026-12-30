import { describe, expect, it } from "vitest";
import {
  ComposerWorksQuerySchema,
  PortraitFileSchema,
  SearchQuerySchema,
  composerPath,
  composerSlug,
  parseSlugAndCode,
  slugify,
  switchPathLocale,
  workPath,
  workSlug,
} from "./index.js";

describe("búsqueda del catálogo", () => {
  it("admite de 2 a 200 caracteres, sin espacios a los lados", () => {
    expect(SearchQuerySchema.parse({ q: "  K 626 ", locale: "es" })).toEqual({
      q: "K 626",
      locale: "es",
      offset: 0,
      scoring: [],
      asText: [],
    });
    expect(SearchQuerySchema.safeParse({ q: " a ", locale: "es" }).success).toBe(false);
    expect(SearchQuerySchema.safeParse({ q: "x".repeat(201), locale: "es" }).success).toBe(false);
    expect(SearchQuerySchema.safeParse({ q: "x".repeat(200), locale: "ca" }).success).toBe(true);
  });

  it("rechaza los campos desconocidos, un idioma que no existe y desplazamientos enormes", () => {
    expect(SearchQuerySchema.safeParse({ q: "bach", locale: "es", x: 1 }).success).toBe(false);
    expect(SearchQuerySchema.safeParse({ q: "bach", locale: "fr" }).success).toBe(false);
    expect(SearchQuerySchema.safeParse({ q: "bach", locale: "es", offset: "1001" }).success).toBe(
      false,
    );
    expect(
      SearchQuerySchema.parse({ q: "bach", locale: "es", offset: "20", type: "works" }),
    ).toMatchObject({
      offset: 20,
      type: "works",
    });
  });

  it("las obras de un compositor se piden por grupo, OTHER incluido", () => {
    expect(ComposerWorksQuerySchema.parse({ locale: "ca", group: "OTHER" }).offset).toBe(0);
    expect(ComposerWorksQuerySchema.safeParse({ locale: "ca", group: "JAZZ" }).success).toBe(false);
  });

  it.each(["Q1339.png", "Q7294.jpg", "Q1.webp"])("admite el retrato %s", (file) => {
    expect(PortraitFileSchema.safeParse({ file }).success).toBe(true);
  });

  it.each(["../.env", "Q1339.gif", "q1339.png", "Q0.png", "Q1339.png/..", "Q1339.png.exe"])(
    "rechaza %s como retrato",
    (file) => {
      expect(PortraitFileSchema.safeParse({ file }).success).toBe(false);
    },
  );
});

describe("dirección de las obras y los compositores", () => {
  it.each([
    ["Sinfonía n.º 5 en do menor, op. 67", "sinfonia-5-en-do-menor-op-67"],
    ["Simfonia núm. 5 en do menor, op. 67", "simfonia-5-en-do-menor-op-67"],
    ['Piano Trio no. 5, "Ghost"', "piano-trio-no-5-ghost"],
    ["Ëine Kleine Nachtmusik!", "eine-kleine-nachtmusik"],
    ["L'art de la fuga", "l-art-de-la-fuga"],
    ["Царь Салтан", ""],
  ])("«%s» → «%s»", (text, slug) => {
    expect(slugify(text)).toBe(slug);
  });

  it("no pasa de 80 caracteres ni corta palabras", () => {
    const slug = slugify(`${"palabra ".repeat(20)}final`);
    expect(slug.length).toBeLessThanOrEqual(80);
    expect(slug.endsWith("palabra")).toBe(true);
  });

  it("la de una obra lleva el apellido del compositor; la de un compositor, su nombre", () => {
    expect(workSlug("Ludwig van Beethoven", "Sinfonía n.º 5 en do menor, op. 67")).toBe(
      "beethoven-sinfonia-5-en-do-menor-op-67",
    );
    expect(composerSlug("Gustav Mahler")).toBe("gustav-mahler");
    expect(workPath("es", "beethoven-sinfonia-5", "x7k2p")).toBe(
      "/es/obra/beethoven-sinfonia-5-x7k2p",
    );
    expect(composerPath("ca", "gustav-mahler", "m4t8q")).toBe("/ca/compositor/gustav-mahler-m4t8q");
    expect(workPath("ca", "", "x7k2p")).toBe("/ca/obra/x7k2p");
  });

  it("separa la parte legible del código", () => {
    expect(parseSlugAndCode("beethoven-sinfonia-5-x7k2p")).toEqual({
      slug: "beethoven-sinfonia-5",
      code: "x7k2p",
    });
    expect(parseSlugAndCode("x7k2p")).toEqual({ slug: "", code: "x7k2p" });
    expect(parseSlugAndCode("beethoven-X7K2P")).toBeNull();
    expect(parseSlugAndCode("beethoven-x7k2")).toBeNull();
  });

  it("el buscador y las páginas cambian de idioma", () => {
    expect(switchPathLocale("/es/buscar?q=bach", "ca")).toBe("/ca/cercar?q=bach");
    expect(switchPathLocale("/es/obra/bach-misa-x7k2p", "ca")).toBe("/ca/obra/bach-misa-x7k2p");
  });
});
