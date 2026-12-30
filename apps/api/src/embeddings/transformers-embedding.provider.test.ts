import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EmbeddingUnavailableError } from "@music/ai";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EMBEDDING_MODEL } from "./model-files.js";
import { TransformersEmbeddingProvider } from "./transformers-embedding.provider.js";

describe("TransformersEmbeddingProvider", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "sin-modelo-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("dice qué modelo y versión es, sus dimensiones y su límite", () => {
    const provider = new TransformersEmbeddingProvider(dir);
    expect(provider.model).toBe(`intfloat/multilingual-e5-small@${EMBEDDING_MODEL.revision}`);
    expect(provider.dimensions).toBe(384);
    expect(provider.maxTokens).toBe(512);
  });

  it("sin los archivos del modelo, no está disponible y no intenta descargarlos", async () => {
    const provider = new TransformersEmbeddingProvider(dir);
    await expect(provider.embedQuery("hola")).rejects.toThrow(EmbeddingUnavailableError);
    await expect(provider.embedPassages(["hola"])).rejects.toThrow("pnpm models:fetch");
    await expect(provider.countPassageTokens("hola")).rejects.toThrow(EmbeddingUnavailableError);
  });
});
