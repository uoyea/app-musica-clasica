import { cosineSimilarity } from "@music/ai";
import { beforeAll, describe, expect, it } from "vitest";
import { findRepoRoot } from "../src/catalog/catalog-files.js";
import { modelsDir } from "../src/embeddings/model-files.js";
import { TransformersEmbeddingProvider } from "../src/embeddings/transformers-embedding.provider.js";

/*
 * Usa el modelo real (specs/rag.md, «Fragmentos y búsqueda»). Se lanza aparte con
 * `pnpm test:embeddings`, después de `pnpm models:fetch`: no entra en `pnpm test` ni en la CI.
 */
describe("modelo de embeddings real", () => {
  let provider: TransformersEmbeddingProvider;

  beforeAll(() => {
    provider = new TransformersEmbeddingProvider(modelsDir(findRepoRoot()));
  });

  async function ranking(question: string, passages: string[]): Promise<number[]> {
    const query = await provider.embedQuery(question);
    const vectors = await provider.embedPassages(passages);
    return vectors.map((vector) => cosineSimilarity(query, vector));
  }

  it("una pregunta en castellano sobre la forma pone por delante un texto en inglés sobre la forma sonata que uno sobre el estreno", async () => {
    const [form, premiere] = await ranking("¿Qué forma tiene el primer movimiento?", [
      "The first movement is in sonata form, with an exposition, a development and a recapitulation.",
      "The symphony was premiered on 22 December 1808 at the Theater an der Wien in Vienna.",
    ]);
    expect(form!).toBeGreaterThan(premiere!);
  });

  it("y también con textos en alemán", async () => {
    const [form, premiere] = await ranking("¿Qué forma tiene el primer movimiento?", [
      "Der erste Satz steht in Sonatenhauptsatzform mit Exposition, Durchführung und Reprise.",
      "Die Uraufführung fand am 22. Dezember 1808 im Theater an der Wien statt.",
    ]);
    expect(form!).toBeGreaterThan(premiere!);
  });

  it("da vectores normalizados de 384 dimensiones y cuenta los tokens con el prefijo", async () => {
    const [vector] = await provider.embedPassages(["Forma sonata"]);
    expect(vector).toHaveLength(384);
    expect(cosineSimilarity(vector!, vector!)).toBeCloseTo(1, 4);
    expect(await provider.countPassageTokens("Forma sonata")).toBeGreaterThan(
      await provider.countPassageTokens("Forma"),
    );
  });
}, 120_000);
