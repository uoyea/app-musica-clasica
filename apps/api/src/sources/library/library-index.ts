import { createHash } from "node:crypto";
import { z } from "zod";

/**
 * El índice del manual y de los libros, `data/sources/index.json` (specs/rag-parte-2.md, «Índice»):
 * qué títulos hay, de dónde salen sus archivos y a qué obra o compositor va cada parte.
 */

/** Los únicos servidores de los que se descargan (specs/rag-parte-2.md, «Descarga»). */
export const LIBRARY_HOSTS = ["www.gutenberg.org", "human.libretexts.org", "en.wikisource.org"];

export const LIBRARY_LICENSES = { TEXTBOOK: "CC BY-SA 4.0", BOOK: "PUBLIC_DOMAIN" } as const;

/** Un libro entra si han pasado 80 años completos desde el año de la muerte (specs/rag.md). */
export const PUBLIC_DOMAIN_YEARS = 80;

const Id = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(80);
const Text = (max: number) => z.string().trim().min(1).max(max);
const LibraryUrl = z
  .url({ protocol: /^https$/, hostname: z.regexes.domain })
  .max(2000)
  .refine((url) => LIBRARY_HOSTS.includes(new URL(url).hostname), {
    message: "Servidor no permitido",
  });

export const PersonSchema = z.strictObject({
  name: Text(150),
  /** Sin año conocido, null: un libro con alguien así no entra. */
  deathYear: z.int().min(1000).max(2100).nullable(),
});
export type Person = z.infer<typeof PersonSchema>;

/** A quién va una parte: una obra (por su id de Open Opus o de Wikidata) o un compositor. */
export const AssignmentSchema = z.union([
  z.strictObject({ work: z.strictObject({ openOpusId: Text(10) }) }),
  z.strictObject({ work: z.strictObject({ wikidataId: z.string().regex(/^Q\d{1,12}$/) }) }),
  z.strictObject({ composer: z.strictObject({ wikidataId: z.string().regex(/^Q\d{1,12}$/) }) }),
]);
export type Assignment = z.infer<typeof AssignmentSchema>;

export const LibraryPartSchema = z.strictObject({
  id: Id,
  title: Text(200),
  /** El principio del párrafo o del título con el que empieza la parte. */
  start: Text(200),
  /** Principios de párrafos que no se cargan, como una cita larga de otro autor. */
  skip: z.array(Text(200)).max(50).default([]),
  /**
   * Huella (SHA-256) del texto de la parte: su `revision_id`. Hace falta en las partes asignadas;
   * si falta o no coincide, la importación la rechaza y dice cuál es.
   */
  sha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
  /** En el Grove, el autor de cada artículo. Si no, los del título. */
  authors: z.array(PersonSchema).min(1).max(10).optional(),
  assignedTo: AssignmentSchema.nullable(),
  /** Para la revisión: por qué es dudosa. La importación no la usa. */
  note: Text(500).optional(),
});
export type LibraryPart = z.infer<typeof LibraryPartSchema>;

export const LibraryFileSchema = z.strictObject({
  id: Id,
  url: LibraryUrl,
  format: z.enum(["GUTENBERG", "LIBRETEXTS", "WIKISOURCE"]),
  parts: z.array(LibraryPartSchema).max(500),
});
export type LibraryFile = z.infer<typeof LibraryFileSchema>;

export const LibraryTitleSchema = z.strictObject({
  id: Id,
  type: z.enum(["TEXTBOOK", "BOOK"]),
  title: Text(200),
  authors: z.array(PersonSchema).min(1).max(10),
  translators: z.array(PersonSchema).max(10).default([]),
  editionYear: z.int().min(1500).max(2100).nullable(),
  /** Se comprueba aparte, para rechazarla con su motivo. */
  license: Text(50),
  language: z.literal("en"),
  url: LibraryUrl,
  files: z.array(LibraryFileSchema).min(1).max(300),
});
export type LibraryTitle = z.infer<typeof LibraryTitleSchema>;

export const LibraryIndexSchema = z.strictObject({
  titles: z.array(LibraryTitleSchema).max(100),
});
export type LibraryIndex = z.infer<typeof LibraryIndexSchema>;

/** Por qué se rechaza el índice. El comando lo explica en castellano. */
export type LibraryProblemCode =
  | "DUPLICATE_ID"
  | "DUPLICATE_TITLE"
  | "LICENSE_NOT_ALLOWED"
  | "MISSING_DEATH_YEAR"
  | "NOT_PUBLIC_DOMAIN"
  | "MISSING_FILE"
  | "PART_START_NOT_FOUND"
  | "PART_SKIP_NOT_FOUND"
  | "HASH_MISMATCH"
  | "TITLE_TOO_LONG"
  | "UNKNOWN_WORK"
  | "UNKNOWN_COMPOSER";

export interface LibraryProblem {
  code: LibraryProblemCode;
  /** Dónde: «título», «título/archivo» o «título/archivo/parte». */
  at: string;
  /** El dato que falla: el nombre de la persona, la licencia o la huella calculada. */
  detail?: string;
}

/** Una parte lista para cargar, con su texto y su documento. */
export interface PreparedPart {
  title: LibraryTitle;
  file: LibraryFile;
  part: LibraryPart;
  /** «libro — parte»: el título del documento. */
  documentTitle: string;
  author: string;
  text: string;
}

/** El archivo de texto de cada archivo del índice: `data/sources/texts/<título>/<archivo>.txt`. */
export const textPath = (title: Pick<LibraryTitle, "id">, file: Pick<LibraryFile, "id">) =>
  `texts/${title.id}/${file.id}.txt`;

