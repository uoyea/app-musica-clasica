import { z } from "zod";
import { CatalogHttpError, PoliteHttp } from "../catalog/polite-http.js";
import { type CatalogKey, wikidataCodeNumber } from "../catalog/work-linking.js";

/**
 * Wikipedia y Wikidata para el RAG (specs/rag.md, «Fuentes», «Fallos» y «Seguridad»). Solo habla
 * con direcciones fijas por HTTPS, espera 10 segundos por petición, reintenta 2 veces, respeta las
 * esperas que piden y corta las respuestas de más de 5 MB. Valida cada respuesta con Zod: una con
 * otra forma es un fallo, no un artículo vacío.
 */

export const WIKIPEDIA_LANGUAGES = ["es", "ca", "en", "de"] as const;
export type WikipediaLanguage = (typeof WIKIPEDIA_LANGUAGES)[number];

/** Licencia de los textos de Wikipedia en los cuatro idiomas. */
export const WIKIPEDIA_LICENSE = "CC BY-SA 4.0";

export interface WikidataEntity {
  id: string;
  /** El nombre en inglés, para comparar títulos completos. */
  labelEn: string | null;
  /** El título del artículo en cada idioma que lo tiene. */
  sitelinks: Partial<Record<WikipediaLanguage, string>>;
  /** Ids de Wikidata de sus compositores (P86). */
  composers: string[];
  /** Números de catálogo (P528 con su catálogo en P972), ya normalizados. */
  codes: Map<CatalogKey, Set<string>>;
}

export interface WikipediaArticle {
  language: WikipediaLanguage;
  title: string;
  url: string;
  revisionId: string;
  wikibaseItem: string | null;
  disambiguation: boolean;
  /** Texto plano por secciones (`== Título ==`). */
  text: string;
}

export interface SearchResult {
  title: string;
  wikibaseItem: string | null;
  disambiguation: boolean;
}

/** Lo que el servicio de fuentes necesita de Wikimedia: así los tests usan una versión falsa. */
export interface WikimediaApi {
  getEntities(ids: readonly string[]): Promise<Map<string, WikidataEntity>>;
  getArticle(language: WikipediaLanguage, title: string): Promise<WikipediaArticle | null>;
  searchArticles(query: string): Promise<SearchResult[]>;
}

const USER_AGENT_NAME = "app-musica-clasica-sources/1.0";
const WIKIDATA = "www.wikidata.org";
const host = (language: WikipediaLanguage) => `${language}.wikipedia.org`;

const ItemValueSchema = z.object({ value: z.object({ id: z.string() }) });
const SnakSchema = z.object({ snaktype: z.string(), datavalue: z.unknown().optional() });
const ClaimSchema = z.object({
  mainsnak: SnakSchema,
  qualifiers: z.record(z.string(), z.array(SnakSchema)).optional(),
  rank: z.string(),
});

const EntitiesSchema = z.object({
  entities: z.record(
    z.string(),
    z.object({
      id: z.string(),
      missing: z.unknown().optional(),
      labels: z.record(z.string(), z.object({ value: z.string() })).optional(),
      sitelinks: z.record(z.string(), z.object({ title: z.string() })).optional(),
      claims: z.record(z.string(), z.array(ClaimSchema)).optional(),
    }),
  ),
});

const PagePropsSchema = z
  .object({ wikibase_item: z.string().optional(), disambiguation: z.string().optional() })
  .optional();

const ArticleResponseSchema = z.object({
  query: z.object({
    pages: z.array(
      z.object({
        title: z.string(),
        missing: z.boolean().optional(),
        invalid: z.boolean().optional(),
        fullurl: z.url({ protocol: /^https$/ }).optional(),
        revisions: z.array(z.object({ revid: z.number().int() })).optional(),
        pageprops: PagePropsSchema,
        extract: z.string().optional(),
      }),
    ),
  }),
});

const SearchResponseSchema = z.object({
  query: z
    .object({
      pages: z.array(
        z.object({ title: z.string(), index: z.number().optional(), pageprops: PagePropsSchema }),
      ),
    })
    .optional(),
});

function parse<T>(schema: z.ZodType<T>, value: unknown, where: string): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new CatalogHttpError(`Respuesta inesperada de ${where}`);
  return result.data;
}

function itemId(datavalue: unknown): string | null {
  const parsed = ItemValueSchema.safeParse(datavalue);
  return parsed.success ? parsed.data.value.id : null;
}

