import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Logger } from "@nestjs/common";
import { z } from "zod";
import { findRepoRoot } from "../../catalog/catalog-files.js";
import {
  type LibraryIndex,
  LibraryIndexSchema,
  type LibraryProblem,
  type LibraryProblemCode,
  textPath,
} from "./library-index.js";

/** Ayudas comunes de pnpm sources:fetch y pnpm sources:import. */

export const logger = new Logger("Fuentes");

/** `data/sources`: el índice y los textos. */
export const libraryDir = (root: string = findRepoRoot()) => join(root, "data", "sources");

export async function readLibraryIndex(dir: string): Promise<LibraryIndex> {
  const path = join(dir, "index.json");
  if (!existsSync(path)) throw new Error(`Falta el índice: ${path}`);
  const parsed = LibraryIndexSchema.safeParse(JSON.parse(await readFile(path, "utf8")));
  if (!parsed.success) throw new Error(`${path} no es válido:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

/** Los textos ya descargados del índice, por su ruta. Los que faltan, no están. */
export async function readLibraryTexts(
  dir: string,
  index: LibraryIndex,
): Promise<Map<string, string>> {
  const texts = new Map<string, string>();
  for (const title of index.titles) {
    for (const file of title.files) {
      const path = textPath(title, file);
      const full = join(dir, path);
      if (existsSync(full)) texts.set(path, await readFile(full, "utf8"));
    }
  }
  return texts;
}

const MESSAGES: Record<LibraryProblemCode, string> = {
  DUPLICATE_ID: "id repetido",
  LICENSE_NOT_ALLOWED: "licencia no permitida",
  MISSING_DEATH_YEAR: "sin año de muerte",
  NOT_PUBLIC_DOMAIN: "no han pasado 80 años completos desde su muerte",
  MISSING_FILE: "falta el texto: lanza pnpm sources:fetch",
  PART_START_NOT_FOUND: "el principio de la parte no está en el texto",
  PART_START_REPEATED: "el principio de la parte está más de una vez",
  PART_OUT_OF_ORDER: "las partes no van en el orden del texto",
  PART_SKIP_NOT_FOUND: "un párrafo que se salta no está en la parte",
  HASH_MISMATCH: "la huella no coincide; la del texto es",
  TITLE_TOO_LONG: "el título o el autor pasan de 300 caracteres",
  UNKNOWN_WORK: "la obra no está en el catálogo",
  UNKNOWN_COMPOSER: "el compositor no está en el catálogo",
};

/** Un problema del índice, en castellano, para el comando. */
export const describeProblem = ({ code, at, detail }: LibraryProblem) =>
  `${at}: ${MESSAGES[code]}${detail === undefined ? "" : ` (${detail})`}`;
