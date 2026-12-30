import { describe, expect, it } from "vitest";
import { checkOllama } from "./ollama-check.js";

const tags = (...names: string[]) =>
  (async () =>
    new Response(JSON.stringify({ models: names.map((name) => ({ name })) }))) as typeof fetch;

describe("comprobación de Ollama (F-22)", () => {
  it("con Ollama y los modelos, no falta nada", async () => {
    expect(
      await checkOllama(
        "http://localhost:11434",
        ["gemma4:12b", "llama3"],
        tags("gemma4:12b", "llama3:latest"),
      ),
    ).toEqual([]);
  });

  it("explica qué modelo falta y cómo descargarlo", async () => {
    expect(
      await checkOllama(
        "http://localhost:11434",
        ["gemma4:12b", "ministral-3:14b"],
        tags("gemma4:12b"),
      ),
    ).toEqual(["Falta el modelo ministral-3:14b. Descárgalo con: ollama pull ministral-3:14b"]);
  });

  it("con Ollama cerrado, lo dice", async () => {
    const closed = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    const [problem] = await checkOllama("http://localhost:11434", ["gemma4:12b"], closed);
    expect(problem).toContain("Ollama no responde");
  });
});
