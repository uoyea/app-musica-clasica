import { describe, expect, it } from "vitest";
import {
  AdminUsersQuerySchema,
  CLIENT_LOG_LIMITS,
  ClientLogSchema,
  DEFAULT_LOCALE,
  DeleteAccountSchema,
  ErrorResponseSchema,
  HealthSchema,
  IdParamSchema,
  LocaleSchema,
  LogsQuerySchema,
  MAX_PAGE,
  OnboardingSchema,
  PAGE_PATHS,
  RoleChangesQuerySchema,
  UpdateMeSchema,
  UpdateUserRoleSchema,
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
    // Las del panel tienen dos niveles: /administracion/usuarios.
    for (const paths of Object.values(PAGE_PATHS)) {
      expect(paths.es).toMatch(/^(\/[a-z]+)+$/);
      expect(paths.ca).toMatch(/^(\/[a-z]+)+$/);
    }
  });

  it("cambia el idioma de una dirección sin salir de la página", () => {
    expect(switchPathLocale("/es/privacidad?a=1#edad", "ca")).toBe("/ca/privacitat?a=1#edad");
    expect(switchPathLocale("/ca/benvinguda", "ca")).toBe("/ca/benvinguda");
    expect(switchPathLocale("/es", "ca")).toBe("/ca");
    expect(switchPathLocale("/es/otra/cosa", "ca")).toBe("/ca/otra/cosa");
  });

  it("cambia el idioma de las páginas del panel", () => {
    expect(pagePath("adminUsers", "ca")).toBe("/ca/administracio/usuaris");
    expect(switchPathLocale("/es/administracion/logs?level=ERROR", "ca")).toBe(
      "/ca/administracio/logs?level=ERROR",
    );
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

describe("esquemas del panel", () => {
  const id = "0194b7a0-0000-7000-8000-000000000001";

  it("solo se puede asignar Oyente o Admin", () => {
    expect(UpdateUserRoleSchema.safeParse({ role: "ADMIN" }).success).toBe(true);
    expect(UpdateUserRoleSchema.safeParse({ role: "LISTENER" }).success).toBe(true);
    expect(UpdateUserRoleSchema.safeParse({ role: "SUPERADMIN" }).success).toBe(false);
    expect(UpdateUserRoleSchema.safeParse({ role: "ADMIN", userId: id }).success).toBe(false);
  });

  it("el id de la dirección tiene que ser un UUID", () => {
    expect(IdParamSchema.safeParse({ id }).success).toBe(true);
    expect(IdParamSchema.safeParse({ id: "1" }).success).toBe(false);
  });

  it("la búsqueda de usuarios admite hasta 100 caracteres", () => {
    expect(AdminUsersQuerySchema.safeParse({ q: "a".repeat(100) }).success).toBe(true);
    expect(AdminUsersQuerySchema.safeParse({ q: "a".repeat(101) }).success).toBe(false);
  });

  it("el filtro de rol no admite SuperAdmin ni campos desconocidos", () => {
    expect(AdminUsersQuerySchema.safeParse({ role: "ADMIN" }).success).toBe(true);
    expect(AdminUsersQuerySchema.safeParse({ role: "SUPERADMIN" }).success).toBe(false);
    expect(AdminUsersQuerySchema.safeParse({ email: "a@b.c" }).success).toBe(false);
  });

  it("la página llega como texto, empieza en 1 y tiene un máximo", () => {
    expect(RoleChangesQuerySchema.parse({})).toEqual({ page: 1 });
    expect(RoleChangesQuerySchema.parse({ page: "3" })).toEqual({ page: 3 });
    for (const page of ["0", "-1", "1.5", "abc", String(MAX_PAGE + 1)]) {
      expect(RoleChangesQuerySchema.safeParse({ page }).success).toBe(false);
    }
  });
});

describe("esquemas de los logs", () => {
  const range = { from: "2026-12-24T10:00:00.000Z", to: "2026-12-25T10:00:00.000Z" };

  it("exige un rango de fechas en orden", () => {
    expect(LogsQuerySchema.safeParse(range).success).toBe(true);
    expect(LogsQuerySchema.safeParse({ from: range.from }).success).toBe(false);
    expect(LogsQuerySchema.safeParse({ from: range.to, to: range.from }).success).toBe(false);
  });

  it("filtra por gravedad, origen e id de petición", () => {
    const query = {
      ...range,
      level: "ERROR",
      source: "WEB",
      requestId: "0194b7a0-0000-7000-8000-000000000001",
    };
    expect(LogsQuerySchema.safeParse(query).success).toBe(true);
    expect(LogsQuerySchema.safeParse({ ...range, level: "DEBUG" }).success).toBe(false);
    expect(LogsQuerySchema.safeParse({ ...range, requestId: "x' OR 1=1" }).success).toBe(false);
    expect(LogsQuerySchema.safeParse({ ...range, userId: "1" }).success).toBe(false);
  });

  it("un error del navegador rechaza los campos desconocidos", () => {
    const log = { message: "TypeError: x is undefined", path: "/es/perfil" };
    expect(ClientLogSchema.safeParse(log).success).toBe(true);
    expect(ClientLogSchema.safeParse({ ...log, level: "INFO" }).success).toBe(false);
    expect(ClientLogSchema.safeParse({ ...log, userId: "1" }).success).toBe(false);
  });

  it.each([
    ["message", "a".repeat(CLIENT_LOG_LIMITS.message + 1)],
    ["stack", "a".repeat(CLIENT_LOG_LIMITS.stack + 1)],
    ["path", `/${"a".repeat(CLIENT_LOG_LIMITS.path)}`],
    ["context", "a".repeat(CLIENT_LOG_LIMITS.context + 1)],
  ])("un error del navegador limita %s", (field, value) => {
    const log = { message: "Error", path: "/es", [field]: value };
    expect(ClientLogSchema.safeParse(log).success).toBe(false);
  });

  it("un error del navegador exige mensaje y una ruta de la app", () => {
    expect(ClientLogSchema.safeParse({ message: "  ", path: "/es" }).success).toBe(false);
    expect(ClientLogSchema.safeParse({ message: "Error", path: "https://otra.web" }).success).toBe(
      false,
    );
  });
});
