import { z } from "zod";

/**
 * Esquemas de la precarga del catálogo (specs/precarga-catalogo.md): lo que llega de Open Opus,
 * Wikidata y Commons, las listas revisadas a mano y la copia que se guarda en el repositorio.
 * Los usan solo los comandos del catálogo, por eso no están en packages/schemas.
 */

/** Holgados respecto a lo que hay hoy en Open Opus (título 149, subtítulo 98, nombre 32). */
export const CATALOG_LIMITS = {
  title: 300,
  subtitle: 200,
  name: 120,
  portraitAuthor: 300,
  url: 2000,
  /** Más de 1 MB se descarta (spec, «Retratos»). */
  portraitBytes: 1024 * 1024,
  /** Si se descarta más de esto, no se guarda nada (spec, «Validación y fallos»). */
  maxDiscardedRatio: 0.01,
} as const;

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
export type Epoch = (typeof EPOCHS)[number];

export const GENRES = ["CHAMBER", "KEYBOARD", "ORCHESTRAL", "STAGE", "VOCAL"] as const;
export type Genre = (typeof GENRES)[number];

/** Cómo los escribe Open Opus. */
export const OPEN_OPUS_EPOCHS: Record<string, Epoch> = {
  Medieval: "MEDIEVAL",
  Renaissance: "RENAISSANCE",
  Baroque: "BAROQUE",
  Classical: "CLASSICAL",
  "Early Romantic": "EARLY_ROMANTIC",
  Romantic: "ROMANTIC",
  "Late Romantic": "LATE_ROMANTIC",
  "20th Century": "TWENTIETH_CENTURY",
  "Post-War": "POST_WAR",
  "21st Century": "TWENTY_FIRST_CENTURY",
};
export const OPEN_OPUS_GENRES: Record<string, Genre> = {
  Chamber: "CHAMBER",
  Keyboard: "KEYBOARD",
  Orchestral: "ORCHESTRAL",
  Stage: "STAGE",
  Vocal: "VOCAL",
};

/** De dónde sale el título en un idioma. MANUAL solo lo pone un Admin, nunca la carga. */
export const TITLE_SOURCES = ["WIKIDATA", "RULES", "ORIGINAL", "MANUAL"] as const;
export type TitleSource = (typeof TITLE_SOURCES)[number];
const CopyTitleSourceSchema = z.enum(["WIKIDATA", "RULES", "ORIGINAL"]);

export const OpenOpusIdSchema = z.string().regex(/^[1-9]\d{0,9}$/, "Id de Open Opus no válido");
export const WikidataIdSchema = z.string().regex(/^Q[1-9]\d{0,11}$/, "Id de Wikidata no válido");

const year = z.number().int().min(500).max(2100);
const text = (max: number) => z.string().trim().min(1).max(max);
const httpsUrl = z.url({ protocol: /^https$/ }).max(CATALOG_LIMITS.url);

// ---------------------------------------------------------------------------------------------
// Open Opus. Sus respuestas traen más campos: se ignoran los que no se usan.
// ---------------------------------------------------------------------------------------------

/** Open Opus da las fechas como «1685-01-01»: solo vale el año (spec, «Validación y fallos»). */
const openOpusYear = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .transform((value) => Number(value.slice(0, 4)));
const openOpusFlag = z.enum(["0", "1"]).transform((value) => value === "1");

export const OpenOpusComposerSchema = z.object({
  id: OpenOpusIdSchema,
  complete_name: text(CATALOG_LIMITS.name),
  birth: openOpusYear.nullable(),
  death: openOpusYear.nullable(),
  epoch: z.string(),
});
export type OpenOpusComposer = z.infer<typeof OpenOpusComposerSchema>;

export const OpenOpusComposerListSchema = z.object({
  status: z.object({ success: z.literal("true") }),
  composers: z.array(z.unknown()),
});

export const OpenOpusWorkSchema = z.object({
  id: OpenOpusIdSchema,
  title: text(CATALOG_LIMITS.title),
  subtitle: z.string().trim().max(CATALOG_LIMITS.subtitle),
  genre: z.string(),
  popular: openOpusFlag,
  recommended: openOpusFlag,
});
export type OpenOpusWork = z.infer<typeof OpenOpusWorkSchema>;

export const OpenOpusWorkListSchema = z.object({
  status: z.object({ success: z.literal("true") }),
  composer: z.object({ id: OpenOpusIdSchema }),
  works: z.array(z.unknown()),
});

