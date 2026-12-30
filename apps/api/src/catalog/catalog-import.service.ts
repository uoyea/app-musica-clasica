import { Injectable } from "@nestjs/common";
import { z } from "zod";
import type { Prisma } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import {
  type CatalogCopy,
  type CopyComposer,
  CopyComposerSchema,
  type CopyWork,
  CopyWorkSchema,
  type PortraitDecision,
} from "./catalog.schemas.js";
import { tooManyDiscarded } from "./copy-builder.js";
import {
  composerSearchNames,
  newShortCode,
  type SearchNameData,
  workSearchNames,
} from "../search/search-names.js";
import { syncWorkFacets } from "../facets/work-facets.js";
import { portraitUsable } from "./portraits.js";
import type { Rejected } from "./sources.js";

/**
 * catalog:import (specs/precarga-catalogo.md): guarda la copia en PostgreSQL, sin internet.
 * Todo o nada, en una transacción. Nunca borra y nunca pisa un título corregido por un Admin.
 */

export interface Counts {
  added: number;
  updated: number;
  unchanged: number;
}

export interface ImportReport {
  composers: Counts;
  works: Counts;
  /** Lo que está en la base de datos y ya no en la copia: se queda, pero se avisa. */
  notInCopy: { composers: string[]; works: string[] };
  /** Compositores con un retrato que falta aprobar en la lista de retratos. */
  pendingPortraits: string[];
  discarded: Rejected[];
}

export class CatalogImportError extends Error {
  constructor(
    message: string,
    readonly discarded: Rejected[] = [],
  ) {
    super(message);
    this.name = "CatalogImportError";
  }
}

const TRANSACTION_TIMEOUT_MS = 10 * 60_000;
const CREATE_BATCH = 5000;

interface SourceIds {
  openOpusId: string | null;
  wikidataId: string | null;
}

const keysOf = (item: SourceIds) => [
  ...(item.openOpusId === null ? [] : [`openopus:${item.openOpusId}`]),
  ...(item.wikidataId === null ? [] : [`wikidata:${item.wikidataId}`]),
];
const describeIds = (item: SourceIds) => keysOf(item).join(", ");

/** Las filas que ya están, para buscarlas por cualquiera de sus dos ids. */
class ExistingRows<T extends SourceIds & { id: string }> {
  readonly #byKey = new Map<string, T>();
  readonly matched = new Set<string>();

  constructor(readonly rows: T[]) {
    for (const row of rows) for (const key of keysOf(row)) this.#byKey.set(key, row);
  }

  /**
   * La fila de este elemento: primero por su id de Open Opus. Una fila que tiene el mismo id de
   * Wikidata pero otro de Open Opus es otra obra, que se reconoce por el suyo: el enlace pasa de
   * una a otra. Solo hay conflicto si la fila de Wikidata no tiene id de Open Opus.
   */
  find(item: SourceIds): T | undefined {
    const byOpenOpus =
      item.openOpusId === null ? undefined : this.#byKey.get(`openopus:${item.openOpusId}`);
    const byWikidata =
      item.wikidataId === null ? undefined : this.#byKey.get(`wikidata:${item.wikidataId}`);
    const otherByWikidata =
      byWikidata !== undefined &&
      byWikidata.openOpusId !== null &&
      byWikidata.openOpusId !== item.openOpusId;
    if (byOpenOpus && byWikidata && byOpenOpus.id !== byWikidata.id && !otherByWikidata) {
      throw new CatalogImportError(
        `${describeIds(item)} corresponde a dos filas distintas de la base de datos: ` +
          "revisa la lista de compositores o el enlace de la obra.",
      );
    }
    const row = byOpenOpus ?? (otherByWikidata ? undefined : byWikidata);
    if (row !== undefined) this.matched.add(row.id);
    return row;
  }

  notMatched(): T[] {
    return this.rows.filter((row) => !this.matched.has(row.id));
  }
}