export interface WikimediaClientOptions {
  /** `EXTERNAL_API_CONTACT`: lo pide Wikimedia en el User-Agent. */
  contact: string;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export class WikimediaClient implements WikimediaApi {
  readonly #http: PoliteHttp;

  constructor(options: WikimediaClientOptions) {
    this.#http = new PoliteHttp({
      userAgent: `${USER_AGENT_NAME} (${options.contact})`,
      allowedHosts: [WIKIDATA, ...WIKIPEDIA_LANGUAGES.map(host)],
      minIntervalMs: 100,
      maxRetries: 2,
      timeoutMs: 10_000,
      maxWaitMs: 60_000,
      maxJsonBytes: 5 * 1024 * 1024,
      ...(options.fetch ? { fetch: options.fetch } : {}),
      ...(options.sleep ? { sleep: options.sleep } : {}),
    });
  }

  async getEntities(ids: readonly string[]): Promise<Map<string, WikidataEntity>> {
    const url = new URL(`https://${WIKIDATA}/w/api.php`);
    url.search = new URLSearchParams({
      action: "wbgetentities",
      ids: ids.join("|"),
      props: "labels|sitelinks|claims",
      languages: "en",
      sitefilter: WIKIPEDIA_LANGUAGES.map((language) => `${language}wiki`).join("|"),
      format: "json",
      formatversion: "2",
    }).toString();
    const body = parse(EntitiesSchema, await this.#http.getJson(url), WIKIDATA);

    const entities = new Map<string, WikidataEntity>();
    for (const entity of Object.values(body.entities)) {
      if (entity.missing !== undefined) continue;
      const sitelinks: WikidataEntity["sitelinks"] = {};
      for (const language of WIKIPEDIA_LANGUAGES) {
        const title = entity.sitelinks?.[`${language}wiki`]?.title;
        if (title !== undefined) sitelinks[language] = title;
      }
      const claims = entity.claims ?? {};
      const composers = (claims.P86 ?? [])
        .filter((claim) => claim.rank !== "deprecated")
        .flatMap((claim) => itemId(claim.mainsnak.datavalue) ?? []);
      const codes = new Map<CatalogKey, Set<string>>();
      for (const claim of claims.P528 ?? []) {
        if (claim.rank === "deprecated") continue;
        const value = z.object({ value: z.string() }).safeParse(claim.mainsnak.datavalue);
        if (!value.success) continue;
        for (const qualifier of claim.qualifiers?.P972 ?? []) {
          const catalog = itemId(qualifier.datavalue);
          if (catalog === null) continue;
          const set = codes.get(catalog as CatalogKey) ?? new Set<string>();
          set.add(wikidataCodeNumber(value.data.value));
          codes.set(catalog as CatalogKey, set);
        }
      }
      entities.set(entity.id, {
        id: entity.id,
        labelEn: entity.labels?.en?.value ?? null,
        sitelinks,
        composers,
        codes,
      });
    }
    return entities;
  }

  async getArticle(language: WikipediaLanguage, title: string): Promise<WikipediaArticle | null> {
    if (!WIKIPEDIA_LANGUAGES.includes(language)) {
      throw new CatalogHttpError(`Idioma de Wikipedia no permitido: ${String(language)}`);
    }
    const url = new URL(`https://${host(language)}/w/api.php`);
    url.search = new URLSearchParams({
      action: "query",
      prop: "extracts|revisions|pageprops|info",
      explaintext: "1",
      exsectionformat: "wiki",
      rvprop: "ids",
      inprop: "url",
      redirects: "1",
      titles: title,
      format: "json",
      formatversion: "2",
    }).toString();
    const body = parse(ArticleResponseSchema, await this.#http.getJson(url), host(language));
    const page = body.query.pages[0];
    if (page === undefined || page.missing || page.invalid) return null;
    const revision = page.revisions?.[0]?.revid;
    if (page.fullurl === undefined || revision === undefined || page.extract === undefined) {
      throw new CatalogHttpError(`Respuesta incompleta de ${host(language)}`);
    }
    return {
      language,
      title: page.title,
      url: page.fullurl,
      revisionId: String(revision),
      wikibaseItem: page.pageprops?.wikibase_item ?? null,
      disambiguation: page.pageprops?.disambiguation !== undefined,
      text: page.extract,
    };
  }

  async searchArticles(query: string): Promise<SearchResult[]> {
    const url = new URL(`https://${host("en")}/w/api.php`);
    url.search = new URLSearchParams({
      action: "query",
      generator: "search",
      gsrsearch: query,
      gsrlimit: "5",
      prop: "pageprops",
      format: "json",
      formatversion: "2",
    }).toString();
    const body = parse(SearchResponseSchema, await this.#http.getJson(url), host("en"));
    return (body.query?.pages ?? [])
      .toSorted((a, b) => (a.index ?? 0) - (b.index ?? 0))
      .map((page) => ({
        title: page.title,
        wikibaseItem: page.pageprops?.wikibase_item ?? null,
        disambiguation: page.pageprops?.disambiguation !== undefined,
      }));
  }
}
