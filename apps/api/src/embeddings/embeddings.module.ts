import { Global, Logger, Module } from "@nestjs/common";
import { findRepoRoot } from "../catalog/catalog-files.js";
import { EMBEDDING_MODEL, modelFilesPresent, modelsDir } from "./model-files.js";
import { TransformersEmbeddingProvider } from "./transformers-embedding.provider.js";

export const EMBEDDING_PROVIDER = Symbol("EMBEDDING_PROVIDER");

/**
 * El modelo de embeddings de la API. Si falta, la API arranca igual y lo que necesita fuentes falla
 * como «no disponible» (decidido con el autor el 2026-12-29).
 */
@Global()
@Module({
  providers: [
    {
      provide: EMBEDDING_PROVIDER,
      useFactory: () => {
        const dir = modelsDir(findRepoRoot());
        if (!modelFilesPresent(EMBEDDING_MODEL, dir)) {
          new Logger("Embeddings").warn(
            "Falta el modelo de embeddings: las fuentes no estarán disponibles hasta lanzar pnpm models:fetch",
          );
        }
        return new TransformersEmbeddingProvider(dir);
      },
    },
  ],
  exports: [EMBEDDING_PROVIDER],
})
export class EmbeddingsModule {}
