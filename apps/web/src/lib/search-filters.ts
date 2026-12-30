import { type Facet, FacetSchema, FacetTokenSchema, facetToken } from "@music/schemas";

/** Lo que dice la dirección de la página de resultados: el texto y los filtros (specs/facetas.md). */
export interface SearchFilters {
  q: string;
  /** Los elegidos a mano, en la dirección como `scoring`, `form`, `epoch` y `genre`. */
  chosen: Facet[];
  /** Los reconocidos en el texto que la persona ha quitado: cuentan como texto. */
  asText: Facet[];
}

const KINDS = ["scoring", "form", "epoch", "genre"] as const;
const same = (a: Facet, b: Facet) => a.kind === b.kind && a.value === b.value;
const unique = (facets: Facet[]) =>
  facets.filter((facet, index) => facets.findIndex((other) => same(other, facet)) === index);

/** Un código que no existe (una dirección vieja o tocada a mano) se descarta. */
export function facetsFromParams(params: URLSearchParams): SearchFilters {
  const chosen = KINDS.flatMap((kind) =>
    params.getAll(kind).flatMap((value) => {
      const parsed = FacetSchema.safeParse({ kind, value });
      return parsed.success ? [parsed.data] : [];
    }),
  );
  const asText = params.getAll("asText").flatMap((token) => {
    const parsed = FacetTokenSchema.safeParse(token);
    return parsed.success ? [parsed.data] : [];
  });
  return { q: (params.get("q") ?? "").trim(), chosen: unique(chosen), asText: unique(asText) };
}

export function searchParamsFor(filters: SearchFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.q !== "") params.set("q", filters.q);
  for (const kind of KINDS) {
    for (const facet of filters.chosen) if (facet.kind === kind) params.append(kind, facet.value);
  }
  for (const facet of filters.asText) params.append("asText", facetToken(facet));
  return params;
}

/** Quitar un filtro elegido lo borra; uno reconocido en el texto pasa a contar como texto. */
export function removeFacet(filters: SearchFilters, facet: Facet): SearchFilters {
  if (filters.chosen.some((known) => same(known, facet))) {
    return { ...filters, chosen: filters.chosen.filter((known) => !same(known, facet)) };
  }
  return { ...filters, asText: unique([...filters.asText, facet]) };
}

/** La plantilla admite varios; la forma, la época y el género, uno: el nuevo sustituye al anterior. */
export function addFacet(filters: SearchFilters, facet: Facet): SearchFilters {
  const others =
    facet.kind === "scoring"
      ? filters.chosen
      : filters.chosen.filter((known) => known.kind !== facet.kind);
  return { ...filters, chosen: unique([...others, facet]) };
}
