import { z } from "zod";
import {
  type OpenOpusComposer,
  OpenOpusComposerListSchema,
  OpenOpusComposerSchema,
  type OpenOpusWork,
  OpenOpusWorkListSchema,
  OpenOpusWorkSchema,
} from "./catalog.schemas.js";
import { PoliteHttp } from "./polite-http.js";

/**
 * Clientes de las fuentes del catálogo. Validan cada respuesta con Zod. De Open Opus devuelven
 * también lo que no cumple, con su motivo, para que el resumen lo cuente.
 */

const USER_AGENT_NAME = "app-musica-clasica-catalog/1.0";

export function userAgent(contact: string): string {
  return `${USER_AGENT_NAME} (${contact})`;
}

export interface Rejected {
  item: string;
  reason: string;
}

export interface Checked<T> {
  valid: T[];
  rejected: Rejected[];
}

function checkEach<T>(items: unknown[], schema: z.ZodType<T>, label: (item: unknown) => string) {
  const result: Checked<T> = { valid: [], rejected: [] };
  for (const item of items) {
    const parsed = schema.safeParse(item);
    if (parsed.success) result.valid.push(parsed.data);
    else result.rejected.push({ item: label(item), reason: z.prettifyError(parsed.error) });
  }
  return result;
}

const describeItem = (item: unknown) => {
  if (typeof item !== "object" || item === null) return String(item);
  const { id, title, complete_name } = item as Record<string, unknown>;
  return `${String(title ?? complete_name ?? "?")} (id ${String(id ?? "?")})`;
};

// ---------------------------------------------------------------------------------------------
// Open Opus
// ---------------------------------------------------------------------------------------------

export class OpenOpusClient {
  static readonly host = "api.openopus.org";

  constructor(private readonly http: PoliteHttp) {}

  static create(contact: string, fetchImpl?: typeof fetch): OpenOpusClient {
    return new OpenOpusClient(
      new PoliteHttp({
        userAgent: userAgent(contact),
        allowedHosts: [OpenOpusClient.host],
        minIntervalMs: 250,
        ...(fetchImpl && { fetch: fetchImpl }),
      }),
    );
  }

  /** Todos los compositores, con su id. El volcado completo de Open Opus no trae ids. */
  async composers(): Promise<Checked<OpenOpusComposer>> {
    const body = OpenOpusComposerListSchema.parse(
      await this.http.getJson(
        new URL(`https://${OpenOpusClient.host}/composer/list/name/all.json`),
      ),
    );
    return checkEach(body.composers, OpenOpusComposerSchema, describeItem);
  }

  /** Todas las obras de un compositor, con sus ids. */
  async works(composerId: string): Promise<Checked<OpenOpusWork>> {
    const url = new URL(
      `https://${OpenOpusClient.host}/work/list/composer/${encodeURIComponent(composerId)}/genre/all.json`,
    );
    const body = OpenOpusWorkListSchema.parse(await this.http.getJson(url));
    if (body.composer.id !== composerId) {
      throw new Error(`Open Opus devolvió las obras de otro compositor (${body.composer.id})`);
    }
    return checkEach(body.works, OpenOpusWorkSchema, describeItem);
  }
}

// ---------------------------------------------------------------------------------------------
// Wikidata y Commons
// ---------------------------------------------------------------------------------------------

const SparqlValueSchema = z.object({ type: z.string(), value: z.string() });
const SparqlResponseSchema = z.object({
  results: z.object({ bindings: z.array(z.record(z.string(), SparqlValueSchema)) }),
});
export type SparqlRow = Record<string, string>;

const ImageInfoResponseSchema = z.object({
  query: z.object({
    normalized: z.array(z.object({ from: z.string(), to: z.string() })).optional(),
    pages: z.record(
      z.string(),
      z.object({
        title: z.string(),
        imageinfo: z
          .array(
            z.object({
              url: z.string(),
              descriptionurl: z.string(),
              thumburl: z.string().optional(),
              mime: z.string().optional(),
              extmetadata: z.record(z.string(), z.object({ value: z.unknown() })).optional(),
            }),
          )
          .optional(),
      }),
    ),
  }),
});

/** Lo que Commons dice de una imagen: de dónde bajarla y con qué licencia. */
export interface CommonsImage {
  file: string;
  /** La copia de unos 500 píxeles de ancho; si la original es más estrecha, la original. */
  downloadUrl: string;
  /** La página del archivo en Commons. */
  sourceUrl: string;
  /** El campo License: «pd», «cc-by-sa-4.0»... */
  license: string | undefined;
  /** El campo LicenseShortName: «Public domain», «CC BY-SA 4.0»... */
  licenseName: string | undefined;
  licenseUrl: string | undefined;
  /** En HTML, tal como lo da Commons. */
  artist: string | undefined;
}

const IMAGES_PER_REQUEST = 50;
export const PORTRAIT_WIDTH = 500;

const SearchErrorSchema = z.object({ error: z.object({ code: z.string(), info: z.string() }) });
const SearchResponseSchema = z.object({
  search: z.array(
    z.object({ id: z.string(), label: z.string().optional(), description: z.string().optional() }),
  ),
});

