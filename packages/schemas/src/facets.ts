import { z } from "zod";
import { EpochSchema, GenreSchema } from "./catalog.js";

/** Facetas del catálogo (specs/facetas.md). Los nombres de cada código están en messages/. */

/**
 * Plantilla: la lista cerrada de instrumentos, voces y conjuntos de las reglas de títulos, más la
 * banda. Las variantes se juntan: todos los coros son CHOIR y el piano a cuatro manos es PIANO.
 */
export const SCORINGS = [
  // Teclados
  "PIANO",
  "HARPSICHORD",
  "ORGAN",
  "KEYBOARD",
  "HARMONIUM",
  // Cuerda
  "VIOLIN",
  "VIOLA",
  "CELLO",
  "DOUBLE_BASS",
  "VIOLA_DA_GAMBA",
  "VIOLONE",
  "GUITAR",
  "LUTE",
  "HARP",
  // Viento y percusión
  "FLUTE",
  "RECORDER",
  "OBOE",
  "CLARINET",
  "BASSOON",
  "HORN",
  "TRUMPET",
  "TROMBONE",
  "TIMPANI",
  "PERCUSSION",
  // Voces
  "VOICE",
  "SOPRANO",
  "MEZZO_SOPRANO",
  "CONTRALTO",
  "TENOR",
  "BARITONE",
  "BASS",
  "SOLOISTS",
  // Conjuntos
  "CHOIR",
  "ORCHESTRA",
  "STRING_ORCHESTRA",
  "CHAMBER_ORCHESTRA",
  "CHAMBER_ENSEMBLE",
  "STRING_QUARTET",
  "STRINGS",
  "CONTINUO",
  "WIND_BAND",
] as const;
export const ScoringSchema = z.enum(SCORINGS);
export type Scoring = z.infer<typeof ScoringSchema>;

/**
 * Forma: las de las reglas de títulos que son una forma musical. Las indicaciones de tempo
 * («Adagio», «Allegro») y las genéricas («Music», «Pieces») no cuentan. Las variantes se juntan:
 * Notturno es NOCTURNE; Songs y Lieder, SONG; Prelude and Fugue, FUGUE.
 */
export const FORMS = [
  "SYMPHONY",
  "SINFONIETTA",
  "SYMPHONIE_CONCERTANTE",
  "CONCERTO",
  "CONCERTO_GROSSO",
  "CONCERTINO",
  "SONATA",
  "SONATINA",
  "TRIO_SONATA",
  "DUO",
  "TRIO",
  "QUARTET",
  "QUINTET",
  "SEXTET",
  "SUITE",
  "PARTITA",
  "PRELUDE",
  "FUGUE",
  "FANTASIA",
  "TOCCATA",
  "OVERTURE",
  "DIVERTIMENTO",
  "SERENADE",
  "NOCTURNE",
  "SCHERZO",
  "WALTZ",
  "MARCH",
  "RONDO",
  "MAZURKA",
  "MINUET",
  "POLONAISE",
  "DANCE",
  "ROMANCE",
  "IMPROMPTU",
  "BALLADE",
  "BARCAROLLE",
  "CHACONNE",
  "ELEGY",
  "BAGATELLE",
  "ETUDE",
  "VARIATIONS",
  "CAPRICCIO",
  "BERCEUSE",
  "PASTORALE",
  "PAVAN",
  "GALLIARD",
  "MASS",
  "REQUIEM",
  "CANTATA",
  "SONG",
] as const;
export const FormSchema = z.enum(FORMS);
export type Form = z.infer<typeof FormSchema>;

/** Los grupos del cuestionario de F-12. Se calculan con la plantilla o, sin ella, con el género. */
export const SCORING_GROUPS = ["ORCHESTRA", "PIANO", "FEW_INSTRUMENTS", "VOICES"] as const;
export const ScoringGroupSchema = z.enum(SCORING_GROUPS);
export type ScoringGroup = z.infer<typeof ScoringGroupSchema>;

/** De dónde sale una faceta. MANUAL es una corrección de un Admin: la carga la respeta. */
export const FACET_SOURCES = ["RULES", "WIKIDATA", "SHEET", "MANUAL"] as const;
export type FacetSource = (typeof FACET_SOURCES)[number];

/** Una faceta de la búsqueda, con su tipo y su código. */
export const FacetSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("scoring"), value: ScoringSchema }),
  z.strictObject({ kind: z.literal("form"), value: FormSchema }),
  z.strictObject({ kind: z.literal("epoch"), value: EpochSchema }),
  z.strictObject({ kind: z.literal("genre"), value: GenreSchema }),
]);
export type Facet = z.infer<typeof FacetSchema>;
export type FacetKind = Facet["kind"];

/** «scoring:PIANO»: así viaja una faceta en la dirección. */
export const FacetTokenSchema = z.string().transform((token, ctx) => {
  const [kind, value, ...rest] = token.split(":");
  const parsed = FacetSchema.safeParse({ kind, value });
  if (rest.length > 0 || !parsed.success) {
    ctx.addIssue({ code: "custom", message: "Faceta no válida" });
    return z.NEVER;
  }
  return parsed.data;
});

export const facetToken = (facet: Facet) => `${facet.kind}:${facet.value}`;

/** Un parámetro que puede llegar una vez o repetido (?scoring=PIANO&scoring=WIND_BAND). */
export const repeated = <T extends z.ZodType>(item: T, max: number) =>
  z.preprocess(
    (value) => (value === undefined ? [] : Array.isArray(value) ? value : [value]),
    z.array(item).max(max),
  );

/** Cuántas plantillas a la vez como mucho: más no cumple ninguna obra y solo cuesta consultas. */
export const MAX_SCORING_FILTERS = 6;

export const FacetCountSchema = <T extends z.ZodType>(value: T) =>
  z.object({ value, count: z.number().int().min(0) });

/** GET /api/facets: los valores de cada faceta con cuántas obras los tienen. */
export const FacetListSchema = z.object({
  scoring: z.array(FacetCountSchema(ScoringSchema)),
  form: z.array(FacetCountSchema(FormSchema)),
  epoch: z.array(FacetCountSchema(EpochSchema)),
  genre: z.array(FacetCountSchema(GenreSchema)),
});
export type FacetList = z.infer<typeof FacetListSchema>;
