import { describe, expect, it } from "vitest";
import { redactSecrets, stripQuery } from "./redact.js";

describe("redactSecrets", () => {
  it.each([
    ["un correo", "Fallo con ana.lopez+test@example.test al entrar", "Fallo con *** al entrar"],
    ["un correo en mayúsculas", "ANA@EXAMPLE.TEST", "***"],
    [
      "un token JWT",
      "token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.Sfl_KxwRJSMeKKF2QT4fwpMeJf36POk6yJV",
      "token ***",
    ],
    [
      "una cabecera de autorización",
      "Authorization: Bearer abc.def-ghi",
      "Authorization: Bearer ***",
    ],
    ["un token de refresco", `cookie ${"A".repeat(43)} caducada`, "cookie *** caducada"],
    ["un hash de 64 caracteres", `hash ${"a1".repeat(32)}`, "hash ***"],
    ["una cookie con nombre", "refresh_token=abc123; Path=/", "refresh_token=***; Path=/"],
    [
      "una contraseña en una URL",
      "postgresql://user:clave@db:5432/app",
      "postgresql://***@db:5432/app",
    ],
  ])("tapa %s", (_name, text, expected) => {
    expect(redactSecrets(text)).toBe(expected);
  });

  it("deja los ids internos, que no llevan a ninguna persona sin la base de datos", () => {
    const text = "usuario 0194b7a0-0000-7000-8000-000000000001 en /api/admin/users/:id/role";
    expect(redactSecrets(text)).toBe(text);
  });

  it("deja una traza normal tal cual", () => {
    const stack = [
      "Error: Fallo al leer",
      "    at AdminService.stats (file:///app/apps/api/dist/admin/admin.service.js:42:11)",
      "    at async Promise.all (index 0)",
    ].join("\n");
    expect(redactSecrets(stack)).toBe(stack);
  });

  it("no confunde con un correo las versiones de los paquetes en una traza", () => {
    const line =
      "at file:///app/node_modules/.pnpm/@nestjs+core@12.7.3_@nestjs+common@12.7.3/x.js:1:1";
    expect(redactSecrets(line)).toBe(line);
  });

  it("tapa todos los que haya, no solo el primero", () => {
    expect(redactSecrets("a@b.test y c@d.test")).toBe("*** y ***");
  });
});

describe("stripQuery", () => {
  it.each([
    ["/es/perfil?code=abc#arriba", "/es/perfil"],
    ["/es/perfil#arriba", "/es/perfil"],
    ["/es/perfil", "/es/perfil"],
    ["/?q=1", "/"],
  ])("%s pasa a %s", (path, expected) => {
    expect(stripQuery(path)).toBe(expected);
  });
});
