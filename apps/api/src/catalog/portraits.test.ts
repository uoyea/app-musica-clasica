import { describe, expect, it } from "vitest";
import {
  commonsFileFromUri,
  imageFormat,
  licenseUrl,
  needsReview,
  plainText,
  portraitFile,
  portraitLicense,
  portraitUsable,
} from "./portraits.js";

describe("retratos", () => {
  it.each([
    ["pd", "PUBLIC_DOMAIN"],
    ["cc0", "CC0"],
    ["cc-by-4.0", "CC_BY"],
    ["cc-by-2.5", "CC_BY"],
    ["cc-by-sa-3.0-de", "CC_BY_SA"],
    ["CC-BY-SA-4.0", "CC_BY_SA"],
    ["cc-by-nc-4.0", null],
    ["cc-by-nc-sa-2.0", null],
    ["gfdl", null],
    ["fal", null],
    [undefined, null],
  ])("la licencia «%s» es %s", (code, license) => {
    expect(portraitLicense(code)).toBe(license);
  });

  it.each([
    ["PUBLIC_DOMAIN", 1950, true],
    ["PUBLIC_DOMAIN", 1900, true],
    ["PUBLIC_DOMAIN", null, true],
    ["PUBLIC_DOMAIN", 1899, false],
    ["CC_BY_SA", 1950, false],
    ["CC0", null, false],
  ] as const)("%s, muerto en %s: revisar a mano = %s", (license, death, expected) => {
    expect(needsReview(license, death)).toBe(expected);
  });

  describe("crédito", () => {
    it("quita las etiquetas y las entidades del HTML de Commons", () => {
      const html =
        '<bdi><a href="https://en.wikipedia.org/wiki/x" title="y"><span>Elias Gottlob Haussmann</span></a></bdi> &amp; Co&#46; &lt;b&gt;';
      expect(plainText(html)).toBe("Elias Gottlob Haussmann & Co. b");
    });

    it("sin autor, o vacío, es null; uno larguísimo se recorta", () => {
      expect(plainText(undefined)).toBeNull();
      expect(plainText("<span> </span>")).toBeNull();
      expect(plainText("x".repeat(400))).toHaveLength(300);
    });

    it("los enlaces de Creative Commons pasan a https; otros http se descartan", () => {
      expect(licenseUrl("http://creativecommons.org/publicdomain/zero/1.0/deed.en")).toBe(
        "https://creativecommons.org/publicdomain/zero/1.0/deed.en",
      );
      expect(licenseUrl("https://example.org/licencia")).toBe("https://example.org/licencia");
      expect(licenseUrl("http://example.org/licencia")).toBeNull();
      expect(licenseUrl("no es una url")).toBeNull();
      expect(licenseUrl(undefined)).toBeNull();
    });
  });

  describe("formato real del archivo", () => {
    it.each([
      [[0xff, 0xd8, 0xff, 0xe0], "jpg"],
      [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0], "png"],
      [[...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBP")], "webp"],
      [[...Buffer.from("GIF89a")], null],
      [[...Buffer.from("<html>")], null],
      [[], null],
    ])("%s → %s", (bytes, format) => {
      expect(imageFormat(new Uint8Array(bytes))).toBe(format);
    });
  });

  describe("lista de retratos", () => {
    it("quitar deja sin retrato; cambiar usa el otro archivo", () => {
      expect(portraitFile("A.jpg", { wikidataId: "Q1", action: "REMOVE" })).toBeNull();
      expect(portraitFile("A.jpg", { wikidataId: "Q1", action: "REPLACE", file: "B.jpg" })).toBe(
        "B.jpg",
      );
      expect(portraitFile("A.jpg", undefined)).toBe("A.jpg");
      expect(portraitFile(null, undefined)).toBeNull();
    });

    it("uno que necesita revisión solo se usa si se aprueba ese mismo archivo", () => {
      const portrait = { commonsFile: "A.jpg", needsReview: true };
      expect(portraitUsable(portrait, undefined)).toBe("PENDING");
      expect(portraitUsable(portrait, { wikidataId: "Q1", action: "APPROVE", file: "B.jpg" })).toBe(
        "PENDING",
      );
      expect(portraitUsable(portrait, { wikidataId: "Q1", action: "APPROVE", file: "A.jpg" })).toBe(
        "USE",
      );
    });

    it("elegir un archivo a mano cuenta como revisión de ese archivo", () => {
      const portrait = { commonsFile: "B.jpg", needsReview: true };
      expect(portraitUsable(portrait, { wikidataId: "Q1", action: "REPLACE", file: "B.jpg" })).toBe(
        "USE",
      );
    });

    it("uno quitado no se usa nunca, y uno sin revisión pendiente sí", () => {
      expect(
        portraitUsable(
          { commonsFile: "A.jpg", needsReview: false },
          { wikidataId: "Q1", action: "REMOVE" },
        ),
      ).toBe("REMOVED");
      expect(portraitUsable({ commonsFile: "A.jpg", needsReview: false }, undefined)).toBe("USE");
    });
  });

  it("saca el nombre del archivo de la dirección que da Wikidata", () => {
    expect(
      commonsFileFromUri(
        "http://commons.wikimedia.org/wiki/Special:FilePath/Johann%20Sebastian%20Bach.png",
      ),
    ).toBe("Johann Sebastian Bach.png");
    expect(commonsFileFromUri("https://example.org/otra")).toBeNull();
  });
});
