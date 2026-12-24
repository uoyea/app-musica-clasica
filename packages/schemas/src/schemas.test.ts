import { describe, expect, it } from "vitest";
import {
  DEFAULT_LOCALE,
  DeleteAccountSchema,
  ErrorResponseSchema,
  HealthSchema,
  LocaleSchema,
  OnboardingSchema,
  PAGE_PATHS,
  UpdateMeSchema,
  pagePath,
  switchPathLocale,
  toSafeReturnPath,
} from "./index.js";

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

describe("toSafeReturnPath", () => {
  it.each(["/es", "/ca/perfil", "/es/privacidad?a=1#edad", "/es?x=1"])("acepta %s", (path) => {
    expect(toSafeReturnPath(path)).toBe(path);
  });

  it.each([
    "https://malo.example/es",
    "//malo.example/es",
    "/\\malo.example",
    "/es\\..\\malo",
    "/es/../..//malo.example",
    "/es/..//malo.example",
    "/\t/malo.example",
    "/es/\nmalo",
    "/api/auth/google",
    "/es/../api/auth/google",
    "/estafa",
    "/fr/pagina",
    "javascript:alert(1)",
    "es/perfil",
    "",
    `/es/${"a".repeat(2048)}`,
    undefined,
    null,
    42,
    ["/es"],
  ])("rechaza %j", (path) => {
    expect(toSafeReturnPath(path)).toBeNull();
  });
});

describe("rutas de las páginas", () => {
  it("cada página tiene su dirección en cada idioma", () => {
    expect(pagePath("onboarding", "es")).toBe("/es/bienvenida");
    expect(pagePath("onboarding", "ca")).toBe("/ca/benvinguda");
    for (const paths of Object.values(PAGE_PATHS)) {
      expect(paths.es).toMatch(/^\/[a-z]+$/);
      expect(paths.ca).toMatch(/^\/[a-z]+$/);
    }
  });

  it("cambia el idioma de una dirección sin salir de la página", () => {
    expect(switchPathLocale("/es/privacidad?a=1#edad", "ca")).toBe("/ca/privacitat?a=1#edad");
    expect(switchPathLocale("/ca/benvinguda", "ca")).toBe("/ca/benvinguda");
    expect(switchPathLocale("/es", "ca")).toBe("/ca");
    expect(switchPathLocale("/es/otra/cosa", "ca")).toBe("/ca/otra/cosa");
  });
});

describe("esquemas de la cuenta", () => {
  it("la bienvenida exige la casilla marcada", () => {
    expect(OnboardingSchema.safeParse({ legalAccepted: true }).success).toBe(true);
    expect(OnboardingSchema.safeParse({ legalAccepted: false }).success).toBe(false);
    expect(OnboardingSchema.safeParse({ level: "EXPERT", locale: "ca" }).success).toBe(false);
  });

  it.each([
    ["bienvenida", OnboardingSchema, { legalAccepted: true, role: "ADMIN" }],
    ["perfil", UpdateMeSchema, { level: "EXPERT", role: "ADMIN" }],
    ["borrado", DeleteAccountSchema, { email: "ana@example.test", id: "1" }],
  ])("%s: rechaza los campos desconocidos", (_name, schema, body) => {
    expect(schema.safeParse(body).success).toBe(false);
  });

  it("cambiar el perfil exige algún cambio válido", () => {
    expect(UpdateMeSchema.safeParse({}).success).toBe(false);
    expect(UpdateMeSchema.safeParse({ level: "GENIUS" }).success).toBe(false);
    expect(UpdateMeSchema.safeParse({ locale: "ca" }).success).toBe(true);
  });

  it("limita la longitud del correo de confirmación", () => {
    expect(DeleteAccountSchema.safeParse({ email: "a".repeat(321) }).success).toBe(false);
  });
});

describe("ErrorResponseSchema", () => {
  it("solo admite códigos conocidos", () => {
    expect(ErrorResponseSchema.safeParse({ code: "UNAUTHORIZED" }).success).toBe(true);
    expect(ErrorResponseSchema.safeParse({ code: "OTRO" }).success).toBe(false);
  });
});
