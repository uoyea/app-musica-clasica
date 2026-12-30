import "reflect-metadata";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { findRepoRoot } from "../../catalog/catalog-files.js";
import { runCommand } from "../../catalog/cli.js";
import { validateEnv } from "../../config/env.js";
import { EMBEDDING_MODEL, modelFilesPresent, modelsDir } from "../../embeddings/model-files.js";
import { PrismaModule } from "../../prisma/prisma.module.js";
import { SourcesModule } from "../sources.module.js";
import {
  describeProblem,
  libraryDir,
  logger,
  readLibraryIndex,
  readLibraryTexts,
} from "./library-files.js";
import { type LibraryProblem, checkLibrary } from "./library-index.js";
import { LibraryImportService, LibraryRejectedError } from "./library-import.service.js";

/** Lo justo: la configuración validada, la base de datos y el modelo, sin servidor HTTP. */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: "../../.env", validate: validateEnv }),
    PrismaModule,
    SourcesModule,
  ],
})
class SourcesImportCliModule {}

function reject(problems: readonly LibraryProblem[]): never {
  for (const problem of problems) logger.error(describeProblem(problem));
  throw new Error(`El índice tiene ${problems.length} problemas: no se ha cargado nada.`);
}

/**
 * pnpm sources:import (specs/rag-parte-2.md, «Importación»): comprueba el índice del manual y los
 * libros, y carga las partes asignadas con sus fragmentos y embeddings. Se puede repetir sin
 * duplicar nada. No sale a internet: lee los textos de data/sources.
 */
runCommand(async () => {
  const root = findRepoRoot();
  const dir = libraryDir(root);
  const index = await readLibraryIndex(dir);
  const texts = await readLibraryTexts(dir, index);
  const { problems, parts, unassigned } = checkLibrary(index, texts, {
    year: new Date().getUTCFullYear(),
  });
  if (problems.length > 0) reject(problems);

  if (!modelFilesPresent(EMBEDDING_MODEL, modelsDir(root))) {
    throw new Error("Falta el modelo de embeddings: lanza pnpm models:fetch.");
  }
  const app = await NestFactory.createApplicationContext(SourcesImportCliModule, {
    logger: ["error", "warn", "log"],
  });
  try {
    const start = performance.now();
    const result = await app
      .get(LibraryImportService)
      .importParts(parts)
      .catch((error: unknown) => {
        if (error instanceof LibraryRejectedError) reject(error.problems);
        throw error;
      });
    const seconds = ((performance.now() - start) / 1000).toFixed(1);
    logger.log(
      `${result.loaded} partes cargadas y ${result.unchanged} sin cambios en ${seconds} s. ` +
        `${unassigned} partes sin asignar no se cargan.`,
    );
  } finally {
    await app.close();
  }
});
