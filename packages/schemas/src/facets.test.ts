import { describe, expect, it } from "vitest";
import { FacetListSchema, FacetTokenSchema, SearchQuerySchema, facetToken } from "./index.js";

describe("facetas en la búsqueda", () => {
  it("admite filtros sin texto, y una plantilla sola o repetida", () => {
    expect(SearchQuerySchema.parse({ locale: "es", scoring: "PIANO" })).toMatchObject({
      q: "",
      scoring: ["PIANO"],
    });
    expect(
      SearchQuerySchema.parse({
        locale: "ca",
        scoring: ["PIANO", "WIND_BAND"],
        epoch: "CLASSICAL",
      }),
    ).toMatchObject({ scoring: ["PIANO", "WIND_BAND"], epoch: "CLASSICAL" });
    expect(SearchQuerySchema.parse({ locale: "es", form: "SYMPHONY" }).form).toBe("SYMPHONY");
  });

  it("sin texto ni filtros, o con un texto de 1 carácter, no vale", () => {
    expect(SearchQuerySchema.safeParse({ locale: "es" }).success).toBe(false);
    expect(SearchQuerySchema.safeParse({ locale: "es", q: "a", genre: "VOCAL" }).success).toBe(
      false,
    );
  });

  it("rechaza códigos inventados y demasiadas plantillas", () => {
    expect(SearchQuerySchema.safeParse({ locale: "es", scoring: "KAZOO" }).success).toBe(false);
    expect(SearchQuerySchema.safeParse({ locale: "es", form: "SYMPHONY_X" }).success).toBe(false);
    expect(SearchQuerySchema.safeParse({ locale: "es", epoch: "FUTURE" }).success).toBe(false);
    expect(
      SearchQuerySchema.safeParse({ locale: "es", scoring: Array(7).fill("PIANO") }).success,
    ).toBe(false);
  });

  it("las facetas quitadas viajan como «tipo:código» y se validan", () => {
    expect(
      SearchQuerySchema.parse({ locale: "es", q: "piano bach", asText: "scoring:PIANO" }).asText,
    ).toEqual([{ kind: "scoring", value: "PIANO" }]);
    expect(
      SearchQuerySchema.safeParse({ locale: "es", q: "piano", asText: "scoring:KAZOO" }).success,
    ).toBe(false);
    expect(
      SearchQuerySchema.safeParse({ locale: "es", q: "piano", asText: "mood:CALM" }).success,
    ).toBe(false);
    expect(FacetTokenSchema.safeParse("scoring:PIANO:x").success).toBe(false);
    expect(facetToken({ kind: "epoch", value: "BAROQUE" })).toBe("epoch:BAROQUE");
  });

  it("la lista de facetas lleva el número de obras de cada valor", () => {
    const list = { scoring: [{ value: "PIANO", count: 3 }], form: [], epoch: [], genre: [] };
    expect(FacetListSchema.parse(list)).toEqual(list);
    expect(
      FacetListSchema.safeParse({ ...list, scoring: [{ value: "PIANO", count: -1 }] }).success,
    ).toBe(false);
  });
});
