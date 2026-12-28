import { z } from "zod";
import {
  CATALOG_LIMITS,
  type ComposerMatch,
  type CopyPortrait,
  CopyPortraitSchema,
  type OpenOpusWork,
  type PortraitDecision,
} from "./catalog.schemas.js";
import { type CopyResult, buildCopy, tooManyDiscarded } from "./copy-builder.js";
import { CatalogHttpError, CatalogTooLargeError } from "./polite-http.js";
import {
  imageFormat,
  licenseUrl,
  needsReview,
  plainText,
  portraitFile,
  portraitLicense,
} from "./portraits.js";
import type { OpenOpusClient, Rejected, WikimediaClient } from "./sources.js";
import { type ComposerInfo, fetchComposerInfo, fetchWorks } from "./wikidata-catalog.js";

/**
 * catalog:refresh sin tocar el disco: descarga todo, baja los retratos y arma la copia. Si algo
 * falla por la red, lanza el error y no devuelve nada, así la copia anterior no cambia.
 */

export interface RefreshInputs {
  openOpus: Pick<OpenOpusClient, "composers" | "works">;
  wikimedia: Pick<WikimediaClient, "sparql" | "imageInfo" | "download">;
  matches: ComposerMatch[];
  extras: Array<{ wikidataId: string; name: string }>;
  decisions: PortraitDecision[];
  now?: () => Date;
  onProgress?: (message: string) => void;
}

export interface RefreshResult {
  built: CopyResult;
  /** Los archivos de los retratos, por su nombre en la copia («Q1339.png»). */
  portraitFiles: Map<string, Uint8Array>;
  /** Lo descartado en Open Opus, en Wikidata y en la copia, y los retratos descartados. */
  discarded: Rejected[];
  portraitsDiscarded: Rejected[];
  /** Avisos que no impiden guardar, como compositores que faltan por revisar en la lista. */
  warnings: string[];
}

/** Errores de un retrato que lo descartan a él solo. Cualquier otro para la renovación. */
const isPortraitProblem = (error: unknown) =>
  error instanceof CatalogTooLargeError ||
  (error instanceof CatalogHttpError && (error.status === 404 || error.status === 410));

const maxYear = (years: number[]) => (years.length === 0 ? null : Math.max(...years));

export async function refreshCatalog(inputs: RefreshInputs): Promise<RefreshResult> {
  const progress = inputs.onProgress ?? (() => {});
  const downloadedAt = (inputs.now ?? (() => new Date()))();
  const discarded: Rejected[] = [];
  const warnings: string[] = [];

  // 1. Open Opus: los compositores y las obras de cada uno.
  const composers = await inputs.openOpus.composers();
  discarded.push(...composers.rejected);
  const openOpusWorks = new Map<string, OpenOpusWork[]>();
  let rejectedWorks = 0;
  for (const [index, composer] of composers.valid.entries()) {
    const works = await inputs.openOpus.works(composer.id);
    openOpusWorks.set(composer.id, works.valid);
    discarded.push(...works.rejected);
    rejectedWorks += works.rejected.length;
    if ((index + 1) % 20 === 0 || index + 1 === composers.valid.length) {
      progress(`Open Opus: obras de ${index + 1} de ${composers.valid.length} compositores`);
    }
  }

  // 2. La lista revisada. Uno que no está o está por revisar entra sin enlazar.
  const matchById = new Map(inputs.matches.map((entry) => [entry.openOpusId, entry]));
  for (const composer of composers.valid) {
    const entry = matchById.get(composer.id);
    if (entry === undefined) {
      warnings.push(
        `${composer.complete_name} (Open Opus ${composer.id}) no está en la lista revisada: ` +
          "entra sin enlazar. Lanza catalog:match-composers para añadirlo.",
      );
    } else if (entry.status === "PENDING") {
      warnings.push(
        `${entry.name} (Open Opus ${composer.id}) está por revisar: entra sin enlazar.`,
      );
    }
  }
  const deathYearOf = new Map<string, number | null>();
  for (const composer of composers.valid) {
    const id = matchById.get(composer.id)?.wikidataId;
    if (id) deathYearOf.set(id, composer.death);
  }
  const wikidataIds = [
    ...new Set([...deathYearOf.keys(), ...inputs.extras.map((extra) => extra.wikidataId)]),
  ];

  // 3. Wikidata: los datos de cada compositor y sus obras.
  progress(`Wikidata: datos de ${wikidataIds.length} compositores`);
  const composerInfo = await fetchComposerInfo(inputs.wikimedia, wikidataIds);
  const wikidataWorks = await fetchWorks(inputs.wikimedia, wikidataIds, (done, total) =>
    progress(`Wikidata: obras de ${done} de ${total} compositores`),
  );
  for (const extra of inputs.extras) {
    const years = composerInfo.get(extra.wikidataId)?.deathYears ?? [];
    deathYearOf.set(extra.wikidataId, maxYear(years));
  }

  // 4. Commons: los retratos.
  const portraits = await downloadPortraits({
    wikimedia: inputs.wikimedia,
    composerInfo,
    deathYearOf,
    decisions: inputs.decisions,
    progress,
  });

  // 5. La copia.
  const built = buildCopy({
    openOpusComposers: composers.valid,
    openOpusWorks,
    matches: inputs.matches,
    extras: inputs.extras,
    composerInfo,
    wikidataWorks,
    portraits: portraits.byComposer,
    downloadedAt,
  });
  discarded.push(...built.discarded);
  const discardedWorks = built.discardedWorks + rejectedWorks;
  if (tooManyDiscarded(built.copy.works.length, discardedWorks)) {
    throw new TooManyDiscardedError(discardedWorks, built.copy.works.length, discarded);
  }
  return {
    built,
    portraitFiles: portraits.files,
    discarded,
    portraitsDiscarded: portraits.discarded,
    warnings,
  };
}

