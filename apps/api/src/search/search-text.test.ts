import { describe, expect, it } from "vitest";
import { catalogNumbers, normalizeSearchText, onlyStopWords, parseQuery } from "./search-text.js";

describe("normalización del texto de búsqueda", () => {
  it.each([
    ["Sinfonía n.º 5 en do sostenido menor", "sinfonia 5 en do sostenido menor"],
    ["Simfonia núm. 5", "simfonia 5"],
    ["Symphony no. 5 in C sharp minor", "symphony 5 in c sharp minor"],
    ["la 5ª de Mahler", "la 5 de mahler"],
    ["el 5º concierto", "el 5 concierto"],
    ["nº5", "5"],
    ["la quinta de Mahler", "la 5 de mahler"],
    ["cinquena de Mahler", "5 de mahler"],
    ["la Cinquè simfonia", "la 5 simfonia"],
    ["Beethoven's Fifth", "beethoven s 5"],
    ["Novena", "9"],
    ["Dvořák: Cuarteto", "dvorak cuarteto"],
    ["Große Fuge", "große fuge"],
    ["Requiem, K.626", "requiem k 626"],
  ])("«%s» → «%s»", (text, normalized) => {
    expect(normalizeSearchText(text)).toBe(normalized);
  });

  it("no toca «no» ni «num» cuando no van con un número", () => {
    expect(normalizeSearchText("No me olvides")).toBe("no me olvides");
    expect(normalizeSearchText("numen")).toBe("numen");
  });
});

describe("números de catálogo", () => {
  it.each([
    ["Requiem in D minor, K.626", ["k 626"]],
    ["K 626", ["k 626"]],
    ["kv626", ["k 626"]],
    ["Cello Suite no. 1 in G major, BWV.1007", ["bwv 1007"]],
    ["bwv 1007", ["bwv 1007"]],
    ["Symphony no. 5 in C minor, op. 67", ["op 67"]],
    ["opus 67", ["op 67"]],
    ["Piano Sonata no. 14, op. 27 no. 2", ["op 27", "op 27/2"]],
    ["Piano Sonata in C major, Hob.XVI:50", ["hob xvi 50"]],
    ["hob xvi 50", ["hob xvi 50"]],
    ["Symphony no. 9 in D minor", []],
    ["Sonata in D major", []],
  ])("«%s» → %j", (text, codes) => {
    expect(catalogNumbers(text)).toEqual(codes);
  });
});

describe("lo que se busca", () => {
  it("separa las palabras que cuentan de las que no", () => {
    expect(parseQuery("La quinta de Mahler")).toEqual({
      required: ["5", "mahler"],
      optional: ["la", "de"],
      catalogNumbers: [],
      normalized: "la 5 de mahler",
    });
  });

  it("si todo son palabras que no cuentan, se buscan tal cual", () => {
    expect(parseQuery("la la").required).toEqual(["la"]);
  });

  it("lee los números de catálogo y no pasa de 10 palabras", () => {
    expect(parseQuery("K 626").catalogNumbers).toEqual(["k 626"]);
    expect(parseQuery("a b c d e f g h i j k l m n").required.length).toBeLessThanOrEqual(10);
  });

  it("sabe si un texto solo tiene palabras que no cuentan", () => {
    expect(onlyStopWords("para y del")).toBe(true);
    expect(onlyStopWords("")).toBe(true);
    expect(onlyStopWords("de Beethoven")).toBe(false);
  });
});