// ---------------------------------------------------------------------------------------------
// Listas del repositorio, revisadas a mano. Estrictas: un campo mal escrito es un error.
// ---------------------------------------------------------------------------------------------

/**
 * La lista revisada de compositores de Open Opus. MATCHED: la propuso el comando con una única
 * candidata. REVIEWED: la decidió una persona (también para dejarlo sin enlazar). PENDING: falta
 * revisarlo; hasta entonces no se enlaza.
 */
export const ComposerMatchSchema = z
  .strictObject({
    openOpusId: OpenOpusIdSchema,
    name: text(CATALOG_LIMITS.name),
    birthYear: year.nullable(),
    deathYear: year.nullable(),
    status: z.enum(["MATCHED", "REVIEWED", "PENDING"]),
    wikidataId: WikidataIdSchema.nullable(),
    /** Solo para ayudar a revisar: las que encontró el comando. */
    candidates: z.array(WikidataIdSchema).max(20),
  })
  .refine((entry) => entry.status !== "MATCHED" || entry.wikidataId !== null, {
    message: "Un compositor MATCHED necesita su id de Wikidata",
  })
  .refine((entry) => entry.status !== "PENDING" || entry.wikidataId === null, {
    message: "Un compositor PENDING no se enlaza hasta revisarlo",
  });
export type ComposerMatch = z.infer<typeof ComposerMatchSchema>;

export const ComposerMatchListSchema = z
  .array(ComposerMatchSchema)
  .max(1000)
  .superRefine((list, ctx) => {
    for (const [field, label] of [
      ["openOpusId", "id de Open Opus"],
      ["wikidataId", "id de Wikidata"],
    ] as const) {
      const seen = new Set<string>();
      for (const entry of list) {
        const value = entry[field];
        if (value === null) continue;
        if (seen.has(value))
          ctx.addIssue({ code: "custom", message: `${label} repetido: ${value}` });
        seen.add(value);
      }
    }
  });

/** La lista propia: compositores que no están en Open Opus. */
export const ExtraComposerSchema = z.strictObject({
  wikidataId: WikidataIdSchema,
  /** Solo para quien lee el archivo: el nombre que se guarda sale de Wikidata. */
  name: text(CATALOG_LIMITS.name),
});
export const ExtraComposerListSchema = z
  .array(ExtraComposerSchema)
  .max(500)
  .refine((list) => new Set(list.map((entry) => entry.wikidataId)).size === list.length, {
    message: "Hay un compositor repetido",
  });

