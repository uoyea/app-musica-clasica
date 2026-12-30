import { z } from "zod";
import {
  CATALOG_LIMITS,
  type CatalogCopy,
  type ComposerMatch,
  type CopyComposer,
  CopyComposerSchema,
  type CopyPortrait,
  type CopyWork,
  CopyWorkSchema,
  OPEN_OPUS_EPOCHS,
  OPEN_OPUS_GENRES,
  type OpenOpusComposer,
  type OpenOpusWork,
} from "./catalog.schemas.js";
import type { Rejected } from "./sources.js";
import { translateTitle } from "./title-rules.js";
import type { ComposerInfo, WorkInfo } from "./wikidata-catalog.js";
import { linkWorks } from "./work-linking.js";

/**
 * Arma la copia con lo descargado (specs/precarga-catalogo.md). No hace peticiones: recibe todo
 * ya bajado, para poder probarla entera sin red.
 */

export interface CopyInputs {
  openOpusComposers: OpenOpusComposer[];
  /** Las obras de cada compositor de Open Opus, por su id. */
  openOpusWorks: Map<string, OpenOpusWork[]>;
  matches: ComposerMatch[];
  extras: Array<{ wikidataId: string; name: string }>;
  composerInfo: Map<string, ComposerInfo>;
  /** Las obras de Wikidata de cada compositor enlazado, por su id de Wikidata. */
  wikidataWorks: Map<string, WorkInfo[]>;
  /** El retrato ya descargado de cada compositor, por su id de Wikidata. */
  portraits: Map<string, CopyPortrait>;
  downloadedAt: Date;
}

export interface CopyResult {
  copy: Omit<CatalogCopy, "composers" | "works"> & { composers: CopyComposer[]; works: CopyWork[] };
  discarded: Rejected[];
  /** Cuántos de los descartes son obras: para la regla del 1 %. */
  discardedWorks: number;
  stats: {
    linkedWorks: number;
    /** Obras de Wikidata de la lista propia que ya estaban enlazadas con una de Open Opus. */
    alreadyLinked: number;
    titles: Record<"WIKIDATA" | "RULES" | "ORIGINAL", { es: number; ca: number }>;
  };
}

type TitleSource = "WIKIDATA" | "RULES" | "ORIGINAL";

const fits = (text: string | null | undefined, max: number): text is string =>
  typeof text === "string" && text.trim() !== "" && text.trim().length <= max;

/** El título en un idioma: las reglas, Wikidata si está enlazada y, si no, el original. */
export function chooseTitle(
  original: string,
  ruled: string | undefined,
  fromWikidata: string | null,
): { title: string; source: TitleSource } {
  if (fits(ruled, CATALOG_LIMITS.title)) return { title: ruled, source: "RULES" };
  if (fits(fromWikidata, CATALOG_LIMITS.title)) {
    return { title: fromWikidata.trim(), source: "WIKIDATA" };
  }
  return { title: original, source: "ORIGINAL" };
}

/** Sus nombres en todos los idiomas: Wikidata escribe a veces el compositor transliterado. */
function composerNames(name: string, info: ComposerInfo | undefined): string[] {
  return [name, info?.labelEn, info?.labelEs, info?.labelCa].filter(
    (text): text is string => typeof text === "string",
  );
}

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const words = (text: string) =>
  fold(text)
    .split(/[\s.-]+/)
    .filter((word) => word.length > 1);

/**
 * Quita un paréntesis final que solo lleva el nombre del compositor, con el que Wikidata
 * distingue obras con el mismo nombre: «Simfonia núm. 6 (Beethoven)» → «Simfonia núm. 6».
 */
export function withoutComposerSuffix(label: string, composerNames: string[]): string {
  const match = /^(.*\S)\s*\(([^()]+)\)$/u.exec(label.trim());
  if (match === null) return label;
  const known = new Set(composerNames.flatMap(words));
  const inside = words(match[2]!);
  return inside.length > 0 && inside.every((word) => known.has(word)) ? match[1]! : label;
}

function firstYear(years: number[]): number | null {
  return years.length === 0 ? null : Math.min(...years);
}

