import {
  type ComposerDetail,
  ComposerDetailSchema,
  type ComposerWorks,
  ComposerWorksSchema,
  ErrorResponseSchema,
  type FacetList,
  FacetListSchema,
  type Locale,
  type SearchResult,
  SearchResultSchema,
  type WorkDetail,
  WorkDetailSchema,
  type WorkGroup,
} from "@music/schemas";
import { type SearchFilters, searchParamsFor } from "./search-filters";
import { ApiError } from "./session";

/** Lo único que se usa de un esquema de @music/schemas. */
interface Schema<T> {
  parse(value: unknown): T;
}

/** El catálogo es público (F-02): estas peticiones no llevan la sesión. */

async function getPublic<T>(url: string, schema: Schema<T>, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    const body = ErrorResponseSchema.safeParse(await response.json().catch(() => null));
    throw new ApiError(body.success ? body.data.code : "INTERNAL_ERROR");
  }
  return schema.parse(await response.json());
}

export interface SearchRequest {
  q: string;
  locale: Locale;
  type?: "works" | "composers";
  offset?: number;
  /** Los filtros de la página de resultados (specs/facetas.md). */
  filters?: Omit<SearchFilters, "q">;
}

export function searchCatalog(request: SearchRequest, signal?: AbortSignal): Promise<SearchResult> {
  const params = searchParamsFor({
    q: request.q,
    chosen: request.filters?.chosen ?? [],
    asText: request.filters?.asText ?? [],
  });
  params.set("locale", request.locale);
  if (request.type) params.set("type", request.type);
  if (request.offset) params.set("offset", String(request.offset));
  return getPublic(`/api/search?${params}`, SearchResultSchema, { signal });
}

/** Los valores de cada faceta con cuántas obras los tienen, para los filtros. */
export function loadFacets(signal?: AbortSignal): Promise<FacetList> {
  return getPublic("/api/facets", FacetListSchema, { signal });
}

export function loadComposerWorks(
  code: string,
  locale: Locale,
  group: WorkGroup,
  offset: number,
): Promise<ComposerWorks> {
  const params = new URLSearchParams({ locale, group, offset: String(offset) });
  return getPublic(`/api/composers/${code}/works?${params}`, ComposerWorksSchema);
}

/** La dirección de un retrato: lo sirve la propia app, nunca Wikimedia. */
export const portraitUrl = (file: string) => `/api/portraits/${encodeURIComponent(file)}`;

// ---------------------------------------------------------------------------------------------
// Desde el servidor de Next, para las páginas de obra y compositor.
// ---------------------------------------------------------------------------------------------

const serverApi = () => process.env.API_URL ?? "http://localhost:3001";

/** null si no existe: la página muestra «no encontrado». */
async function getOnServer<T>(path: string, schema: Schema<T>): Promise<T | null> {
  try {
    // El catálogo cambia poco: se guarda unos minutos.
    return await getPublic(`${serverApi()}${path}`, schema, { next: { revalidate: 300 } });
  } catch (error) {
    if (
      error instanceof ApiError &&
      ["WORK_NOT_FOUND", "COMPOSER_NOT_FOUND", "VALIDATION_ERROR"].includes(error.code)
    ) {
      return null;
    }
    throw error;
  }
}

export const getWork = (code: string, locale: Locale): Promise<WorkDetail | null> =>
  getOnServer(`/api/works/${code}?locale=${locale}`, WorkDetailSchema);

export const getComposer = (code: string, locale: Locale): Promise<ComposerDetail | null> =>
  getOnServer(`/api/composers/${code}?locale=${locale}`, ComposerDetailSchema);

export const getComposerWorks = (
  code: string,
  locale: Locale,
  group: WorkGroup,
): Promise<ComposerWorks | null> =>
  getOnServer(`/api/composers/${code}/works?locale=${locale}&group=${group}`, ComposerWorksSchema);
