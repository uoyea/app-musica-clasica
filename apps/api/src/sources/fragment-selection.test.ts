import { describe, expect, it } from "vitest";
import { type RankedFragment, selectFragments } from "./fragment-selection.js";

/** Candidatos ya ordenados del más cercano al más lejano. */
const ranked = (spec: string): RankedFragment[] =>
  spec.split(" ").map((code, index) => ({
    id: `${index}`,
    owner: code.startsWith("c") ? "COMPOSER" : "WORK",
    type: code.endsWith("B") ? "BOOK" : code.endsWith("T") ? "TEXTBOOK" : "WIKIPEDIA",
  }));
const ids = (fragments: RankedFragment[]) => fragments.map((f) => Number(f.id));

describe("selectFragments", () => {
  it("devuelve como mucho el tope, en orden de cercanía", () => {
    const candidates = ranked(Array.from({ length: 24 }, () => "w").join(" "));
    expect(ids(selectFragments(candidates, { limit: 12, workHasOwnTexts: true }))).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    ]);
    expect(selectFragments(candidates, { limit: 8, workHasOwnTexts: true })).toHaveLength(8);
  });

  it("si la obra tiene textos propios, no más de 3 del compositor", () => {
    const candidates = ranked("c c c c c w w w w w");
    expect(ids(selectFragments(candidates, { limit: 8, workHasOwnTexts: true }))).toEqual([
      0, 1, 2, 5, 6, 7, 8, 9,
    ]);
  });

  it("sin textos propios, todos pueden ser del compositor", () => {
    const candidates = ranked("c c c c c");
    expect(selectFragments(candidates, { limit: 8, workHasOwnTexts: false })).toHaveLength(5);
  });

  it("reserva hasta 4 puestos a fuentes que no son Wikipedia si están entre los 24 más cercanos", () => {
    const wiki = Array.from({ length: 18 }, () => "w").join(" ");
    const candidates = ranked(`${wiki} wB wT wB wB wB w`);
    const selected = selectFragments(candidates, { limit: 8, workHasOwnTexts: true });

    expect(ids(selected)).toEqual([0, 1, 2, 3, 18, 19, 20, 21]);
    expect(selected.filter((f) => f.type !== "WIKIPEDIA")).toHaveLength(4);
  });

  it("si no hay fuentes que no sean Wikipedia, esos puestos vuelven a Wikipedia", () => {
    const candidates = ranked(Array.from({ length: 10 }, () => "w").join(" "));
    expect(selectFragments(candidates, { limit: 8, workHasOwnTexts: true })).toHaveLength(8);
  });

  it("no mira más allá de los 24 más cercanos", () => {
    const wiki = Array.from({ length: 24 }, () => "w").join(" ");
    const selected = selectFragments(ranked(`${wiki} wB`), { limit: 8, workHasOwnTexts: true });
    expect(selected.every((f) => f.type === "WIKIPEDIA")).toBe(true);
  });

  it("los reservados también respetan el tope del compositor", () => {
    const candidates = ranked("c c c cB cB w w w w w");
    const selected = selectFragments(candidates, { limit: 8, workHasOwnTexts: true });
    expect(selected.filter((f) => f.owner === "COMPOSER")).toHaveLength(3);
  });

  it("no rellena con lo que no hay", () => {
    expect(selectFragments(ranked("w w"), { limit: 12, workHasOwnTexts: true })).toHaveLength(2);
    expect(selectFragments([], { limit: 12, workHasOwnTexts: true })).toEqual([]);
  });
});