/** Lo más largo que admite `source_documents.title` y `author`. */
const MAX_DOCUMENT_TEXT = 300;

/** La huella SHA-256 de un texto, en hexadecimal. */
export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** Los bloques del texto: párrafos y títulos, separados por líneas en blanco. */
const blocksOf = (text: string) =>
  text
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter((block) => block !== "");

/** El texto de un bloque sin las marcas de título (`== Título ==`). */
const plain = (block: string) => block.replace(/^=+\s*(.*?)\s*=+$/, "$1");

/** Si el bloque empieza por `start`: su texto, o el título completo con sus marcas. */
const startsWith = (block: string, start: string) =>
  plain(block).startsWith(start) || block.startsWith(start);

/** Las posiciones de los bloques que empiezan por `start`. */
const matches = (blocks: readonly string[], start: string) =>
  blocks.flatMap((block, index) => (startsWith(block, start) ? [index] : []));

/** Quien no cumple los 80 años completos, o no tiene año de muerte. */
function publicDomainProblems(people: readonly Person[], at: string, year: number) {
  return people.flatMap((person): LibraryProblem[] => {
    if (person.deathYear === null) return [{ code: "MISSING_DEATH_YEAR", at, detail: person.name }];
    if (year < person.deathYear + PUBLIC_DOMAIN_YEARS + 1) {
      return [{ code: "NOT_PUBLIC_DOMAIN", at, detail: person.name }];
    }
    return [];
  });
}

/**
 * Comprueba el índice con los textos ya leídos (specs/rag-parte-2.md, «Importación») y devuelve
 * las partes asignadas, listas para cargar. Si hay algún problema, no devuelve ninguna.
 */
export function checkLibrary(
  index: LibraryIndex,
  texts: ReadonlyMap<string, string>,
  options: { year: number },
): { problems: LibraryProblem[]; parts: PreparedPart[]; unassigned: number } {
  const problems: LibraryProblem[] = [];
  const parts: PreparedPart[] = [];
  let unassigned = 0;
  const titleIds = new Set<string>();
  const documentTitles = new Set<string>();

  for (const title of index.titles) {
    if (titleIds.has(title.id)) problems.push({ code: "DUPLICATE_ID", at: title.id });
    titleIds.add(title.id);

    if (title.license !== LIBRARY_LICENSES[title.type]) {
      problems.push({ code: "LICENSE_NOT_ALLOWED", at: title.id, detail: title.license });
    } else if (title.type === "BOOK") {
      problems.push(
        ...publicDomainProblems([...title.authors, ...title.translators], title.id, options.year),
      );
    }

    const fileIds = new Set<string>();
    const partIds = new Set<string>();
    for (const file of title.files) {
      const fileAt = `${title.id}/${file.id}`;
      if (fileIds.has(file.id)) problems.push({ code: "DUPLICATE_ID", at: fileAt });
      fileIds.add(file.id);
      for (const part of file.parts) {
        const at = `${fileAt}/${part.id}`;
        if (partIds.has(part.id)) problems.push({ code: "DUPLICATE_ID", at });
        partIds.add(part.id);
        if (title.type === "BOOK" && part.authors !== undefined) {
          problems.push(...publicDomainProblems(part.authors, at, options.year));
        }
      }

      const path = textPath(title, file);
      const text = texts.get(path);
      if (text === undefined) {
        problems.push({ code: "MISSING_FILE", at: fileAt, detail: path });
        continue;
      }
      const blocks = blocksOf(text);

      // Cada parte empieza en el primer bloque que coincide después del principio de la anterior.
      // Con un principio que no está, el archivo no se parte.
      const starts: number[] = [];
      for (const part of file.parts) {
        const from = (starts.at(-1) ?? -1) + 1;
        const found = blocks.findIndex((block, i) => i >= from && startsWith(block, part.start));
        if (found === -1) {
          problems.push({ code: "PART_START_NOT_FOUND", at: `${fileAt}/${part.id}` });
          break;
        }
        starts.push(found);
      }
      if (starts.length < file.parts.length) continue;

      file.parts.forEach((part, i) => {
        const at = `${fileAt}/${part.id}`;
        const own = blocks.slice(starts[i], starts[i + 1] ?? blocks.length);
        const missing = part.skip.filter((skip) => matches(own, skip).length === 0);
        for (const skip of missing) {
          problems.push({ code: "PART_SKIP_NOT_FOUND", at, detail: skip });
        }
        const partText = own
          .filter((block) => !part.skip.some((skip) => startsWith(block, skip)))
          .join("\n\n");
        // Una parte sin asignar no se carga: solo marca dónde acaba la anterior.
        if (part.assignedTo === null) {
          unassigned++;
          return;
        }
        const actual = sha256(partText);
        if (actual !== part.sha256) problems.push({ code: "HASH_MISMATCH", at, detail: actual });
        const documentTitle = `${title.title} — ${part.title}`;
        const author = (part.authors ?? title.authors).map((person) => person.name).join("; ");
        if (documentTitle.length > MAX_DOCUMENT_TEXT || author.length > MAX_DOCUMENT_TEXT) {
          problems.push({ code: "TITLE_TOO_LONG", at });
        }
        if (documentTitles.has(documentTitle)) {
          problems.push({ code: "DUPLICATE_TITLE", at, detail: documentTitle });
        }
        documentTitles.add(documentTitle);
        parts.push({ title, file, part, documentTitle, author, text: partText });
      });
    }
  }
  return problems.length === 0
    ? { problems, parts, unassigned }
    : { problems, parts: [], unassigned };
}
