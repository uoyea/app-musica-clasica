import { ClientLogSchema } from "@music/schemas";
import { describe, expect, it } from "vitest";
import { toClientLog } from "./client-errors";

describe("toClientLog", () => {
  it("toma el tipo, el mensaje y la traza de un Error, y la ruta sin parámetros", () => {
    const error = new TypeError("x is undefined");
    const log = toClientLog(error, "window.onerror", "/es/perfil?code=abc#arriba");
    expect(log).toMatchObject({
      message: "TypeError: x is undefined",
      path: "/es/perfil",
      context: "window.onerror",
    });
    expect(log.stack).toContain("x is undefined");
  });

  it("acepta un texto o cualquier otra cosa", () => {
    expect(toClientLog("falló", "unhandledrejection", "/es").message).toBe("falló");
    expect(toClientLog({ raro: true }, "unhandledrejection", "/es").message).toBe(
      "Error desconocido",
    );
  });

  it("recorta a los límites de la API, que lo acepta", () => {
    const error = new Error("a".repeat(5000));
    error.stack = "b".repeat(20_000);
    const log = toClientLog(error, "window.onerror", `/es/${"c".repeat(1000)}`);
    expect(ClientLogSchema.safeParse(log).success).toBe(true);
  });
});
