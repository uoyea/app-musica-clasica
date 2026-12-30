import { describe, expect, it } from "vitest";
import { ReserveRequestSchema, SheetResultSchema, VerifiedFactValueSchema } from "./generator.js";
import {
  ClaimSchema,
  SHEET_CONTENT_LIMITS,
  SheetDraftSchema,
  isCopied,
  isEmptyFactValue,
} from "./sheet-content.js";

const ID = "01890a5d-ac96-774b-bcce-b302099a8057";
const claim = (text = "Se estrenó en 1808.") => ({ text, fragmentIds: [ID] });
const paragraph = { claims: [claim()] };

describe("contenido de la ficha", () => {
  it("una afirmación necesita de 1 a 3 fragmentos y como mucho 400 caracteres", () => {
    expect(ClaimSchema.safeParse(claim()).success).toBe(true);
    expect(ClaimSchema.safeParse({ text: "Sin cita.", fragmentIds: [] }).success).toBe(false);
    expect(ClaimSchema.safeParse({ text: "x", fragmentIds: [ID, ID, ID, ID] }).success).toBe(false);
    expect(
      ClaimSchema.safeParse(claim("x".repeat(SHEET_CONTENT_LIMITS.claimLength + 1))).success,
    ).toBe(false);
    expect(ClaimSchema.safeParse({ ...claim(), extra: true }).success).toBe(false);
  });

  it("«La obra» tiene de 1 a 3 apartados, en orden y sin repetir (fichas extensas)", () => {
    const part = (name: string, paragraphs = 1, deeper = 0) => ({
      part: name,
      paragraphs: Array.from({ length: paragraphs }, () => paragraph),
      deeper: Array.from({ length: deeper }, () => paragraph),
    });
    const draft = (...parts: unknown[]) => ({
      about: { parts },
      overview: null,
      analysis: null,
      facts: [],
    });
    expect(
      SheetDraftSchema.safeParse(draft(part("ORIGIN", 3, 1), part("PREMIERE"), part("LEGACY")))
        .success,
    ).toBe(true);
    // Un apartado puede faltar: el repaso le quitó todo.
    expect(SheetDraftSchema.safeParse(draft(part("ORIGIN"), part("LEGACY"))).success).toBe(true);
    expect(SheetDraftSchema.safeParse(draft()).success).toBe(false);
    expect(SheetDraftSchema.safeParse(draft(part("LEGACY"), part("ORIGIN"))).success).toBe(false);
    expect(SheetDraftSchema.safeParse(draft(part("ORIGIN"), part("ORIGIN"))).success).toBe(false);
    expect(SheetDraftSchema.safeParse(draft(part("ORIGIN", 4))).success).toBe(false);
    expect(SheetDraftSchema.safeParse(draft(part("ORIGIN", 0))).success).toBe(false);
    expect(SheetDraftSchema.safeParse(draft(part("ORIGIN", 1, 2))).success).toBe(false);
    expect(SheetDraftSchema.safeParse(draft(part("OTRO"))).success).toBe(false);
  });

  it("«Cómo es» tiene de 1 a 3 párrafos y hasta 2 en Profundizar (fichas extensas)", () => {
    const draft = (paragraphs: number, deeper = 0) => ({
      about: null,
      overview: {
        paragraphs: Array.from({ length: paragraphs }, () => paragraph),
        deeper: Array.from({ length: deeper }, () => paragraph),
      },
      analysis: null,
      facts: [],
    });
    expect(SheetDraftSchema.safeParse(draft(1)).success).toBe(true);
    expect(SheetDraftSchema.safeParse(draft(3, 2)).success).toBe(true);
    expect(SheetDraftSchema.safeParse(draft(0)).success).toBe(false);
    expect(SheetDraftSchema.safeParse(draft(4)).success).toBe(false);
    expect(SheetDraftSchema.safeParse(draft(1, 3)).success).toBe(false);
  });

  it("«Forma y análisis» tiene de 1 a 12 movimientos", () => {
    const draft = (count: number) => ({
      about: null,
      overview: null,
      facts: [],
      analysis: {
        movements: Array.from({ length: count }, (_, i) => ({ title: `${i + 1}`, paragraph })),
        deeper: [],
      },
    });
    expect(SheetDraftSchema.safeParse(draft(12)).success).toBe(true);
    expect(SheetDraftSchema.safeParse(draft(13)).success).toBe(false);
    expect(SheetDraftSchema.safeParse(draft(0)).success).toBe(false);
  });
});

