import { describe, expect, it } from "vitest";
import { DEFAULT_LOCALE, HealthSchema, LocaleSchema } from "./index.js";

describe("LocaleSchema", () => {
  it.each(["es", "ca"])("acepta %s", (locale) => {
    expect(LocaleSchema.parse(locale)).toBe(locale);
  });

  it("rechaza un idioma no disponible", () => {
    expect(LocaleSchema.safeParse("en").success).toBe(false);
  });

  it("el idioma por defecto es válido", () => {
    expect(LocaleSchema.safeParse(DEFAULT_LOCALE).success).toBe(true);
  });
});

describe("HealthSchema", () => {
  it("rechaza un estado desconocido", () => {
    expect(HealthSchema.safeParse({ status: "regular", database: "ok" }).success).toBe(false);
  });
});