export class TooManyDiscardedError extends Error {
  constructor(
    readonly discardedWorks: number,
    readonly keptWorks: number,
    readonly discarded: Rejected[],
  ) {
    super(
      `Se descartan ${discardedWorks} obras de ${discardedWorks + keptWorks}, más del 1 %: ` +
        "no se guarda nada. Puede que haya cambiado el formato de alguna fuente.",
    );
    this.name = "TooManyDiscardedError";
  }
}

async function downloadPortraits(options: {
  wikimedia: Pick<WikimediaClient, "imageInfo" | "download">;
  composerInfo: Map<string, ComposerInfo>;
  deathYearOf: Map<string, number | null>;
  decisions: PortraitDecision[];
  progress: (message: string) => void;
}) {
  const decisionOf = new Map(options.decisions.map((entry) => [entry.wikidataId, entry]));
  const wanted = new Map<string, string>();
  for (const id of options.deathYearOf.keys()) {
    const file = portraitFile(options.composerInfo.get(id)?.image ?? null, decisionOf.get(id));
    if (file !== null) wanted.set(id, file);
  }

  options.progress(`Commons: información de ${wanted.size} retratos`);
  const images = await options.wikimedia.imageInfo([...new Set(wanted.values())]);
  const byComposer = new Map<string, CopyPortrait>();
  const files = new Map<string, Uint8Array>();
  const discarded: Rejected[] = [];
  let done = 0;
  for (const [id, commonsFile] of wanted) {
    const item = `Retrato de ${id} (${commonsFile})`;
    const discard = (reason: string) => discarded.push({ item, reason });
    done += 1;
    if (done % 25 === 0 || done === wanted.size) {
      options.progress(`Commons: ${done} de ${wanted.size} retratos`);
    }

    const image = images.get(commonsFile) ?? null;
    if (image === null) {
      discard("No está en Commons");
      continue;
    }
    const license = portraitLicense(image.license);
    if (license === null) {
      discard(
        `Licencia que no permite el uso comercial, o sin licencia: ${image.licenseName ?? image.license ?? "ninguna"}`,
      );
      continue;
    }
    let bytes: Uint8Array;
    try {
      bytes = await options.wikimedia.download(image.downloadUrl, CATALOG_LIMITS.portraitBytes);
    } catch (error) {
      if (!isPortraitProblem(error)) throw error;
      discard(error instanceof CatalogTooLargeError ? "Pasa de 1 MB" : (error as Error).message);
      continue;
    }
    const format = imageFormat(bytes);
    if (format === null) {
      discard("El archivo no es una imagen JPEG, PNG ni WebP");
      continue;
    }
    const portrait = CopyPortraitSchema.safeParse({
      file: `${id}.${format}`,
      commonsFile,
      author: plainText(image.artist),
      license,
      licenseName: plainText(image.licenseName) ?? license,
      licenseUrl: licenseUrl(image.licenseUrl),
      sourceUrl: image.sourceUrl,
      needsReview: needsReview(license, options.deathYearOf.get(id) ?? null),
    });
    if (!portrait.success) {
      discard(z.prettifyError(portrait.error));
      continue;
    }
    byComposer.set(id, portrait.data);
    files.set(portrait.data.file, bytes);
  }
  return { byComposer, files, discarded };
}
