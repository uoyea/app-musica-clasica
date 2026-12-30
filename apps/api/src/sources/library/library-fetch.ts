import { z } from "zod";
import { gutenbergText, libretextsText, wikisourceText } from "./library-html.js";
import { type LibraryFile, type LibraryIndex, textPath } from "./library-index.js";

/** Lo que la descarga necesita de la red: así los tests usan una versión falsa. */
export interface LibraryHttp {
  getText(url: URL): Promise<string>;
  getJson(url: URL): Promise<unknown>;
}

export interface FetchedText {
  path: string;
  text: string;
  status: "NEW" | "CHANGED" | "UNCHANGED";
}

const WIKISOURCE_API = "https://en.wikisource.org/w/api.php";

const ParseSchema = z.union([
  z.object({ parse: z.object({ title: z.string(), text: z.string() }) }),
  z.object({ error: z.object({ code: z.string() }) }),
]);

/** El título de una página de Wikisource a partir de su dirección: «/wiki/A_B/C» es «A B/C». */
function wikisourceTitle(url: URL): string {
  if (!url.pathname.startsWith("/wiki/")) throw new Error(`No es una página de Wikisource: ${url}`);
  return decodeURIComponent(url.pathname.slice("/wiki/".length)).replaceAll("_", " ");
}

/**
 * Un artículo del Grove en Wikisource. TextExtracts devuelve vacíos los artículos hechos con
 * páginas escaneadas, así que se lee el HTML de su API (action=parse) y se limpia.
 */
async function wikisourcePage(file: LibraryFile, http: LibraryHttp): Promise<string> {
  const api = new URL(WIKISOURCE_API);
  api.search = new URLSearchParams({
    action: "parse",
    prop: "text",
    page: wikisourceTitle(new URL(file.url)),
    format: "json",
    formatversion: "2",
  }).toString();
  const parsed = ParseSchema.safeParse(await http.getJson(api));
  if (!parsed.success) throw new Error(`Respuesta inesperada de Wikisource para ${file.url}`);
  if ("error" in parsed.data) throw new Error(`La página no está en Wikisource: ${file.url}`);
  try {
    return wikisourceText(parsed.data.parse.text);
  } catch (error) {
    throw new Error(`${file.url}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function download(file: LibraryFile, http: LibraryHttp): Promise<string> {
  switch (file.format) {
    case "GUTENBERG":
      return gutenbergText(await http.getText(new URL(file.url)));
    case "LIBRETEXTS":
      return libretextsText(await http.getText(new URL(file.url)));
    case "WIKISOURCE":
      return wikisourcePage(file, http);
  }
}

/**
 * Descarga y limpia cada archivo del índice (specs/rag-parte-2.md, «Descarga»), y dice cuáles son
 * nuevos o han cambiado respecto a los que ya hay. No escribe nada: lo hace el comando.
 */
export async function fetchLibrary(
  index: LibraryIndex,
  http: LibraryHttp,
  existing: ReadonlyMap<string, string>,
): Promise<FetchedText[]> {
  const fetched: FetchedText[] = [];
  for (const title of index.titles) {
    for (const file of title.files) {
      const path = textPath(title, file);
      const text = await download(file, http);
      const previous = existing.get(path);
      // El archivo guardado lleva un salto de línea final.
      const status =
        previous === undefined ? "NEW" : previous.trimEnd() === text ? "UNCHANGED" : "CHANGED";
      fetched.push({ path, text, status });
    }
  }
  return fetched;
}