/** Los campos que cambian, comparando con lo guardado. */
function changedFields<T extends object>(row: T, data: Partial<T>): Partial<T> {
  const changes: Partial<T> = {};
  for (const key of Object.keys(data) as Array<keyof T>) {
    if (row[key] !== data[key]) changes[key] = data[key];
  }
  return changes;
}

@Injectable()
export class CatalogImportService {
  constructor(private readonly prisma: PrismaService) {}

  async importCopy(copy: CatalogCopy, decisions: PortraitDecision[]): Promise<ImportReport> {
    const { composers, works, discarded } = validate(copy);
    if (tooManyDiscarded(works.length, copy.works.length - works.length)) {
      throw new CatalogImportError(
        `Se descartan ${copy.works.length - works.length} obras de ${copy.works.length}, más del 1 %: ` +
          "no se guarda nada. Puede que la copia tenga un formato distinto.",
        discarded,
      );
    }
    const decisionOf = new Map(decisions.map((entry) => [entry.wikidataId, entry]));

    return this.prisma.$transaction(
      async (tx) => {
        const report: ImportReport = {
          composers: { added: 0, updated: 0, unchanged: 0 },
          works: { added: 0, updated: 0, unchanged: 0 },
          notInCopy: { composers: [], works: [] },
          pendingPortraits: [],
          discarded,
        };

        // Compositores.
        const existingComposers = new ExistingRows(await tx.composer.findMany());
        const composerCodes = new Set(existingComposers.rows.map((row) => row.shortCode));
        const composerIdOf = new Map<string, string>();
        const newComposers: Prisma.ComposerCreateManyInput[] = [];
        const composerUpdates: Array<{
          id: string;
          data: Prisma.ComposerUpdateInput;
          freeWikidata: boolean;
        }> = [];
        for (const composer of composers) {
          const usable =
            composer.portrait === null
              ? null
              : portraitUsable(composer.portrait, decisionOf.get(composer.wikidataId!));
          if (usable === "PENDING")
            report.pendingPortraits.push(`${composer.name} (${describeIds(composer)})`);
          const data = composerData(composer, usable === "USE");
          const row = existingComposers.find(composer);
          if (row === undefined) {
            newComposers.push({ ...data, shortCode: newShortCode(composerCodes) });
            continue;
          }
          for (const key of keysOf(composer)) composerIdOf.set(key, row.id);
          const changes = changedFields(row, data);
          if (Object.keys(changes).length === 0) {
            report.composers.unchanged += 1;
          } else {
            report.composers.updated += 1;
            composerUpdates.push({
              id: row.id,
              data: changes,
              freeWikidata:
                "wikidataId" in changes && row.wikidataId !== null && row.openOpusId !== null,
            });
          }
        }
        await applyUpdates(composerUpdates, (id, data) =>
          tx.composer.update({ where: { id }, data }),
        );
        for (let i = 0; i < newComposers.length; i += CREATE_BATCH) {
          const created = await tx.composer.createManyAndReturn({
            data: newComposers.slice(i, i + CREATE_BATCH),
            select: { id: true, openOpusId: true, wikidataId: true },
          });
          for (const row of created) for (const key of keysOf(row)) composerIdOf.set(key, row.id);
        }
        report.composers.added = newComposers.length;
        report.notInCopy.composers = existingComposers
          .notMatched()
          .map((row) => `${row.name} (${describeIds(row)})`);

        // Obras.
        const existingWorks = new ExistingRows(await tx.work.findMany());
        const workCodes = new Set(existingWorks.rows.map((row) => row.shortCode));
        const newWorks: Prisma.WorkCreateManyInput[] = [];
        const workUpdates: Array<{
          id: string;
          data: Prisma.WorkUncheckedUpdateInput;
          freeWikidata: boolean;
        }> = [];
        for (const work of works) {
          const composerKey =
            "openOpusId" in work.composer
              ? `openopus:${work.composer.openOpusId}`
              : `wikidata:${work.composer.wikidataId}`;
          const composerId = composerIdOf.get(composerKey)!;
          const row = existingWorks.find(work);
          const full = workData(work, composerId);
          if (row === undefined) {
            newWorks.push({ ...full, shortCode: newShortCode(workCodes) });
            continue;
          }
          const data: Partial<typeof full> = { ...full };
          // Una corrección de un Admin se queda (spec, «Títulos y nombres»).
          if (row.titleEsSource === "MANUAL") {
            delete data.titleEs;
            delete data.titleEsSource;
          }
          if (row.titleCaSource === "MANUAL") {
            delete data.titleCa;
            delete data.titleCaSource;
          }
          const changes = changedFields(row, data);
          if (Object.keys(changes).length === 0) {
            report.works.unchanged += 1;
          } else {
            report.works.updated += 1;
            workUpdates.push({
              id: row.id,
              data: changes,
              freeWikidata:
                "wikidataId" in changes && row.wikidataId !== null && row.openOpusId !== null,
            });
          }
        }
        await applyUpdates(workUpdates, (id, data) => tx.work.update({ where: { id }, data }));
        for (let i = 0; i < newWorks.length; i += CREATE_BATCH) {
          await tx.work.createMany({ data: newWorks.slice(i, i + CREATE_BATCH) });
        }
        report.works.added = newWorks.length;
        report.notInCopy.works = existingWorks
          .notMatched()
          .map((row) => `${row.title} (${describeIds(row)})`);

        // Las facetas (specs/facetas.md), de todas las obras de la copia.
        const savedWorks = new ExistingRows(
          await tx.work.findMany({ select: { id: true, openOpusId: true, wikidataId: true } }),
        );
        await syncWorkFacets(
          tx,
          works.map((work) => ({
            id: savedWorks.find(work)!.id,
            title: work.title,
            instrumentation: work.instrumentation,
          })),
        );

        // Los nombres de la búsqueda (F-02): de lo que ha cambiado y de lo que aún no los tiene.
        await rebuildSearchNames(
          tx,
          composerUpdates.map((entry) => entry.id),
          workUpdates.map((entry) => entry.id),
        );
        return report;
      },
      { timeout: TRANSACTION_TIMEOUT_MS, maxWait: 10_000 },
    );
  }
}

