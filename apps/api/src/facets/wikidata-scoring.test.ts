import { describe, expect, it } from "vitest";
import { scoringFromWikidata } from "./wikidata-scoring.js";

describe("plantilla de Wikidata", () => {
  it("traduce la instrumentación a la lista cerrada, sin repetir", () => {
    expect(scoringFromWikidata(["Q8355", "Q1090674", "Q114237252", "Q724321"]).sort()).toEqual([
      "CONTINUO",
      "STRING_ORCHESTRA",
      "VIOLIN",
    ]);
  });

  it("los coros, las orquestas y la banda se juntan en su valor", () => {
    expect(scoringFromWikidata(["Q3276909", "Q1684352"])).toEqual(["CHOIR"]);
    expect(scoringFromWikidata(["Q239582"])).toEqual(["ORCHESTRA"]);
    expect(scoringFromWikidata(["Q881942"])).toEqual(["WIND_BAND"]);
  });

  it("un conjunto da sus instrumentos", () => {
    expect(scoringFromWikidata(["Q43304311"]).sort()).toEqual(["CELLO", "PIANO", "VIOLIN"]);
  });

  it("lo que no está en la lista no entra", () => {
    expect(scoringFromWikidata(["Q302497", "Q131168", "Q999999999"])).toEqual([]);
  });
});
