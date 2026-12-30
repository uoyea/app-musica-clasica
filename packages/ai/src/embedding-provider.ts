/**
 * Contrato de los embeddings (specs/rag.md, «Embeddings»): convierten un texto en una lista de
 * números que resume su significado. Cada proveedor pone los prefijos que pide su modelo.
 */
export interface EmbeddingProvider {
  /** El modelo y su versión. Se guarda con cada embedding: nunca se comparan los de dos modelos. */
  readonly model: string;
  readonly dimensions: number;
  /** Lo más largo que admite el modelo, en tokens, contando el prefijo. */
  readonly maxTokens: number;
  /** Los tokens de un texto guardado, con su prefijo. */
  countPassageTokens(text: string): Promise<number>;
  /** Para lo que se guarda: fragmentos y obras del catálogo. */
  embedPassages(texts: readonly string[]): Promise<number[][]>;
  /** Para lo que se busca. */
  embedQuery(text: string): Promise<number[]>;
}

/** El modelo no está preparado (falta `pnpm models:fetch`) o no se puede cargar. */
export class EmbeddingUnavailableError extends Error {
  override readonly name = "EmbeddingUnavailableError";

  constructor(reason: string) {
    super(`Embeddings no disponibles: ${reason}`);
  }
}

/** Producto escalar: con vectores normalizados, es la similitud del coseno. */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += (a[i] ?? 0) * (b[i] ?? 0);
  return sum;
}
