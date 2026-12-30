import { Logger } from "@nestjs/common";
import { findRepoRoot } from "../catalog/catalog-files.js";
import { EMBEDDING_MODEL, fetchModel, modelsDir } from "./model-files.js";

const logger = new Logger("Modelos");

/**
 * pnpm models:fetch: descarga el modelo de embeddings en su versión fija y comprueba la huella de
 * cada archivo (specs/rag.md, «Embeddings»). Se lanza una vez al preparar el entorno.
 */
async function main(): Promise<void> {
  const dir = modelsDir(findRepoRoot());
  logger.log(`${EMBEDDING_MODEL.repo} (${EMBEDDING_MODEL.revision.slice(0, 8)}) en ${dir}`);
  await fetchModel(EMBEDDING_MODEL, dir, { log: (message) => logger.log(message) });
  logger.log("Modelo listo, con todas las huellas comprobadas.");
}

main().catch((error: unknown) => {
  logger.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
