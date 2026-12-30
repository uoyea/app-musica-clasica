import { FakeEmbeddingProvider } from "@music/ai";
import { describe, expect, it } from "vitest";
import { chunkSections } from "./chunker.js";

/** El falso cuenta una palabra por token, más 2 del prefijo: con 12 tokens caben 10 palabras. */
const embeddings = new FakeEmbeddingProvider({ maxTokens: 12 });
const words = (n: number, word = "nota") => Array.from({ length: n }, () => word).join(" ");

describe("chunkSections", () => {
  it("junta párrafos seguidos de la misma sección mientras caben, y numera las posiciones", async () => {
    const fragments = await chunkSections(
      [
        { section: "", paragraphs: [`${words(4)}.`, `${words(4)}.`, `${words(4)}.`] },
        { section: "Historia", paragraphs: [`${words(3)}.`] },
      ],
      embeddings,
    );

    expect(fragments).toEqual([
      { section: "", position: 0, text: `${words(4)}.\n\n${words(4)}.` },
      { section: "", position: 1, text: `${words(4)}.` },
      { section: "Historia", position: 2, text: `${words(3)}.` },
    ]);
  });

  it("nunca junta párrafos de secciones distintas", async () => {
    const fragments = await chunkSections(
      [
        { section: "A", paragraphs: ["Uno."] },
        { section: "B", paragraphs: ["Dos."] },
      ],
      embeddings,
    );
    expect(fragments.map((f) => f.text)).toEqual(["Uno.", "Dos."]);
  });

  it("un párrafo más largo que el límite se divide entre frases, sin cortarlas", async () => {
    const sentences = [`${words(6, "Ana")}.`, `${words(6, "Bea")}?`, `${words(2, "Carla")}!`];
    const fragments = await chunkSections(
      [{ section: "", paragraphs: [sentences.join(" ")] }],
      embeddings,
    );

    expect(fragments.map((f) => f.text)).toEqual([sentences[0], `${sentences[1]} ${sentences[2]}`]);
    for (const fragment of fragments) {
      expect(await embeddings.countPassageTokens(fragment.text)).toBeLessThanOrEqual(12);
    }
  });

  it("no corta en las abreviaturas de los números", async () => {
    const text = "La Sinfonía n.º 5, op. 67, es famosa. Se estrenó en 1808.";
    const fragments = await chunkSections(
      [{ section: "", paragraphs: [text] }],
      new FakeEmbeddingProvider({ maxTokens: 10 }),
    );
    expect(fragments.map((f) => f.text)).toEqual([
      "La Sinfonía n.º 5, op. 67, es famosa.",
      "Se estrenó en 1808.",
    ]);
  });

  it("una sola frase más larga que el límite se parte por palabras, para no pasarse nunca", async () => {
    const fragments = await chunkSections(
      [{ section: "", paragraphs: [`${words(25)}.`] }],
      embeddings,
    );

    expect(fragments.length).toBe(3);
    expect(fragments.map((f) => f.text).join(" ")).toBe(`${words(25)}.`);
    for (const fragment of fragments) {
      expect(await embeddings.countPassageTokens(fragment.text)).toBeLessThanOrEqual(12);
    }
  });
});