export function buildCopy(inputs: CopyInputs): CopyResult {
  const discarded: Rejected[] = [];
  let discardedWorks = 0;
  const composers: CopyComposer[] = [];
  const works: CopyWork[] = [];
  const usedWorkIds = new Set<string>();
  const stats: CopyResult["stats"] = {
    linkedWorks: 0,
    alreadyLinked: 0,
    titles: {
      WIKIDATA: { es: 0, ca: 0 },
      RULES: { es: 0, ca: 0 },
      ORIGINAL: { es: 0, ca: 0 },
    },
  };

  const keep = <T>(schema: z.ZodType<T>, value: unknown, label: string, into: T[]): boolean => {
    const parsed = schema.safeParse(value);
    if (parsed.success) into.push(parsed.data);
    else discarded.push({ item: label, reason: z.prettifyError(parsed.error) });
    return parsed.success;
  };

  const addWork = (work: CopyWork, label: string) => {
    if (keep(CopyWorkSchema, work, label, works)) {
      if (work.wikidataId !== null) usedWorkIds.add(work.wikidataId);
      if (work.openOpusId !== null && work.wikidataId !== null) stats.linkedWorks += 1;
      stats.titles[work.titleEsSource as TitleSource].es += 1;
      stats.titles[work.titleCaSource as TitleSource].ca += 1;
    } else {
      discardedWorks += 1;
    }
  };
  /** Las obras de Open Opus, antes de comprobar que no hay dos enlazadas con la misma. */
  const drafts: Array<{
    work: CopyWork;
    label: string;
    source: OpenOpusWork;
    composerId: string;
    names: string[];
  }> = [];

  // Compositores de Open Opus, con su enlace de la lista revisada.
  const linkOf = new Map(
    inputs.matches
      .filter((entry) => entry.wikidataId !== null)
      .map((entry) => [entry.openOpusId, entry.wikidataId!]),
  );
  for (const composer of inputs.openOpusComposers) {
    const wikidataId = linkOf.get(composer.id) ?? null;
    const info = wikidataId === null ? undefined : inputs.composerInfo.get(wikidataId);
    const name = composer.complete_name;
    const label = `Compositor ${name} (Open Opus ${composer.id})`;
    const added = keep(
      CopyComposerSchema,
      {
        openOpusId: composer.id,
        wikidataId,
        name,
        nameEs: fits(info?.labelEs, CATALOG_LIMITS.name) ? info.labelEs : name,
        nameCa: fits(info?.labelCa, CATALOG_LIMITS.name) ? info.labelCa : name,
        birthYear: composer.birth,
        deathYear: composer.death,
        epoch: OPEN_OPUS_EPOCHS[composer.epoch] ?? null,
        portrait: wikidataId === null ? null : (inputs.portraits.get(wikidataId) ?? null),
      },
      label,
      composers,
    );
    if (!added) continue;

    const ownWorks = inputs.openOpusWorks.get(composer.id) ?? [];
    const candidates = wikidataId === null ? [] : (inputs.wikidataWorks.get(wikidataId) ?? []);
    const links = linkWorks(
      ownWorks.map((work) => ({ openOpusId: work.id, title: work.title })),
      candidates,
    );
    const byId = new Map(candidates.map((work) => [work.wikidataId, work]));
    const names = composerNames(name, info);
    for (const work of ownWorks) {
      const linked = links.get(work.id) ?? null;
      drafts.push({
        work: openOpusWork(
          work,
          composer.id,
          linked === null ? undefined : byId.get(linked),
          names,
        ),
        label: `Obra «${work.title}» (Open Opus ${work.id})`,
        source: work,
        composerId: composer.id,
        names,
      });
    }
  }

  // Dos obras de Open Opus de distintos compositores que apuntan a la misma: ninguna se enlaza.
  const uses = new Map<string, number>();
  for (const { work } of drafts) {
    if (work.wikidataId !== null) uses.set(work.wikidataId, (uses.get(work.wikidataId) ?? 0) + 1);
  }
  for (const draft of drafts) {
    const target = draft.work.wikidataId;
    const work =
      target !== null && uses.get(target)! > 1
        ? openOpusWork(draft.source, draft.composerId, undefined, draft.names)
        : draft.work;
    addWork(work, draft.label);
  }

  // La lista propia: el compositor y todas sus obras salen de Wikidata.
  for (const extra of inputs.extras) {
    const info = inputs.composerInfo.get(extra.wikidataId);
    const name = fits(info?.labelEn, CATALOG_LIMITS.name) ? info.labelEn : extra.name;
    const added = keep(
      CopyComposerSchema,
      {
        openOpusId: null,
        wikidataId: extra.wikidataId,
        name,
        nameEs: fits(info?.labelEs, CATALOG_LIMITS.name) ? info.labelEs : name,
        nameCa: fits(info?.labelCa, CATALOG_LIMITS.name) ? info.labelCa : name,
        birthYear: firstYear(info?.birthYears ?? []),
        deathYear: firstYear(info?.deathYears ?? []),
        epoch: null,
        portrait: inputs.portraits.get(extra.wikidataId) ?? null,
      },
      `Compositor ${extra.name} (${extra.wikidataId})`,
      composers,
    );
    if (!added) continue;
    for (const work of inputs.wikidataWorks.get(extra.wikidataId) ?? []) {
      // Ya está, enlazada con una obra de Open Opus o en otro compositor de la lista propia.
      if (usedWorkIds.has(work.wikidataId)) {
        stats.alreadyLinked += 1;
        continue;
      }
      const names = composerNames(extra.name, info);
      const clean = (text: string | null) =>
        text === null ? null : withoutComposerSuffix(text, names);
      const original = [work.labelEn, work.labelEs, work.labelCa]
        .map(clean)
        .find((text) => fits(text, CATALOG_LIMITS.title));
      const label = `Obra ${work.wikidataId} de ${extra.name}`;
      if (original === undefined) {
        discarded.push({ item: label, reason: "No tiene nombre en inglés, castellano ni catalán" });
        discardedWorks += 1;
        continue;
      }
      const ruled = translateTitle(original);
      const es = chooseTitle(original, ruled?.es, clean(work.labelEs));
      const ca = chooseTitle(original, ruled?.ca, clean(work.labelCa));
      addWork(
        {
          openOpusId: null,
          wikidataId: work.wikidataId,
          composer: { wikidataId: extra.wikidataId },
          title: original.trim(),
          subtitle: null,
          titleEs: es.title,
          titleEsSource: es.source,
          titleCa: ca.title,
          titleCaSource: ca.source,
          genre: null,
          isFeatured: false,
          instrumentation: work.instrumentation,
        },
        label,
      );
    }
  }

  return {
    copy: { version: 1, downloadedAt: inputs.downloadedAt.toISOString(), composers, works },
    discarded,
    discardedWorks,
    stats,
  };
}

