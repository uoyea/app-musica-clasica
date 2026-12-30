import { z } from "zod";
import {
  ComposerSummarySchema,
  EpochSchema,
  GenreSchema,
  SEARCH_LIMITS,
  WorkSummarySchema,
  list,
} from "./catalog.js";
import {
  FacetSchema,
  FacetTokenSchema,
  FormSchema,
  MAX_SCORING_FILTERS,
  ScoringSchema,
  repeated,
} from "./facets.js";
import { LocaleSchema } from "./locale.js";

/** Cuántas facetas reconocidas se pueden pedir que cuenten como texto (specs/facetas.md). */
export const MAX_AS_TEXT = 10;

/**
 * Búsqueda del catálogo (F-02) con facetas (specs/facetas.md). El texto puede faltar si llega
 * algún filtro: en la página de resultados se eligen a mano.
 */
export const SearchQuerySchema = z
  .strictObject({
    q: z.string().trim().max(SEARCH_LIMITS.maxLength).default(""),
    locale: LocaleSchema,
    /** Para pedir más de una sola lista. Sin él llegan las dos primeras páginas. */
    type: z.enum(["works", "composers"]).optional(),
    offset: z.coerce.number().int().min(0).max(SEARCH_LIMITS.maxOffset).default(0),
    /** Todas a la vez: «piano y banda» pide las dos. */
    scoring: repeated(ScoringSchema, MAX_SCORING_FILTERS),
    form: FormSchema.optional(),
    epoch: EpochSchema.optional(),
    genre: GenreSchema.optional(),
    /** Facetas reconocidas en el texto que la persona ha quitado: cuentan otra vez como texto. */
    asText: repeated(FacetTokenSchema, MAX_AS_TEXT),
  })
  .refine(
    (query) =>
      query.q.length >= SEARCH_LIMITS.minLength ||
      (query.q.length === 0 &&
        (query.scoring.length > 0 ||
          query.form !== undefined ||
          query.epoch !== undefined ||
          query.genre !== undefined)),
    { message: "Hace falta un texto de 2 caracteres o algún filtro", path: ["q"] },
  );
export type SearchQuery = z.infer<typeof SearchQuerySchema>;

export const SearchResultSchema = z.object({
  works: list(WorkSummarySchema),
  composers: list(ComposerSummarySchema),
  /** Las facetas que se han reconocido en el texto y se aplican como filtros. */
  recognized: z.array(FacetSchema),
  /** Sin obras: el filtro que, quitado, daría resultados. */
  blockedBy: FacetSchema.nullable(),
});
export type SearchResult = z.infer<typeof SearchResultSchema>;