describe("control de copia (fichas extensas)", () => {
  const fragment =
    "La Sinfonía n.º 5 en do menor, op. 67, fue compuesta por Ludwig van Beethoven entre 1804 y 1808.";

  it("8 palabras seguidas de su fragmento son copia, sin contar mayúsculas, acentos ni signos", () => {
    expect(
      isCopied("Fue COMPUESTA por Ludwig van Beethoven entre 1804 y 1808, en Viena.", fragment, []),
    ).toBe(true);
    expect(isCopied("fue compuesta, por Ludwig van Beethoven; entre 1804 y", fragment, [])).toBe(
      true,
    );
  });

  it("7 palabras seguidas no son copia", () => {
    expect(
      isCopied("Fue compuesta por Ludwig van Beethoven entre los años 1804 y 1808.", fragment, []),
    ).toBe(false);
  });

  it("repetir el título de la obra o de un movimiento no es copia", () => {
    const title = "Sinfonía n.º 5 en do menor, op. 67";
    expect(isCopied("La Sinfonía n.º 5 en do menor, op. 67 se oye mucho.", fragment, [title])).toBe(
      false,
    );
    // Pero sí lo es si copia más allá del título.
    expect(
      isCopied(
        "La Sinfonía n.º 5 en do menor, op. 67, fue compuesta por Ludwig van Beethoven entre 1804 y 1808.",
        fragment,
        [title],
      ),
    ).toBe(true);
  });
});

describe("datos de la IA que no dicen nada (F-03)", () => {
  it("reconoce «no disponible» y parecidos, en castellano, catalán e inglés", () => {
    for (const value of [
      "No disponible",
      "no disponible.",
      "Desconocido",
      "desconocida",
      "No se conoce",
      "No consta",
      "Sin datos",
      "No especificado",
      "No se menciona en el fragmento",
      "N/A",
      "—",
      "Desconegut",
      "No consta en el fragment",
      "Unknown",
      "Not available",
    ]) {
      expect(isEmptyFactValue(value), value).toBe(true);
    }
  });

  it("no confunde un dato de verdad", () => {
    for (const value of [
      "22 de diciembre de 1808",
      "Theater an der Wien de Viena",
      "orquesta sinfónica",
      "unos 30 a 40 minutos",
      "do menor",
      "Nottingham",
    ]) {
      expect(isEmptyFactValue(value), value).toBe(false);
    }
  });
});

describe("API del generador", () => {
  it("reserva de 1 a 10 obras", () => {
    expect(ReserveRequestSchema.safeParse({ max: 10 }).success).toBe(true);
    expect(ReserveRequestSchema.safeParse({ max: 11 }).success).toBe(false);
    expect(ReserveRequestSchema.safeParse({ max: 0 }).success).toBe(false);
  });

  it("un fallo lleva su motivo, y una ficha, sus modelos", () => {
    expect(SheetResultSchema.safeParse({ outcome: "FAILED", reason: "Ollama" }).success).toBe(true);
    expect(SheetResultSchema.safeParse({ outcome: "FAILED" }).success).toBe(false);
    expect(
      SheetResultSchema.safeParse({
        outcome: "DONE",
        promptVersion: "1",
        es: { about: null, overview: null, analysis: null, facts: [] },
        ca: null,
      }).success,
    ).toBe(false);
  });

  it("las fechas de Wikidata guardan solo su precisión", () => {
    for (const date of ["1808", "1808-12", "1808-12-22"]) {
      expect(VerifiedFactValueSchema.safeParse({ kind: "PREMIERE_DATE", date }).success).toBe(true);
    }
    expect(
      VerifiedFactValueSchema.safeParse({ kind: "PREMIERE_DATE", date: "22/12/1808" }).success,
    ).toBe(false);
  });
});
