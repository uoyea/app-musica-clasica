import { z } from "zod";
import { type Locale, LocaleSchema } from "./locale.js";
import { PAGE_PATHS } from "./paths.js";

/** Búsqueda y páginas básicas del catálogo (F-02, parte 1). */

export const GENRES = ["CHAMBER", "KEYBOARD", "ORCHESTRAL", "STAGE", "VOCAL"] as const;
export const GenreSchema = z.enum(GENRES);
export type Genre = z.infer<typeof GenreSchema>;

export const EPOCHS = [
  "MEDIEVAL",
  "RENAISSANCE",
  "BAROQUE",
  "CLASSICAL",
  "EARLY_ROMANTIC",
  "ROMANTIC",
  "LATE_ROMANTIC",
  "TWENTIETH_CENTURY",
  "POST_WAR",
  "TWENTY_FIRST_CENTURY",
] as const;
export const EpochSchema = z.enum(EPOCHS);
export type Epoch = z.infer<typeof EpochSchema>;

export const PORTRAIT_LICENSES = ["PUBLIC_DOMAIN", "CC0", "CC_BY", "CC_BY_SA"] as const;

/** El código corto de una obra o un compositor: 5 letras minúsculas y números. */
export const SHORT_CODE_LENGTH = 5;
export const ShortCodeSchema = z.string().regex(/^[a-z0-9]{5}$/, "Código no válido");

export const SEARCH_LIMITS = { minLength: 2, maxLength: 200, pageSize: 20, maxOffset: 1000 };
/** 60 búsquedas por minuto e IP (F-02). */
export const SEARCH_RATE_LIMIT = { limit: 60, ttlMs: 60_000 };

export const SearchQuerySchema = z.strictObject({
  q: z.string().trim().min(SEARCH_LIMITS.minLength).max(SEARCH_LIMITS.maxLength),
  locale: LocaleSchema,
  /** Para pedir más de una sola lista. Sin él llegan las dos primeras páginas. */
  type: z.enum(["works", "composers"]).optional(),
  offset: z.coerce.number().int().min(0).max(SEARCH_LIMITS.maxOffset).default(0),
});
export type SearchQuery = z.infer<typeof SearchQuerySchema>;

const ComposerRefSchema = z.object({
  code: ShortCodeSchema,
  slug: z.string(),
  name: z.string(),
});

export const WorkSummarySchema = z.object({
  code: ShortCodeSchema,
  slug: z.string(),
  /** En el idioma pedido. */
  title: z.string(),
  /** El de la fuente, si es distinto del traducido. */
  originalTitle: z.string().nullable(),
  composer: ComposerRefSchema,
  genre: GenreSchema.nullable(),
  isFeatured: z.boolean(),
  /** «En catálogo» si la tiene; «Ficha nueva» si no. Hasta F-03, siempre false. */
  hasSheet: z.boolean(),
});
export type WorkSummary = z.infer<typeof WorkSummarySchema>;

export const ComposerSummarySchema = ComposerRefSchema.extend({
  birthYear: z.number().int().nullable(),
  deathYear: z.number().int().nullable(),
  /** El archivo del retrato, solo si se puede mostrar. */
  portraitFile: z.string().nullable(),
});
export type ComposerSummary = z.infer<typeof ComposerSummarySchema>;

const list = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), hasMore: z.boolean() });

export const SearchResultSchema = z.object({
  works: list(WorkSummarySchema),
  composers: list(ComposerSummarySchema),
});
export type SearchResult = z.infer<typeof SearchResultSchema>;

export const CodeParamSchema = z.strictObject({ code: ShortCodeSchema });
export type CodeParam = z.infer<typeof CodeParamSchema>;

export const LocaleQuerySchema = z.strictObject({ locale: LocaleSchema });
export type LocaleQuery = z.infer<typeof LocaleQuerySchema>;

const SlugsSchema = z.object({ es: z.string(), ca: z.string() });

