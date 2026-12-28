import "reflect-metadata";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { validateEnv } from "../config/env.js";
import { PrismaModule } from "../prisma/prisma.module.js";
import { catalogPaths } from "./catalog-files.js";
import { CatalogImportError, CatalogImportService } from "./catalog-import.service.js";
import { PortraitDecisionListSchema } from "./catalog.schemas.js";
import { CatalogModule } from "./catalog.module.js";
import { logger, readJsonFile, runCommand } from "./cli.js";
import { readCopy } from "./copy-store.js";
import type { Rejected } from "./sources.js";

/** Lo justo para la carga: la configuración validada y la base de datos, sin servidor HTTP. */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: "../../.env", validate: validateEnv }),
    PrismaModule,
    CatalogModule,
  ],
})
class CatalogImportCliModule {}

/** pnpm catalog:import (specs/precarga-catalogo.md). No se conecta a internet. */
runCommand(async () => {
  const paths = catalogPaths();
  const copy = await readCopy(paths.copy);
  if (copy === null) throw new Error(`No hay copia en ${paths.copy}: lanza catalog:refresh.`);
  const decisions = await readJsonFile(paths.portraitDecisions, PortraitDecisionListSchema, []);

  const app = await NestFactory.createApplicationContext(CatalogImportCliModule, {
    logger: ["error", "warn", "log"],
  });
  try {
    const report = await app.get(CatalogImportService).importCopy(copy, decisions);
    const counts = (label: string, c: typeof report.works) =>
      `${label}: añadidos ${c.added}, actualizados ${c.updated}, sin cambios ${c.unchanged}`;
    logger.log(`Copia del ${copy.downloadedAt} cargada.`);
    logger.log(counts("Compositores", report.composers));
    logger.log(counts("Obras", report.works));
    for (const name of report.notInCopy.composers) {
      logger.warn(`Compositor que ya no está en la copia (se queda): ${name}`);
    }
    for (const title of report.notInCopy.works) {
      logger.warn(`Obra que ya no está en la copia (se queda): ${title}`);
    }
    if (report.pendingPortraits.length > 0) {
      logger.warn(
        `${report.pendingPortraits.length} retratos pendientes de aprobar en ${paths.portraitDecisions}:`,
      );
      for (const name of report.pendingPortraits) logger.warn(`    ${name}`);
    }
    logDiscarded(report.discarded);
  } catch (error) {
    if (error instanceof CatalogImportError) logDiscarded(error.discarded);
    throw error;
  } finally {
    await app.close();
  }
});

function logDiscarded(list: Rejected[]): void {
  for (const { item, reason } of list) logger.warn(`Descartado: ${item}: ${reason}`);
}