export class WikimediaClient {
  static readonly hosts = [
    "query.wikidata.org",
    "www.wikidata.org",
    "commons.wikimedia.org",
    "upload.wikimedia.org",
    // Las copias reducidas de las imágenes.
    "thumb.wikimedia.org",
  ] as const;

  constructor(readonly http: PoliteHttp) {}

  static create(contact: string, fetchImpl?: typeof fetch): WikimediaClient {
    return new WikimediaClient(
      new PoliteHttp({
        userAgent: userAgent(contact),
        allowedHosts: WikimediaClient.hosts,
        // Wikidata limita el tiempo de consulta por minuto: mejor de una en una y sin prisa.
        minIntervalMs: 1000,
        ...(fetchImpl && { fetch: fetchImpl }),
      }),
    );
  }

  /** Cada fila, con el valor de cada variable como texto. */
  async sparql(query: string): Promise<SparqlRow[]> {
    const url = new URL("https://query.wikidata.org/sparql");
    url.searchParams.set("query", query);
    url.searchParams.set("format", "json");
    const body = SparqlResponseSchema.parse(
      await this.http.getJson(url, { Accept: "application/sparql-results+json" }),
    );
    return body.results.bindings.map((row) =>
      Object.fromEntries(Object.entries(row).map(([key, cell]) => [key, cell.value])),
    );
  }

  /** El buscador de Wikidata, para dar pistas al revisar un compositor sin candidata. */
  async search(
    text: string,
    limit = 5,
  ): Promise<Array<{ id: string; label: string; description: string }>> {
    const url = new URL("https://www.wikidata.org/w/api.php");
    for (const [key, value] of Object.entries({
      action: "wbsearchentities",
      search: text,
      language: "en",
      type: "item",
      limit: String(limit),
      format: "json",
    })) {
      url.searchParams.set(key, value);
    }
    const response = await this.http.getJson(url);
    // El buscador responde 200 también cuando falla, por ejemplo si está demasiado ocupado.
    const failure = SearchErrorSchema.safeParse(response);
    if (failure.success) {
      throw new Error(`El buscador de Wikidata no respondió: ${failure.data.error.info}`);
    }
    const body = SearchResponseSchema.parse(response);
    return body.search.map((hit) => ({
      id: hit.id,
      label: hit.label ?? "",
      description: hit.description ?? "",
    }));
  }

  /** La información de cada archivo, por su nombre. null si Commons no lo tiene. */
  async imageInfo(files: string[]): Promise<Map<string, CommonsImage | null>> {
    const result = new Map<string, CommonsImage | null>();
    for (let i = 0; i < files.length; i += IMAGES_PER_REQUEST) {
      const group = files.slice(i, i + IMAGES_PER_REQUEST);
      const url = new URL("https://commons.wikimedia.org/w/api.php");
      for (const [key, value] of Object.entries({
        action: "query",
        titles: group.map((file) => `File:${file}`).join("|"),
        prop: "imageinfo",
        iiprop: "url|mime|extmetadata",
        iiurlwidth: String(PORTRAIT_WIDTH),
        iiextmetadatafilter: "License|LicenseShortName|LicenseUrl|Artist",
        format: "json",
      })) {
        url.searchParams.set(key, value);
      }
      const body = ImageInfoResponseSchema.parse(await this.http.getJson(url));
      // Commons cambia «_» por espacios en los nombres: se deshace para volver a cada archivo.
      const asked = new Map(group.map((file) => [`File:${file}`, file]));
      for (const { from, to } of body.query.normalized ?? []) {
        const file = asked.get(from);
        if (file !== undefined) asked.set(to, file);
      }
      for (const file of group) result.set(file, null);
      for (const page of Object.values(body.query.pages)) {
        const file = asked.get(page.title);
        const info = page.imageinfo?.[0];
        if (file === undefined || info === undefined) continue;
        const meta = (key: string) => {
          const value = info.extmetadata?.[key]?.value;
          return typeof value === "string" ? value : undefined;
        };
        result.set(file, {
          file,
          downloadUrl: info.thumburl ?? info.url,
          sourceUrl: info.descriptionurl,
          license: meta("License"),
          licenseName: meta("LicenseShortName"),
          licenseUrl: meta("LicenseUrl"),
          artist: meta("Artist"),
        });
      }
    }
    return result;
  }

  /** Baja un archivo, por ejemplo un retrato. La dirección pasa por la lista de servidores. */
  async download(url: string, maxBytes: number): Promise<Uint8Array> {
    return (await this.http.getBytes(new URL(url), maxBytes)).bytes;
  }
}

/** Un texto dentro de una consulta SPARQL, escapado. JSON y SPARQL escapan igual las comillas. */
export function sparqlString(text: string, language?: string): string {
  return `${JSON.stringify(text)}${language === undefined ? "" : `@${language}`}`;
}

/** «http://www.wikidata.org/entity/Q1339» → «Q1339». */
export function entityId(uri: string): string | null {
  const match = /^https?:\/\/www\.wikidata\.org\/entity\/(Q[1-9]\d*)$/.exec(uri);
  return match?.[1] ?? null;
}

/** El año de una fecha de Wikidata, también antes de Cristo: «-0500-01-01T00:00:00Z» → -500. */
export function wikidataYear(date: string): number | null {
  const match = /^(-?\d{1,6})-\d{2}-\d{2}T/.exec(date);
  return match === null ? null : Number(match[1]);
}
