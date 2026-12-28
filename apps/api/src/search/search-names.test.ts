import { ShortCodeSchema } from "@music/schemas";
import { describe, expect, it } from "vitest";
import { composerSearchNames, newShortCode, workSearchNames } from "./search-names.js";

describe("nombres de búsqueda", () => {
  it("de una obra: el original, los traducidos y sus números de catálogo", () => {
    expect(
      workSearchNames({
        title: "Requiem in D minor, K.626",
        titleEs: "Réquiem",
        titleEsSource: "WIKIDATA",
        titleCa: "Rèquiem en re menor, K.626",
        titleCaSource: "RULES",
      }),
    ).toEqual([
      {
        locale: null,
        name: "Requiem in D minor, K.626",
        normalizedName: "requiem in d minor k 626",
        source: "ORIGINAL",
      },
      { locale: "es", name: "Réquiem", normalizedName: "requiem", source: "WIKIDATA" },
      {
        locale: "ca",
        name: "Rèquiem en re menor, K.626",
        normalizedName: "requiem en re menor k 626",
        source: "RULES",
      },
      { locale: null, name: "k 626", normalizedName: "k 626", source: "CATALOG" },
    ]);
  });

  it("no repite un título igual en varios idiomas", () => {
    const names = workSearchNames({
      title: "Turandot",
      titleEs: "Turandot",
      titleEsSource: "ORIGINAL",
      titleCa: "Turandot",
      titleCaSource: "ORIGINAL",
    });
    expect(names).toEqual([
      { locale: null, name: "Turandot", normalizedName: "turandot", source: "ORIGINAL" },
    ]);
  });

  it("de un compositor: su nombre y los traducidos que son distintos", () => {
    expect(
      composerSearchNames({
        name: "Pyotr Ilyich Tchaikovsky",
        nameEs: "Piotr Ilich Chaikovski",
        nameCa: "Piotr Ilitx Txaikovski",
      }).map((entry) => entry.normalizedName),
    ).toEqual(["pyotr ilyich tchaikovsky", "piotr ilich chaikovski", "piotr ilitx txaikovski"]);
    expect(composerSearchNames({ name: "Bach", nameEs: "Bach", nameCa: "Bach" })).toHaveLength(1);
  });

  it("corta los nombres demasiado largos", () => {
    const [original] = workSearchNames({
      title: "x".repeat(400),
      titleEs: "a",
      titleEsSource: "RULES",
      titleCa: "b",
      titleCaSource: "RULES",
    });
    expect(original!.name).toHaveLength(300);
  });
});

describe("código corto", () => {
  it("tiene la forma de la dirección y no repite ninguno", () => {
    const taken = new Set(["aaaaa"]);
    const codes = Array.from({ length: 500 }, () => newShortCode(taken));
    expect(new Set(codes).size).toBe(500);
    expect(codes.every((code) => ShortCodeSchema.safeParse(code).success)).toBe(true);
    expect(codes).not.toContain("aaaaa");
    expect(taken.size).toBe(501);
  });
});
