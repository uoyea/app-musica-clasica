import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Env } from "../config/env.js";
import { EmbeddingsModule } from "../embeddings/embeddings.module.js";
import { CatalogEmbeddingService } from "./catalog-embedding.service.js";
import { LibraryImportService } from "./library/library-import.service.js";
import { SourcesService, WIKIMEDIA_API } from "./sources.service.js";
import { WikimediaClient } from "./wikimedia-client.js";

/** Sin endpoints: lo usan las fichas y las previas (specs/rag.md). */
@Module({
  imports: [EmbeddingsModule],
  providers: [
    {
      provide: WIKIMEDIA_API,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new WikimediaClient({ contact: config.get("EXTERNAL_API_CONTACT", { infer: true }) }),
    },
    SourcesService,
    CatalogEmbeddingService,
    LibraryImportService,
  ],
  exports: [SourcesService, CatalogEmbeddingService, LibraryImportService],
})
export class SourcesModule {}
