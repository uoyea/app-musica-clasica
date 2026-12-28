import { catalogPaths } from "./catalog-files.js";
import {
  ComposerMatchListSchema,
  ExtraComposerListSchema,
  PortraitDecisionListSchema,
} from "./catalog.schemas.js";
import { loadRootEnv, logger, networkContact, readJsonFile, runCommand } from "./cli.js";
import { type Changes, compareItems, readCopy, writeCopy } from "./copy-store.js";
import { TooManyDiscardedError, refreshCatalog } from "./refresh.js";
import { OpenOpusClient, type Rejected, WikimediaClient } from "./sources.js";

/** pnpm catalog:refresh (specs/precarga-catalogo.md). */
runCommand(async () => {
  loadRootEnv();
  const contact = networkContact();
  const paths = catalogPaths();
  const matches = await readJsonFile(paths.composerMatches, ComposerMatchListSchema, []);
  if (matches.length === 0) {
    throw new Error(
      `Falta la lista revisada (${paths.composerMatches}): lanza catalog:match-composers.`,
    );
  }
  const extras = await readJsonFile(paths.extraComposers, ExtraComposerListSchema, []);
  const decisions = await readJsonFile(paths.portraitDecisions, PortraitDecisionListSchema, []);
  const previous = await readCopy(paths.copy);

  let result;
  try {
    result = await refreshCatalog({
      openOpus: OpenOpusClient.create(contact),
      wikimedia: WikimediaClient.create(contact),
      matches,
      extras,
      decisions,
      onProgress: (message) => logger.log(message),
    });
  } catch (error) {
    if (error instanceof TooManyDiscardedError) logDiscarded("Descartado", error.discarded);
    throw error;
  }
  const { copy } = result.built;
  await writeCopy(paths.copy, copy, result.portraitFiles);

  const describe = (label: string, changes: Changes, total: number) =>
    `${label}: ${total} (añadidos ${changes.added}, actualizados ${changes.updated}, ` +
    `sin cambios ${changes.unchanged}, ya no están ${changes.removed.length})`;
  const composerChanges = compareItems(previous?.composers ?? [], copy.composers);
  const workChanges = compareItems(previous?.works ?? [], copy.works);
  const { stats } = result.built;
  const review = copy.composers.filter((composer) => composer.portrait?.needsReview).length;

  logger.log(`Copia guardada en ${paths.copy}`);
  logger.log(describe("Compositores", composerChanges, copy.composers.length));
  logger.log(describe("Obras", workChanges, copy.works.length));
  logger.log(
    `Obras de Open Opus enlazadas con Wikidata: ${stats.linkedWorks}. ` +
      `Destacadas: ${copy.works.filter((work) => work.isFeatured).length}.`,
  );
  for (const [source, count] of Object.entries(stats.titles)) {
    logger.log(`Títulos de ${source}: ${count.es} en castellano y ${count.ca} en catalán`);
  }
  logger.log(
    `Retratos: ${result.portraitFiles.size} (${review} por revisar en ${paths.portraitDecisions}), ` +
      `${result.portraitsDiscarded.length} descartados`,
  );
  for (const key of [...composerChanges.removed, ...workChanges.removed]) {
    logger.warn(`Ya no está en las fuentes: ${key}`);
  }
  for (const warning of result.warnings) logger.warn(warning);
  logDiscarded("Retrato descartado", result.portraitsDiscarded);
  logDiscarded("Descartado", result.discarded);
});

function logDiscarded(label: string, list: Rejected[]): void {
  for (const { item, reason } of list) logger.warn(`${label}: ${item}: ${reason}`);
}
