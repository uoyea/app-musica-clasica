import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { type CatalogCopy, CatalogCopySchema } from "./catalog.schemas.js";

/**
 * La copia en el repositorio: data/catalog/copy/catalog.json y los retratos en
 * data/catalog/copy/portraits. La escriben catalog:refresh y la lee catalog:import.
 */

export const COPY_FILE = "catalog.json";
export const PORTRAITS_DIR = "portraits";

/** Un compositor o una obra por línea: en git, cada cambio se ve en su línea. */
export function toCopyFile(copy: CatalogCopy): string {
  const list = (items: unknown[]) =>
    items.length === 0 ? "[]" : `[\n${items.map((item) => JSON.stringify(item)).join(",\n")}\n]`;
  return (
    `{\n"version": ${copy.version},\n"downloadedAt": ${JSON.stringify(copy.downloadedAt)},\n` +
    `"composers": ${list(copy.composers)},\n"works": ${list(copy.works)}\n}\n`
  );
}

/**
 * Escribe la copia entera en una carpeta nueva y solo al final la cambia por la anterior. Si algo
 * falla antes, la anterior sigue como estaba.
 */
export async function writeCopy(
  copyDir: string,
  copy: CatalogCopy,
  portraits: Map<string, Uint8Array>,
): Promise<void> {
  const fresh = `${copyDir}.${process.pid}.tmp`;
  const old = `${copyDir}.${process.pid}.old`;
  await rm(fresh, { recursive: true, force: true });
  try {
    await mkdir(join(fresh, PORTRAITS_DIR), { recursive: true });
    await writeFile(join(fresh, COPY_FILE), toCopyFile(copy));
    for (const [file, bytes] of portraits) {
      if (!/^Q[1-9]\d{0,11}\.(jpg|png|webp)$/.test(file)) {
        throw new Error(`Nombre de retrato no válido: ${file}`);
      }
      await writeFile(join(fresh, PORTRAITS_DIR, file), bytes);
    }
  } catch (error) {
    await rm(fresh, { recursive: true, force: true });
    throw error;
  }

  const hadCopy = existsSync(copyDir);
  if (hadCopy) await rename(copyDir, old);
  try {
    await rename(fresh, copyDir);
  } catch (error) {
    if (hadCopy) await rename(old, copyDir);
    await rm(fresh, { recursive: true, force: true });
    throw error;
  }
  if (hadCopy) await rm(old, { recursive: true, force: true });
}

/** Lee la copia por fuera. Los compositores y las obras se validan uno a uno al usarlos. */
export async function readCopy(copyDir: string): Promise<CatalogCopy | null> {
  const path = join(copyDir, COPY_FILE);
  if (!existsSync(path)) return null;
  let json: unknown;
  try {
    json = JSON.parse(await readFile(path, "utf8"));
  } catch {
    throw new Error(`${path} no es JSON válido`);
  }
  const parsed = CatalogCopySchema.safeParse(json);
  if (!parsed.success) throw new Error(`${path} no es válida:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

export interface Changes {
  added: number;
  updated: number;
  unchanged: number;
  /** Los que estaban en la copia anterior y ya no. */
  removed: string[];
}

/** Cada compositor y cada obra se reconoce por su id de Open Opus o, si no tiene, el de Wikidata. */
export function itemKey(item: unknown): string | null {
  if (typeof item !== "object" || item === null) return null;
  const { openOpusId, wikidataId } = item as Record<string, unknown>;
  if (typeof openOpusId === "string") return `openopus:${openOpusId}`;
  if (typeof wikidataId === "string") return `wikidata:${wikidataId}`;
  return null;
}

/** Qué cambia de una copia a otra, para el resumen. */
export function compareItems(previous: unknown[], next: unknown[]): Changes {
  const before = new Map<string, string>();
  for (const item of previous) {
    const key = itemKey(item);
    if (key !== null) before.set(key, JSON.stringify(item));
  }
  const changes: Changes = { added: 0, updated: 0, unchanged: 0, removed: [] };
  const seen = new Set<string>();
  for (const item of next) {
    const key = itemKey(item);
    if (key === null) continue;
    seen.add(key);
    const old = before.get(key);
    if (old === undefined) changes.added += 1;
    else if (old === JSON.stringify(item)) changes.unchanged += 1;
    else changes.updated += 1;
  }
  changes.removed = [...before.keys()].filter((key) => !seen.has(key));
  return changes;
}
