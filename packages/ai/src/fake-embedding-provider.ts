import { type EmbeddingProvider, EmbeddingUnavailableError } from "./embedding-provider.js";

export interface FakeEmbeddingOptions {
  model?: string;
  dimensions?: number;
  maxTokens?: number;
  /** Como si faltara el modelo. */
  unavailable?: boolean;
}

/** Lo que cuenta el falso por el prefijo («passage: »). */
const PREFIX_TOKENS = 2;

/**
 * Embeddings para tests, sin modelo: cada palabra suma en una posición fija del vector. Así dos
 * textos que comparten palabras se parecen, de forma determinista. Cuenta un token por palabra.
 */
export class FakeEmbeddingProvider implements EmbeddingProvider {
  readonly model: string;
  readonly dimensions: number;
  readonly maxTokens: number;
  /** Cuántos textos ha calculado: para comprobar que no se repite trabajo. */
  embedded = 0;
  readonly #unavailable: boolean;

  constructor(options: FakeEmbeddingOptions = {}) {
    this.model = options.model ?? "fake-embedding";
    this.dimensions = options.dimensions ?? 384;
    this.maxTokens = options.maxTokens ?? 512;
    this.#unavailable = options.unavailable ?? false;
  }

  async countPassageTokens(text: string): Promise<number> {
    this.#check();
    return words(text).length + PREFIX_TOKENS;
  }

  async embedPassages(texts: readonly string[]): Promise<number[][]> {
    this.#check();
    this.embedded += texts.length;
    return texts.map((text) => this.#vector(text));
  }

  async embedQuery(text: string): Promise<number[]> {
    this.#check();
    this.embedded++;
    return this.#vector(text);
  }

  #check(): void {
    if (this.#unavailable) throw new EmbeddingUnavailableError("falso sin modelo");
  }

  #vector(text: string): number[] {
    const vector = new Array<number>(this.dimensions).fill(0);
    for (const word of words(text.toLowerCase())) {
      vector[hash(word) % this.dimensions]! += 1;
    }
    const norm = Math.sqrt(vector.reduce((sum, x) => sum + x * x, 0));
    return norm === 0 ? vector : vector.map((x) => x / norm);
  }
}

function words(text: string): string[] {
  return text.split(/\s+/).filter((word) => word !== "");
}

/** FNV-1a: reparte bien y no depende de nada. */
function hash(word: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < word.length; i++) {
    h ^= word.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