/**
 * Si un id de Wikidata pasa de una fila a otra, primero se libera en la que lo tenía: si no, la
 * restricción de único fallaría a mitad. Solo se liberan los de filas que tienen id de Open Opus,
 * que siguen identificadas por él.
 */
async function applyUpdates<D extends { wikidataId?: unknown }>(
  updates: Array<{ id: string; data: D; freeWikidata: boolean }>,
  update: (id: string, data: D) => Promise<unknown>,
): Promise<void> {
  for (const entry of updates) {
    if (entry.freeWikidata) await update(entry.id, { wikidataId: null } as D);
  }
  for (const entry of updates) await update(entry.id, entry.data);
}

function composerData(composer: CopyComposer, withPortrait: boolean) {
  const portrait = withPortrait ? composer.portrait : null;
  return {
    openOpusId: composer.openOpusId,
    wikidataId: composer.wikidataId,
    name: composer.name,
    nameEs: composer.nameEs,
    nameCa: composer.nameCa,
    birthYear: composer.birthYear,
    deathYear: composer.deathYear,
    epoch: composer.epoch,
    portraitFile: portrait?.file ?? null,
    portraitAuthor: portrait?.author ?? null,
    portraitLicense: portrait?.license ?? null,
    portraitLicenseUrl: portrait?.licenseUrl ?? null,
    portraitSourceUrl: portrait?.sourceUrl ?? null,
  } satisfies Omit<Prisma.ComposerCreateManyInput, "shortCode">;
}

function workData(work: CopyWork, composerId: string) {
  return {
    composerId,
    openOpusId: work.openOpusId,
    wikidataId: work.wikidataId,
    title: work.title,
    subtitle: work.subtitle,
    titleEs: work.titleEs,
    titleEsSource: work.titleEsSource,
    titleCa: work.titleCa,
    titleCaSource: work.titleCaSource,
    genre: work.genre,
    isFeatured: work.isFeatured,
  } satisfies Omit<Prisma.WorkCreateManyInput, "shortCode">;
}

