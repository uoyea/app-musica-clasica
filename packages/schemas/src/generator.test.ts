import { describe, expect, it } from "vitest";
import { WikidataIdParamSchema } from "./generator.js";

describe("id de Wikidata de la evaluación (F-22)", () => {
  it("acepta solo Q y un número, sin campos de más", () => {
    expect(WikidataIdParamSchema.safeParse({ wikidataId: "Q12016" }).success).toBe(true);
    for (const wikidataId of ["q12016", "Q0", "Q012", "P571", "Q1234567890123", "Q1; DROP"]) {
      expect(WikidataIdParamSchema.safeParse({ wikidataId }).success).toBe(false);
    }
    expect(WikidataIdParamSchema.safeParse({ wikidataId: "Q1", otro: 1 }).success).toBe(false);
  });
});