/** Un archivo de Wikimedia Commons, sin el prefijo «File:». */
export const CommonsFileSchema = z
  .string()
  .trim()
  .min(5)
  .max(240)
  .regex(/^[^/\\#<>[\]|{}]+\.(jpe?g|png|webp|tiff?)$/i, "Nombre de archivo de Commons no válido");

/**
 * La lista de retratos. APPROVE aprueba un archivo concreto: si Wikidata cambia la imagen, hay
 * que volver a aprobarla. REPLACE usa otro archivo de Commons. REMOVE deja al compositor sin él.
 */
export const PortraitDecisionSchema = z.discriminatedUnion("action", [
  z.strictObject({
    wikidataId: WikidataIdSchema,
    action: z.literal("APPROVE"),
    file: CommonsFileSchema,
  }),
  z.strictObject({
    wikidataId: WikidataIdSchema,
    action: z.literal("REPLACE"),
    file: CommonsFileSchema,
  }),
  z.strictObject({ wikidataId: WikidataIdSchema, action: z.literal("REMOVE") }),
]);
export type PortraitDecision = z.infer<typeof PortraitDecisionSchema>;
export const PortraitDecisionListSchema = z
  .array(PortraitDecisionSchema)
  .max(1000)
  .refine((list) => new Set(list.map((entry) => entry.wikidataId)).size === list.length, {
    message: "Hay un compositor con dos decisiones",
  });

// ---------------------------------------------------------------------------------------------
// La copia del repositorio: la crea catalog:refresh y la lee catalog:import, sin internet.
// ---------------------------------------------------------------------------------------------

/** Licencias que permiten el uso comercial (RN-23). Cualquier otra se descarta. */
export const PORTRAIT_LICENSES = ["PUBLIC_DOMAIN", "CC0", "CC_BY", "CC_BY_SA"] as const;
export type PortraitLicense = (typeof PORTRAIT_LICENSES)[number];

export const PORTRAIT_FORMATS = ["jpg", "png", "webp"] as const;

export const CopyPortraitSchema = z.strictObject({
  /** El archivo dentro de data/catalog/portraits: el id del compositor y su formato real. */
  file: z.string().regex(/^Q[1-9]\d{0,11}\.(jpg|png|webp)$/),
  /** El original en Commons. */
  commonsFile: CommonsFileSchema,
  /** En texto plano: el HTML de Commons se limpia al descargarlo. */
  author: text(CATALOG_LIMITS.portraitAuthor).nullable(),
  license: z.enum(PORTRAIT_LICENSES),
  /** El nombre que da Commons, por ejemplo «CC BY-SA 4.0». */
  licenseName: text(100),
  licenseUrl: httpsUrl.nullable(),
  sourceUrl: httpsUrl,
  /** Dominio público de alguien muerto en 1900 o después, vivo o sin fecha: hay que aprobarlo. */
  needsReview: z.boolean(),
});
export type CopyPortrait = z.infer<typeof CopyPortraitSchema>;

export const CopyComposerSchema = z
  .strictObject({
    openOpusId: OpenOpusIdSchema.nullable(),
    wikidataId: WikidataIdSchema.nullable(),
    name: text(CATALOG_LIMITS.name),
    nameEs: text(CATALOG_LIMITS.name),
    nameCa: text(CATALOG_LIMITS.name),
    birthYear: year.nullable(),
    deathYear: year.nullable(),
    epoch: z.enum(EPOCHS).nullable(),
    portrait: CopyPortraitSchema.nullable(),
  })
  .refine((composer) => composer.openOpusId !== null || composer.wikidataId !== null, {
    message: "Falta el id de Open Opus o el de Wikidata",
  })
  .refine((composer) => composer.portrait === null || composer.wikidataId !== null, {
    message: "Un retrato sale siempre de Wikidata",
  });
export type CopyComposer = z.infer<typeof CopyComposerSchema>;

/** A qué compositor pertenece una obra: por su id de Open Opus o, si no tiene, por el de Wikidata. */
export const ComposerRefSchema = z.union([
  z.strictObject({ openOpusId: OpenOpusIdSchema }),
  z.strictObject({ wikidataId: WikidataIdSchema }),
]);

export const CopyWorkSchema = z
  .strictObject({
    openOpusId: OpenOpusIdSchema.nullable(),
    wikidataId: WikidataIdSchema.nullable(),
    composer: ComposerRefSchema,
    title: text(CATALOG_LIMITS.title),
    subtitle: text(CATALOG_LIMITS.subtitle).nullable(),
    titleEs: text(CATALOG_LIMITS.title),
    titleEsSource: CopyTitleSourceSchema,
    titleCa: text(CATALOG_LIMITS.title),
    titleCaSource: CopyTitleSourceSchema,
    genre: z.enum(GENRES).nullable(),
    isFeatured: z.boolean(),
    /** Instrumentación de Wikidata (P870). Las copias anteriores no la traen. */
    instrumentation: z.array(WikidataIdSchema).max(50).default([]),
  })
  .refine((work) => work.openOpusId !== null || work.wikidataId !== null, {
    message: "Falta el id de Open Opus o el de Wikidata",
  });
export type CopyWork = z.infer<typeof CopyWorkSchema>;

/**
 * La copia, por fuera. Compositores y obras se validan uno a uno al leerla, para descartar solo
 * los que no cumplen y saber cuántos son (spec: más del 1 % y no se guarda nada).
 */
export const CatalogCopySchema = z.strictObject({
  version: z.literal(1),
  downloadedAt: z.iso.datetime({ offset: true }),
  composers: z.array(z.unknown()).max(5000),
  works: z.array(z.unknown()).max(200_000),
});
export type CatalogCopy = z.infer<typeof CatalogCopySchema>;

/** Variables de los comandos que consultan Wikidata y Commons (spec, «Fuentes»). */
export const CatalogNetworkEnvSchema = z.object({
  EXTERNAL_API_CONTACT: z
    .string()
    .trim()
    .max(200)
    .refine(
      (value) =>
        z.email().safeParse(value).success ||
        z.url({ protocol: /^https$/ }).safeParse(value).success,
      "Debe ser un correo o una dirección https",
    ),
});