export const WorkDetailSchema = WorkSummarySchema.omit({ slug: true }).extend({
  /** La parte legible de la dirección en cada idioma: para redirigir y enlazar el otro. */
  slugs: SlugsSchema,
  subtitle: z.string().nullable(),
});
export type WorkDetail = z.infer<typeof WorkDetailSchema>;

export const PortraitSchema = z.object({
  file: z.string(),
  author: z.string().nullable(),
  license: z.enum(PORTRAIT_LICENSES),
  licenseUrl: z.string().nullable(),
  sourceUrl: z.string(),
});
export type Portrait = z.infer<typeof PortraitSchema>;

/** Obras sin género: las que vienen solo de Wikidata. */
export const WORK_GROUPS = [...GENRES, "OTHER"] as const;
export const WorkGroupSchema = z.enum(WORK_GROUPS);
export type WorkGroup = z.infer<typeof WorkGroupSchema>;

export const ComposerDetailSchema = z.object({
  code: ShortCodeSchema,
  slugs: SlugsSchema,
  name: z.string(),
  birthYear: z.number().int().nullable(),
  deathYear: z.number().int().nullable(),
  epoch: EpochSchema.nullable(),
  portrait: PortraitSchema.nullable(),
  /** Cuántas obras tiene de cada género, en el orden de WORK_GROUPS, sin los vacíos. */
  groups: z.array(z.object({ group: WorkGroupSchema, count: z.number().int().min(1) })),
});
export type ComposerDetail = z.infer<typeof ComposerDetailSchema>;

export const COMPOSER_WORKS_PAGE_SIZE = 20;

export const ComposerWorksQuerySchema = z.strictObject({
  locale: LocaleSchema,
  group: WorkGroupSchema,
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});
export type ComposerWorksQuery = z.infer<typeof ComposerWorksQuerySchema>;

export const ComposerWorksSchema = list(WorkSummarySchema.omit({ composer: true }));
export type ComposerWorks = z.infer<typeof ComposerWorksSchema>;

/** Los nombres de archivo de los retratos de la copia del catálogo. */
export const PortraitFileSchema = z.strictObject({
  file: z.string().regex(/^Q[1-9]\d{0,11}\.(jpg|png|webp)$/),
});

// ---------------------------------------------------------------------------------------------
// La dirección: una parte legible y el código corto. Lo que cuenta es el código (F-03).
// ---------------------------------------------------------------------------------------------

export const MAX_SLUG_LENGTH = 80;

/** Sin acentos ni signos, sin «n.º» ni «núm.», y sin cortar palabras. */
export function slugify(text: string): string {
  const words = text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\b(?:n\.?\s?[º°]|num\.)/gu, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  let slug = "";
  for (const word of words) {
    const next = slug === "" ? word : `${slug}-${word}`;
    if (next.length > MAX_SLUG_LENGTH) break;
    slug = next;
  }
  return slug === "" ? (words[0]?.slice(0, MAX_SLUG_LENGTH) ?? "") : slug;
}

/** La de una obra: el apellido del compositor y el título, en ese idioma. */
export function workSlug(composerName: string, title: string): string {
  const surname = composerName.trim().split(/\s+/).at(-1) ?? "";
  return slugify(`${surname} ${title}`);
}

export const composerSlug = (name: string): string => slugify(name);

/** «beethoven-sinfonia-5-x7k2p» → su parte legible y su código. null si no tiene esa forma. */
export function parseSlugAndCode(segment: string): { slug: string; code: string } | null {
  const match = /^(?:(.*)-)?([a-z0-9]{5})$/.exec(segment);
  if (match === null) return null;
  return { slug: match[1] ?? "", code: match[2]! };
}

export const withCode = (slug: string, code: string): string =>
  slug === "" ? code : `${slug}-${code}`;

/** La dirección de la página de una obra o un compositor. */
export function workPath(locale: Locale, slug: string, code: string): string {
  return `/${locale}${PAGE_PATHS.work[locale]}/${withCode(slug, code)}`;
}
export function composerPath(locale: Locale, slug: string, code: string): string {
  return `/${locale}${PAGE_PATHS.composer[locale]}/${withCode(slug, code)}`;
}
