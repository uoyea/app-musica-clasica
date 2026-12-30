import { describe, expect, it } from "vitest";
import { FakeEmbeddingProvider, cosineSimilarity } from "./index.js";

describe("FakeEmbeddingProvider", () => {
  const fake = new FakeEmbeddingProvider();

  it("da vectores normalizados de las dimensiones indicadas", async () => {
    const [vector] = await fake.embedPassages(["La forma sonata"]);
    expect(vector).toHaveLength(384);
    expect(cosineSimilarity(vector!, vector!)).toBeCloseTo(1, 6);
  });

  it("es determinista y parece más lo que comparte palabras", async () => {
    const query = await fake.embedQuery("forma sonata del primer movimiento");
    const [form, premiere] = await fake.embedPassages([
      "El primer movimiento tiene forma sonata",
      "Se estrenó en Viena en 1808",
    ]);
    expect(await fake.embedQuery("forma sonata del primer movimiento")).toEqual(query);
    expect(cosineSimilarity(query, form!)).toBeGreaterThan(cosineSimilarity(query, premiere!));
  });

  it("cuenta un token por palabra, más los dos del prefijo", async () => {
    expect(await fake.countPassageTokens("uno dos tres")).toBe(5);
  });

  it("dice qué modelo es y su límite", () => {
    expect(fake.model).toBe("fake-embedding");
    expect(fake.maxTokens).toBe(512);
    expect(new FakeEmbeddingProvider({ maxTokens: 20 }).maxTokens).toBe(20);
  });

  it("guarda cuántos textos ha calculado", async () => {
    const counting = new FakeEmbeddingProvider();
    await counting.embedPassages(["a", "b"]);
    await counting.embedQuery("c");
    expect(counting.embedded).toBe(3);
  });

  it("un texto sin palabras da un vector de ceros, sin dividir entre cero", async () => {
    const [vector] = await fake.embedPassages(["  "]);
    expect(vector!.every((x) => x === 0)).toBe(true);
  });
});
