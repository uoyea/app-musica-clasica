import { describe, expect, it } from "vitest";
import { IDIOMA_POR_DEFECTO, IdiomaSchema, SaludSchema } from "./index.js";

describe("IdiomaSchema", () => {
  it.each(["es", "ca"])("acepta %s", (idioma) => {
    expect(IdiomaSchema.parse(idioma)).toBe(idioma);
  });

  it("rechaza un idioma no disponible", () => {
    expect(IdiomaSchema.safeParse("en").success).toBe(false);
  });

  it("el idioma por defecto es válido", () => {
    expect(IdiomaSchema.safeParse(IDIOMA_POR_DEFECTO).success).toBe(true);
  });
});

describe("SaludSchema", () => {
  it("rechaza un estado desconocido", () => {
    expect(SaludSchema.safeParse({ estado: "regular", baseDeDatos: "ok" }).success).toBe(false);
  });
});
