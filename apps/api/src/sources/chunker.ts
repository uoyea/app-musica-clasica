import type { EmbeddingProvider } from "@music/ai";
import type { ArticleSection } from "./article-text.js";

export interface Chunk {
  section: string;
  /** Su orden dentro del documento, desde 0. */
  position: number;
  text: string;
}

/**
 * Fin de frase: un punto, interrogación o exclamación seguido de espacio y de una mayúscula (o de
 * los signos que abren en castellano). Así no se corta en «n.º 5» ni en «op. 67».
 */
const SENTENCE_END = /(?<=[.!?…])\s+(?=[¿¡"«“(]?\p{Lu})/u;

type Counter = Pick<EmbeddingProvider, "countPassageTokens" | "maxTokens">;

/**
 * Parte las secciones en fragmentos (specs/rag.md, «Fragmentos»): uno o varios párrafos seguidos
 * de la misma sección, sin cortar frases y sin pasar del límite del modelo, contando el prefijo.
 * Una frase que no cabe sola se parte por palabras: el límite del modelo no se pasa nunca.
 */
export async function chunkSections(
  sections: readonly ArticleSection[],
  counter: Counter,
): Promise<Chunk[]> {
  const fits = async (text: string) =>
    (await counter.countPassageTokens(text)) <= counter.maxTokens;
  const chunks: Chunk[] = [];
  const push = (section: string, text: string) =>
    chunks.push({ section, position: chunks.length, text });

  for (const { section, paragraphs } of sections) {
    let current = "";
    for (const paragraph of paragraphs) {
      const joined = current === "" ? paragraph : `${current}\n\n${paragraph}`;
      if (await fits(joined)) {
        current = joined;
        continue;
      }
      if (current !== "") push(section, current);
      current = "";
      if (await fits(paragraph)) {
        current = paragraph;
        continue;
      }
      // Un párrafo que no cabe: se agrupan sus frases.
      for (const piece of await splitLong(paragraph, fits)) push(section, piece);
    }
    if (current !== "") push(section, current);
  }
  return chunks;
}

async function splitLong(
  paragraph: string,
  fits: (text: string) => Promise<boolean>,
): Promise<string[]> {
  const pieces: string[] = [];
  let current = "";
  for (const sentence of paragraph.split(SENTENCE_END)) {
    const joined = current === "" ? sentence : `${current} ${sentence}`;
    if (await fits(joined)) {
      current = joined;
      continue;
    }
    if (current !== "") pieces.push(current);
    current = "";
    if (await fits(sentence)) {
      current = sentence;
      continue;
    }
    pieces.push(...(await splitWords(sentence, fits)));
  }
  if (current !== "") pieces.push(current);
  return pieces;
}

async function splitWords(
  sentence: string,
  fits: (text: string) => Promise<boolean>,
): Promise<string[]> {
  const pieces: string[] = [];
  let current = "";
  for (const word of sentence.split(/\s+/)) {
    const joined = current === "" ? word : `${current} ${word}`;
    if (current !== "" && !(await fits(joined))) {
      pieces.push(current);
      current = word;
    } else {
      current = joined;
    }
  }
  if (current !== "") pieces.push(current);
  return pieces;
}
