import { describe, expect, it } from "vitest";
import {
  FactDisplaySchema,
  FactOriginSchema,
  ViewClaimSchema,
  WorkSheetViewSchema,
} from "./sheet-view.js";

const ID = "01890a5d-ac96-774b-bcce-b302099a8057";
const citation = { sourceId: ID, section: "Estreno" };

describe("ficha para el público", () => {
  it("una afirmación cita de 1 a 3 documentos, con su sección", () => {
    expect(ViewClaimSchema.safeParse({ text: "x", citations: [citation] }).success).toBe(true);
    expect(ViewClaimSchema.safeParse({ text: "x", citations: [] }).success).toBe(false);
    expect(
      ViewClaimSchema.safeParse({ text: "x", citations: Array(4).fill(citation) }).success,
    ).toBe(false);
    expect(
      ViewClaimSchema.safeParse({ text: "x", citations: [{ sourceId: "doc", section: "s" }] })
        .success,
    ).toBe(false);
  });

  it("un dato se muestra según su tipo, y una lista de nombres no puede estar vacía", () => {
    expect(FactDisplaySchema.safeParse({ type: "YEARS", from: 1804, to: null }).success).toBe(true);
    expect(FactDisplaySchema.safeParse({ type: "LABELS", labels: ["do menor"] }).success).toBe(
      true,
    );
    expect(FactDisplaySchema.safeParse({ type: "LABELS", labels: [] }).success).toBe(false);
    expect(FactDisplaySchema.safeParse({ type: "MINUTES", minutes: 0 }).success).toBe(false);
  });

  it("un dato verificado lleva su fuente; uno leído por la IA, su cita y si está confirmado", () => {
    expect(
      FactOriginSchema.safeParse({ type: "VERIFIED", source: "WIKIDATA", url: null }).success,
    ).toBe(true);
    // Lo leído por la IA nunca pasa por verificado.
    expect(
      FactOriginSchema.safeParse({ type: "VERIFIED", source: "WIKIPEDIA_AI", url: null }).success,
    ).toBe(false);
    expect(FactOriginSchema.safeParse({ type: "AI", citation, confirmed: false }).success).toBe(
      true,
    );
    expect(FactOriginSchema.safeParse({ type: "AI", confirmed: false }).success).toBe(false);
  });

  it("la ficha dice en qué idioma viene y si hay poca información", () => {
    const sheet = { locale: "es", about: null, overview: null, lowInformation: true };
    expect(WorkSheetViewSchema.safeParse(sheet).success).toBe(true);
    expect(WorkSheetViewSchema.safeParse({ ...sheet, locale: "fr" }).success).toBe(false);
    expect(WorkSheetViewSchema.safeParse({ ...sheet, about: { parts: [] } }).success).toBe(false);
  });
});
