import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.js";

const TOKEN = `gen_${"a".repeat(43)}`;
const env = {
  API_URL: "http://localhost:3001",
  OLLAMA_URL: "http://localhost:11434",
  GENERATOR_TOKEN: TOKEN,
  GENERATOR_WRITER_MODEL: "gemma4:12b",
  GENERATOR_REVIEWER_MODEL: "ministral-3:14b",
};
const failure = (changes: Record<string, string | undefined>) => {
  try {
    loadConfig({ ...env, ...changes });
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("Se esperaba un error");
};

describe("configuración del generador (F-22)", () => {
  it("lee las direcciones, el token y los modelos; sin traductor, traduce el de redactar", () => {
    expect(loadConfig(env)).toEqual({
      apiUrl: "http://localhost:3001",
      ollamaUrl: "http://localhost:11434",
      token: TOKEN,
      models: { writer: "gemma4:12b", reviewer: "ministral-3:14b", translator: "gemma4:12b" },
    });
    expect(loadConfig({ ...env, GENERATOR_TRANSLATOR_MODEL: "" }).models.translator).toBe(
      "gemma4:12b",
    );
    expect(
      loadConfig({ ...env, GENERATOR_TRANSLATOR_MODEL: "otro:7b", API_URL: "https://api.example/" })
        .models.translator,
    ).toBe("otro:7b");
  });

  it("no arranca con una API sin HTTPS que no es localhost, ni con Ollama fuera del PC", () => {
    expect(failure({ API_URL: "http://api.example.com" })).toContain("API_URL");
    expect(loadConfig({ ...env, API_URL: "https://api.example.com" }).apiUrl).toBe(
      "https://api.example.com",
    );
    expect(failure({ OLLAMA_URL: "http://192.168.1.20:11434" })).toContain("OLLAMA_URL");
  });

  it("exige modelos distintos para redactar y para repasar", () => {
    expect(failure({ GENERATOR_REVIEWER_MODEL: "gemma4:12b" })).toContain(
      "GENERATOR_REVIEWER_MODEL",
    );
  });

  it("dice qué falta sin enseñar nunca el token", () => {
    expect(failure({ GENERATOR_TOKEN: undefined })).toContain("GENERATOR_TOKEN");
    const bad = `${TOKEN}-y-algo-más`;
    const message = failure({ GENERATOR_TOKEN: bad });
    expect(message).toContain("GENERATOR_TOKEN");
    expect(message).not.toContain(bad);
    expect(message).not.toContain(TOKEN);
  });

  it("sin modelos, dice en castellano qué poner", () => {
    const message = failure({ GENERATOR_WRITER_MODEL: undefined, GENERATOR_REVIEWER_MODEL: " " });
    expect(message).toContain("GENERATOR_WRITER_MODEL: falta: el nombre de un modelo de Ollama");
    expect(message).toContain("GENERATOR_REVIEWER_MODEL: falta: el nombre de un modelo de Ollama");
  });
});
