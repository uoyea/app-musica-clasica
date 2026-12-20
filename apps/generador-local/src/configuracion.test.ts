import { describe, expect, it } from "vitest";
import { leerConfiguracion } from "./configuracion.js";

const valida = { API_URL: "http://localhost:3001", OLLAMA_URL: "http://localhost:11434" };

describe("leerConfiguracion", () => {
  it("lee las direcciones de la API y de Ollama", () => {
    expect(leerConfiguracion(valida)).toEqual(valida);
  });

  it("indica qué variable falta", () => {
    expect(() => leerConfiguracion({ API_URL: valida.API_URL })).toThrow("OLLAMA_URL");
  });
});
