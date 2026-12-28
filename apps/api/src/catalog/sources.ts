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
