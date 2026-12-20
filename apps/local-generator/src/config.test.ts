import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.js";

const validEnv = { API_URL: "http://localhost:3001", OLLAMA_URL: "http://localhost:11434" };

describe("loadConfig", () => {
  it("lee las direcciones de la API y de Ollama", () => {
    expect(loadConfig(validEnv)).toEqual(validEnv);
  });

  it("indica qué variable falta", () => {
    expect(() => loadConfig({ API_URL: validEnv.API_URL })).toThrow("OLLAMA_URL");
  });
});