type Transaction = Parameters<Parameters<PrismaService["$transaction"]>[0]>[0];

const chunks = <T>(items: T[], size = CREATE_BATCH): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  );

/** Rehace los nombres de búsqueda de los cambiados y de los que no tienen ninguno (los nuevos). */
async function rebuildSearchNames(
  tx: Transaction,
  updatedComposers: string[],
  updatedWorks: string[],
): Promise<void> {
  const missingComposers = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT c.id FROM composers c
    WHERE NOT EXISTS (SELECT 1 FROM search_names s WHERE s.composer_id = c.id)`;
  const composerIds = [...new Set([...updatedComposers, ...missingComposers.map((row) => row.id)])];
  for (const ids of chunks(composerIds)) {
    await tx.searchName.deleteMany({ where: { composerId: { in: ids } } });
    const rows = await tx.composer.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, nameEs: true, nameCa: true },
    });
    await insertNames(
      tx,
      rows.flatMap((row) => owned({ composerId: row.id }, composerSearchNames(row))),
    );
  }

  const missingWorks = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT w.id FROM works w
    WHERE NOT EXISTS (SELECT 1 FROM search_names s WHERE s.work_id = w.id)`;
  const workIds = [...new Set([...updatedWorks, ...missingWorks.map((row) => row.id)])];
  for (const ids of chunks(workIds)) {
    await tx.searchName.deleteMany({ where: { workId: { in: ids } } });
    const rows = await tx.work.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        title: true,
        titleEs: true,
        titleEsSource: true,
        titleCa: true,
        titleCaSource: true,
      },
    });
    await insertNames(
      tx,
      rows.flatMap((row) => owned({ workId: row.id }, workSearchNames(row))),
    );
  }
}

const owned = (owner: { workId: string } | { composerId: string }, names: SearchNameData[]) =>
  names.map((name) => ({ ...owner, ...name }));

async function insertNames(tx: Transaction, names: Prisma.SearchNameCreateManyInput[]) {
  for (const batch of chunks(names)) await tx.searchName.createMany({ data: batch });
}

/** Cada compositor y cada obra, uno a uno: los no válidos se descartan con su motivo. */
function validate(copy: CatalogCopy) {
  const discarded: Rejected[] = [];
  const composers: CopyComposer[] = [];
  const composerKeys = new Set<string>();
  for (const [index, item] of copy.composers.entries()) {
    const parsed = CopyComposerSchema.safeParse(item);
    if (!parsed.success) {
      discarded.push({ item: `Compositor ${index + 1}`, reason: z.prettifyError(parsed.error) });
      continue;
    }
    const keys = keysOf(parsed.data);
    if (keys.some((key) => composerKeys.has(key))) {
      discarded.push({ item: `Compositor ${describeIds(parsed.data)}`, reason: "Está repetido" });
      continue;
    }
    for (const key of keys) composerKeys.add(key);
    composers.push(parsed.data);
  }

  const works: CopyWork[] = [];
  const workKeys = new Set<string>();
  for (const [index, item] of copy.works.entries()) {
    const parsed = CopyWorkSchema.safeParse(item);
    if (!parsed.success) {
      discarded.push({ item: `Obra ${index + 1}`, reason: z.prettifyError(parsed.error) });
      continue;
    }
    const work = parsed.data;
    const composerKey =
      "openOpusId" in work.composer
        ? `openopus:${work.composer.openOpusId}`
        : `wikidata:${work.composer.wikidataId}`;
    const keys = keysOf(work);
    const problem = !composerKeys.has(composerKey)
      ? "Su compositor no está en la copia"
      : keys.some((key) => workKeys.has(key))
        ? "Está repetida"
        : null;
    if (problem !== null) {
      discarded.push({ item: `Obra «${work.title}» (${describeIds(work)})`, reason: problem });
      continue;
    }
    for (const key of keys) workKeys.add(key);
    works.push(work);
  }
  return { composers, works, discarded };
}