function openOpusWork(
  work: OpenOpusWork,
  composerId: string,
  wikidata: WorkInfo | undefined,
  composerNames: string[],
): CopyWork {
  const ruled = translateTitle(work.title);
  const clean = (text: string | null | undefined) =>
    text == null ? null : withoutComposerSuffix(text, composerNames);
  const es = chooseTitle(work.title, ruled?.es, clean(wikidata?.labelEs));
  const ca = chooseTitle(work.title, ruled?.ca, clean(wikidata?.labelCa));
  return {
    openOpusId: work.id,
    wikidataId: wikidata?.wikidataId ?? null,
    composer: { openOpusId: composerId },
    title: work.title,
    subtitle: work.subtitle === "" ? null : work.subtitle,
    titleEs: es.title,
    titleEsSource: es.source,
    titleCa: ca.title,
    titleCaSource: ca.source,
    genre: OPEN_OPUS_GENRES[work.genre] ?? null,
    isFeatured: work.popular || work.recommended,
    instrumentation: wikidata?.instrumentation ?? [],
  };
}

/** Si se descarta más del 1 % de las obras, no se guarda nada: el formato habrá cambiado. */
export function tooManyDiscarded(kept: number, discarded: number): boolean {
  const total = kept + discarded;
  return total > 0 && discarded / total > CATALOG_LIMITS.maxDiscardedRatio;
}
