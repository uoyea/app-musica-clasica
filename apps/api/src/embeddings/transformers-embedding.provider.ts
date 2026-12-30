import { type EmbeddingProvider, EmbeddingUnavailableError } from "@music/ai";
import { EMBEDDING_MODEL, modelFilesPresent } from "./model-files.js";

/** Lo que pide el modelo e5 delante de cada texto. */
const PASSAGE = "passage: ";
const QUERY = "query: ";
/** Cuántos textos se calculan de una vez: más gasta más memoria. */
const BATCH = 16;

type Extractor = (
  texts: string[],
  options: { pooling: "mean"; normalize: boolean },
) => Promise<{ tolist(): number[][] }>;
interface Tokenizer {
  encode(text: string): number[];
}

/**
 * `multilingual-e5-small` con Transformers.js, dentro de la propia API: los textos no salen del
 * servidor (specs/rag.md, «Embeddings»). Carga el modelo solo de la carpeta local, la primera vez
 * que hace falta, y nunca lo descarga: sin él, lanza `EmbeddingUnavailableError`.
 */
export class TransformersEmbeddingProvider implements EmbeddingProvider {
  readonly model = `${EMBEDDING_MODEL.repo}@${EMBEDDING_MODEL.revision}`;
  readonly dimensions = 384;
  readonly maxTokens = 512;
  #loading: Promise<{ extractor: Extractor; tokenizer: Tokenizer }> | undefined;

  constructor(private readonly dir: string) {}

  async countPassageTokens(text: string): Promise<number> {
    const { tokenizer } = await this.#load();
    return tokenizer.encode(`${PASSAGE}${text}`).length;
  }

  async embedPassages(texts: readonly string[]): Promise<number[][]> {
    const { extractor } = await this.#load();
    const vectors: number[][] = [];
    for (let i = 0; i < texts.length; i += BATCH) {
      const batch = texts.slice(i, i + BATCH).map((text) => `${PASSAGE}${text}`);
      const output = await extractor(batch, { pooling: "mean", normalize: true });
      vectors.push(...output.tolist());
    }
    return vectors;
  }

  async embedQuery(text: string): Promise<number[]> {
    const { extractor } = await this.#load();
    const output = await extractor([`${QUERY}${text}`], { pooling: "mean", normalize: true });
    return output.tolist()[0]!;
  }

  #load(): Promise<{ extractor: Extractor; tokenizer: Tokenizer }> {
    this.#loading ??= this.#doLoad().catch((error: unknown) => {
      // Si falla, el siguiente intento vuelve a probar: puede que ya se haya descargado.
      this.#loading = undefined;
      throw error;
    });
    return this.#loading;
  }

  async #doLoad(): Promise<{ extractor: Extractor; tokenizer: Tokenizer }> {
    if (!modelFilesPresent(EMBEDDING_MODEL, this.dir)) {
      throw new EmbeddingUnavailableError("falta el modelo: lanza pnpm models:fetch");
    }
    try {
      const transformers = await import("@huggingface/transformers");
      transformers.env.allowRemoteModels = false;
      transformers.env.allowLocalModels = true;
      transformers.env.localModelPath = `${this.dir}/`;
      const extractor = await transformers.pipeline("feature-extraction", EMBEDDING_MODEL.repo, {
        dtype: "fp32",
      });
      return {
        extractor: extractor as unknown as Extractor,
        tokenizer: extractor.tokenizer as unknown as Tokenizer,
      };
    } catch (error) {
      throw new EmbeddingUnavailableError(
        `no se pudo cargar el modelo: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
