import "reflect-metadata";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { findRepoRoot } from "../catalog/catalog-files.js";
import { logger, runCommand } from "../catalog/cli.js";
import { validateEnv } from "../config/env.js";
import { EMBEDDING_MODEL, modelFilesPresent, modelsDir } from "../embeddings/model-files.js";
import { PrismaModule } from "../prisma/prisma.module.js";
import { CatalogEmbeddingService } from "./catalog-embedding.service.js";
import { SourcesModule } from "./sources.module.js";

/** Lo justo: la configuración validada, la base de datos y el modelo, sin servidor HTTP. */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: "../../.env", validate: validateEnv }),
    PrismaModule,
    SourcesModule,
  ],
})
class CatalogEmbedCliModule {}

/**
 * pnpm catalog:embed (specs/rag.md, «Embeddings»): el embedding de cada obra del catálogo. Solo
 * calcula lo que falta o ha cambiado; si se corta, se vuelve a lanzar y sigue. No sale a internet.
 */
runCommand(async () => {
  if (!modelFilesPresent(EMBEDDING_MODEL, modelsDir(findRepoRoot()))) {
    throw new Error("Falta el modelo de embeddings: lanza pnpm models:fetch.");
  }
  const app = await NestFactory.createApplicationContext(CatalogEmbedCliModule, {
    logger: ["error", "warn", "log"],
  });
  try {
    const start = performance.now();
    const { embedded } = await app.get(CatalogEmbeddingService).embedPending();
    const seconds = ((performance.now() - start) / 1000).toFixed(1);
    logger.log(`${embedded} obras calculadas en ${seconds} s.`);
  } finally {
    await app.close();
  }
});
