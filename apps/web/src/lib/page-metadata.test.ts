import { describe, expect, it } from "vitest";
import { publicAlternates } from "./page-metadata";

describe("hreflang de las páginas públicas fijas", () => {
  it("la portada enlaza sus dos idiomas, con el castellano por defecto", () => {
    expect(publicAlternates("home", "ca")).toEqual({
      canonical: "/ca",
      languages: { es: "/es", ca: "/ca", "x-default": "/es" },
    });
  });

  it("una página con dirección traducida usa la de cada idioma", () => {
    expect(publicAlternates("privacy", "es")).toEqual({
      canonical: "/es/privacidad",
      languages: { es: "/es/privacidad", ca: "/ca/privacitat", "x-default": "/es/privacidad" },
    });
  });
});
