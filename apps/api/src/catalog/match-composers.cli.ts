import { catalogPaths, toJsonFile, writeFileAtomic } from "./catalog-files.js";
import { ComposerMatchListSchema } from "./catalog.schemas.js";
import { loadRootEnv, logger, networkContact, readJsonFile, runCommand } from "./cli.js";
import { matchComposers } from "./composer-matching.js";
import { OpenOpusClient, WikimediaClient } from "./sources.js";

/** pnpm catalog:match-composers (specs/precarga-catalogo.md). */
runCommand(async () => {
  loadRootEnv();
  const contact = networkContact();
  const paths = catalogPaths();
  const existing = await readJsonFile(paths.composerMatches, ComposerMatchListSchema, []);

  const report = await matchComposers({
    openOpus: OpenOpusClient.create(contact),
    wikimedia: WikimediaClient.create(contact),
    existing,
  });
  await writeFileAtomic(paths.composerMatches, toJsonFile(report.list));

  const matched = report.added.filter((entry) => entry.status === "MATCHED").length;
  logger.log(
    `Lista guardada en ${paths.composerMatches}: ${report.list.length} compositores. ` +
      `Nuevos: ${report.added.length} (${matched} enlazados solos, ${report.pending.length} por revisar). ` +
      `Sin cambios: ${existing.length}.`,
  );
  for (const { entry, hints } of report.pending) {
    logger.warn(
      `Por revisar: ${entry.name} (Open Opus ${entry.openOpusId}, ${entry.birthYear ?? "?"}–${entry.deathYear ?? ""})`,
    );
    for (const hint of hints) {
      logger.warn(`    ${hint.id === null ? "" : `${hint.id}: `}${hint.text}`);
    }
  }
  for (const entry of report.missing) {
    logger.warn(
      `Ya no está en Open Opus, pero se queda en la lista: ${entry.name} (${entry.openOpusId})`,
    );
  }
  for (const rejected of report.rejected) {
    logger.warn(`Descartado de Open Opus: ${rejected.item}: ${rejected.reason}`);
  }
});
